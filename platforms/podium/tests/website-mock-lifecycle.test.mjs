import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,createHmac,generateKeyPairSync} from 'node:crypto';
import {once} from 'node:events';
import {request} from 'node:http';
import {InMemoryStorage} from '@saplings/sdk';
import {WebsiteStore} from '../dist/server/flow/website-store.js';
import {githubStaticSource} from '../dist/server/flow/github-static-source.js';
import {createGithubWebhookServer} from '../dist/server/flow/github-webhook-server.js';
import {runWebsiteJob} from '../dist/server/flow/website-worker.js';
import {createWebsiteOrigin} from '../dist/server/flow/website-origin.js';
import {artifactNamespace} from '../dist/server/flow/artifact-storage.js';
import {previewHostname,sha256} from '../dist/server/flow/website-plan.js';
import {verifyDomainOwnership} from '../dist/server/flow/website-domain.js';
import {verifyWebsiteArtifact} from '../dist/server/flow/website-integrity.js';
import {createWebsiteHealthProbe} from '../dist/server/flow/website-health.js';
import {createRetiredPreviewCollector} from '../dist/server/flow/website-preview-cleanup.js';

const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
const binding={scope,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
const signal=new AbortController().signal;
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return server.address().port;}
const close=server=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
const call=(port,host,path='/',method='GET')=>new Promise((resolve,reject)=>{
 const req=request({hostname:'127.0.0.1',port,path,method,headers:{host}},res=>{const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));});
 req.on('error',reject);req.end();
});
/** In-process provider fixture. Real worker, persistence, signed webhook, SDK storage and origin execute. */
test('mock website delivery: signed source, approval, publish, routing, rollback, preview retirement and recovery',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db),storage=new InMemoryStorage(),secret='s'.repeat(32),id='mock-binding-123456';
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),commits=new Map(),trees=new Map(),blobs=new Map();
 for(const ch of ['a','b','c']){
  const commit=ch.repeat(40),data=Buffer.from('<h1>'+ch+'</h1>'),blob=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex'),tree=createHash('sha1').update('fixture-tree-'+ch).digest('hex');
  commits.set(commit,{sha:commit,tree:{sha:tree}});trees.set(tree,{sha:tree,truncated:false,tree:[{path:'public/index.html',type:'blob',mode:'100644',sha:blob,size:data.length}]});blobs.set(blob,{sha:blob,size:data.length,encoding:'base64',content:data.toString('base64')});
 }
 let corrupt=false;
 const runner=githubStaticSource({appId:'123',privateKey:privateKey.export({format:'pem',type:'pkcs8'}).toString(),bindings:[binding]},async(url,opts)=>{
  const path=new URL(url).pathname,last=path.split('/').at(-1);let value;
  assert.equal(new URL(url).origin,'https://api.github.com');
  if(path.endsWith('/access_tokens')){const body=JSON.parse(opts.body);assert.deepEqual(body.repository_ids,[123]);assert.equal(body.permissions.contents,'read');assert.ok(Object.keys(body.permissions).every(k=>['contents','pull_requests'].includes(k)));value={token:'mock-token',permissions:body.permissions};}
  else if(path==='/repos/owner/repo')value={id:123,full_name:'owner/repo'};
  else if(path.endsWith('/git/ref/heads/main'))value={ref:'refs/heads/main',object:{type:'commit',sha:'b'.repeat(40)}};
  else if(path.includes('/compare/')){const [base]=last.split('...');value={status:'ahead',base_commit:{sha:base},merge_base_commit:{sha:base}};}
  else if(path.endsWith('/pulls/19'))value={number:19,state:'open',merged:false,head:{sha:'c'.repeat(40),repo:{id:123}},base:{ref:'main',repo:{id:123}}};
  else if(path.includes('/git/commits/'))value=commits.get(last);
  else if(path.includes('/git/trees/'))value=trees.get(last);
  else if(path.includes('/git/blobs/')){value=blobs.get(last);if(corrupt)value={...value,content:Buffer.from('wrong').toString('base64')};}
  else throw Error('Unexpected mock GitHub path.');
  return new Response(JSON.stringify(value));
 });
 const webhook=createGithubWebhookServer([{id,secret,source:binding}],async()=>true,store.request.bind(store),store.retirePreview.bind(store));
 const preview='pr-19',host='site.example.org',previewHost=previewHostname(artifactNamespace(scope),preview,'preview.example.org');
 let duringRead=()=>{};
 const originStorage={async get(...args){const object=await storage.get(...args);duringRead();return object;}};
 const origin=createWebsiteOrigin(store,originStorage,[{scope,host},{scope,host:previewHost,preview,previewSuffix:'preview.example.org'},{scope:other,host:'other.example.org'}]);
 try{
 const wp=await listen(webhook),op=await listen(origin);
 const hook=async(event,type='push',tamper=false)=>{
  const body=JSON.stringify(event),signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
  return fetch('http://127.0.0.1:'+wp+'/github/'+id,{method:'POST',headers:{'content-type':'application/json','x-github-event':type,'x-hub-signature-256':tamper?'sha256='+'0'.repeat(64):signature},body});
 };
 const push=ch=>({repository:{id:123,full_name:'owner/repo'},installation:{id:456},ref:'refs/heads/main',deleted:false,after:ch.repeat(40)});
 assert.equal((await hook(push('a'),'push',true)).status,403);
 const prepare=async ch=>{
  const response=await hook(push(ch));assert.equal(response.status,202);const r=await response.json();
  const replay=await (await hook(push(ch))).json();assert.equal(replay.id,r.id);assert.equal(r.status,'awaiting-approval');
  assert.throws(()=>store.approve(other,r.id,'operator'));
  assert.equal(await runWebsiteJob(store,scope,runner,storage),null);
  assert.throws(()=>store.approve(scope,r.id,'github-app:456'));
  store.approve(scope,r.id,'operator');
  const built=await runWebsiteJob(store,scope,runner,storage);assert.equal(built.release.status,'ready');return built.release;
 };
 const first=await prepare('a');store.selectRelease(scope,first.id,0,'operator');
 assert.equal((await call(op,host)).body.toString(),'<h1>a</h1>');
 assert.equal((await call(op,'other.example.org')).status,404);
 assert.equal((await call(op,'unbound.example.org')).status,404);
 assert.equal((await call(op,host,'/','POST')).status,405);
 assert.equal((await call(op,host,'/%2e%2e/index.html')).status,400);
 assert.equal((await call(op,host,'/','HEAD')).body.length,0);
 const domain=store.requestDomain(scope,host);await store.verifyDomain(scope,host,(d,t)=>verifyDomainOwnership(d,t,async()=>[[domain.challenge.value]]));
 const health=createWebsiteHealthProbe({bindings:[{scope,domain:host}],source:store,authorize:async()=>true,verifyOwnership:async()=>true,resolve:async()=>[{address:'8.8.8.8',family:4}],read:async(h,_ip,path)=>{const response=await call(op,h,path);return response.status===200?{bytes:response.body.length,sha256:sha256(response.body)}:null;}});
 assert.equal((await health(scope,host,signal)).status,'verified');
 const second=await prepare('b');store.selectRelease(scope,second.id,1,'operator');
 assert.equal((await call(op,host)).body.toString(),'<h1>b</h1>');assert.throws(()=>store.selectRelease(scope,first.id,1,'operator'));
 store.selectRelease(scope,first.id,2,'operator');assert.equal((await call(op,host)).body.toString(),'<h1>a</h1>');
 const pending=store.request(scope,'editor','preview-mock-123456',{repository:'owner/repo',framework:'static',commit:'c'.repeat(40),root:'.',output:'public',preview});
 store.approve(scope,pending.id,'operator');const built=await runWebsiteJob(store,scope,runner,storage);store.selectPreview(scope,built.release.id,0,'operator');assert.equal((await call(op,previewHost)).body.toString(),'<h1>c</h1>');
 const event={action:'closed',number:19,repository:{id:123,full_name:'owner/repo'},installation:{id:456},pull_request:{number:19,merged:true,base:{ref:'main',repo:{id:123}}}};
 let redirect=true;
 const previewHealth=createWebsiteHealthProbe({bindings:[{scope,domain:previewHost,preview,previewSuffix:'preview.example.org',requireHttpsRedirect:true}],source:store,authorize:async()=>true,verifyOwnership:async()=>true,resolve:async()=>[{address:'8.8.8.8',family:4}],redirect:async(h,address)=>{assert.equal(h,previewHost);assert.equal(address,'8.8.8.8');return redirect;},read:async(h,_ip,path)=>{const response=await call(op,h,path);return response.status===200?{bytes:response.body.length,sha256:sha256(response.body)}:null;}});
 assert.equal((await previewHealth(scope,previewHost,signal)).status,'verified');
 redirect=false;assert.equal((await previewHealth(scope,previewHost,signal)).status,'mismatch');redirect=true;
 duringRead=()=>{duringRead=()=>{};store.retirePreview(scope,preview,binding.repository);};
 assert.equal((await call(op,previewHost)).status,404);
 assert.equal((await hook(event,'pull_request')).status,202);assert.equal((await call(op,previewHost)).status,404);
 assert.equal((await previewHealth(scope,previewHost,signal)).status,'unavailable');
 let now=1000,allowed=true;
 const collectorConfig={db,storage,retentionMs:86400000,now:()=>now,authorize:async()=>allowed};
 const cleanup=createRetiredPreviewCollector(collectorConfig);
 assert.equal(await cleanup(scope,built.release.id,signal),'retained');
 assert.ok(await storage.get(artifactNamespace(scope),built.release.artifactPrefix+'index.html'));
 now+=86400000;allowed=false;
 await assert.rejects(cleanup(scope,built.release.id,signal));allowed=true;
 await assert.rejects(cleanup(other,built.release.id,signal));
 assert.equal(await createRetiredPreviewCollector(collectorConfig)(scope,built.release.id,signal),'complete');
 assert.equal(await cleanup(scope,built.release.id,signal),'complete');
 assert.equal(await storage.get(artifactNamespace(scope),built.release.artifactPrefix+'index.html'),undefined);
 assert.equal((await call(op,host)).body.toString(),'<h1>a</h1>');
 assert.equal(store.getRelease(scope,built.release.id).status,'ready');
 const bad=store.request(scope,'editor','corrupt-mock-123456',{repository:'owner/repo',framework:'static',commit:'c'.repeat(40),root:'.',output:'public'});store.approve(scope,bad.id,'operator');corrupt=true;
 for(let i=0;i<3;i++)await assert.rejects(runWebsiteJob(store,scope,runner,storage));
 assert.equal(store.getRelease(scope,bad.id).status,'dead');assert.equal((await call(op,host)).body.toString(),'<h1>a</h1>');
 assert.equal((await verifyWebsiteArtifact(storage,scope,first,signal)).status,'verified');
 await storage.put(artifactNamespace(scope),first.artifactPrefix+'index.html',Buffer.from('tampered'));
 assert.equal((await call(op,host)).status,503);
 assert.equal((await verifyWebsiteArtifact(storage,scope,first,signal)).status,'mismatch');
 assert.notEqual((await health(scope,host,signal)).status,'verified');
 assert.equal(new WebsiteStore(db).inventory(scope).target.releaseId,first.id);
 }finally{await Promise.all([close(webhook),close(origin)]);db.close();}
});
