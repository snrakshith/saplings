import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { WebsiteStore } from '../dist/server/flow/website-store.js';
import { artifactManifest, websitePlan, detectStaticFramework, verifyGithubSignature, previewHostname, domainChallenge } from '../dist/server/flow/website-plan.js';
import { createHmac } from 'node:crypto';
const scope = {projectId:'alpha',tenantId:'one',environment:'staging'};
const plan = {repository:'owner/repo',commit:'a'.repeat(40),framework:'vite'};
const files = [{path:'index.html',bytes:10,sha256:'b'.repeat(64)}];
test('validated static build plans and artifact metadata',()=>{
 assert.equal(websitePlan(plan).output,'dist');
 assert.equal(detectStaticFramework({dependencies:{vite:'1'}}),'vite');
 assert.throws(()=>websitePlan({...plan,commit:'main'}));
 assert.throws(()=>websitePlan({...plan,root:'../outside'}));
 assert.throws(()=>websitePlan({...plan,variables:{API_KEY:'secret'}}));
 assert.throws(()=>artifactManifest([{...files[0],path:'../index.html'}]));
 assert.equal(artifactManifest(files).digest.length,64);
 assert.match(previewHostname('alpha/one','pr-1','example.org'),/^pr-1-[a-f0-9]{24}\.example\.org$/);
 assert.equal(domainChallenge('example.org','a'.repeat(64)).name,'_saplings-verification.example.org');
 const body=Buffer.from('{}'),secret='x'.repeat(32),sig='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 assert.equal(verifyGithubSignature(body,sig,secret),true);
 assert.equal(verifyGithubSignature(Buffer.from('changed'),sig,secret),false);
});
test('scope, idempotency, independent approval, fenced retry and revisioned rollback metadata',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 let now=1;
 const store=new WebsiteStore(db,()=>now), key='request-key-123456';
 const first=store.request(scope,'editor',key,plan);
 assert.equal(store.request(scope,'editor',key,plan).id,first.id);
 assert.throws(()=>store.request(scope,'editor',key,{...plan,commit:'c'.repeat(40)}));
 assert.equal(store.inventory({...scope,tenantId:'two'}).releases.length,0);
 assert.throws(()=>store.approve({...scope,tenantId:'two'},first.id,'operator'));
 assert.throws(()=>store.approve(scope,first.id,'editor'));
 store.approve(scope,first.id,'operator');
 const a=store.claim(scope);assert.ok(a);
 now+=60001;const b=store.claim(scope);assert.ok(b);
 assert.throws(()=>store.finish(scope,first.id,a.token,files));
 assert.equal(store.heartbeat(scope,first.id,b.token),true);
 assert.equal(store.finish(scope,first.id,b.token,files).status,'ready');
 assert.equal(store.selectRelease(scope,first.id,0,'operator').revision,1);
 assert.throws(()=>store.selectRelease(scope,first.id,0,'operator'));
 const second=store.request(scope,'editor','request-key-654321',{...plan,commit:'c'.repeat(40)});
 store.approve(scope,second.id,'operator');
 const c=store.claim(scope);assert.ok(c);
 store.finish(scope,second.id,c.token,files);
 assert.equal(store.selectRelease(scope,second.id,1,'operator').revision,2);
 assert.equal(store.selectRelease(scope,first.id,2,'operator').releaseId,first.id);
 }finally{db.close();}
});

test('isolated runner port verifies commit and storage bytes before settling', async ()=>{
 const {runWebsiteJob}=await import('../dist/server/flow/website-worker.js');
 const {verifyDomainOwnership,newDomainChallenge}=await import('../dist/server/flow/website-domain.js');
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one');");
 const store=new WebsiteStore(db),r=store.request(scope,'editor','worker-key-123456',plan);
 store.approve(scope,r.id,'operator');
 const objects=new Map();
 const storage={
  async put(tenant,key,data){objects.set(tenant+key,Buffer.from(data));return {key,size:data.length,version:'v1'};},
  async get(tenant,key){return {data:objects.get(tenant+key),version:'v1',metadata:{}};}
 };
 const runner={async build(){return {checkedOutCommit:plan.commit,files:[{path:'index.html',data:Buffer.from('<h1>Hello</h1>')}]};}};
 const result=await runWebsiteJob(store,scope,runner,storage);
 assert.equal(result.release.status,'ready');
 assert.equal(objects.size,1);
 const next=store.request(scope,'editor','worker-key-654321',plan);store.approve(scope,next.id,'operator');
 await assert.rejects(runWebsiteJob(store,scope,{async build(){return {...await runner.build(),checkedOutCommit:'c'.repeat(40)};}},storage));
 assert.equal(store.inventory(scope).releases.find(x=>x.id===next.id).status,'queued');
 const proof=newDomainChallenge('example.org');
 assert.equal(await verifyDomainOwnership('example.org',proof.token,async()=>[[proof.value]]),true);
 assert.equal(await verifyDomainOwnership('example.org',proof.token,async()=>[['wrong']]),false);
 }finally{db.close();}
});

test('persisted DNS claims cannot be verified into another tenant scope',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db),other={...scope,tenantId:'two'};
 const a=store.requestDomain(scope,'example.org'),b=store.requestDomain(other,'example.org');
 assert.notEqual(a.challenge.value,b.challenge.value);
 await assert.rejects(store.verifyDomain(scope,'example.org',async()=>false));
 assert.equal((await store.verifyDomain(scope,'example.org',async()=>true)).status,'verified');
 await assert.rejects(store.verifyDomain(other,'example.org',async()=>true));
 assert.equal(store.inventory(other).domains[0].status,'pending');
 }finally{db.close();}
});

test('website timeline persists every status/attempt transition and is tenant scoped',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db),r=store.request(scope,'editor','history-key-123456',plan);
 store.approve(scope,r.id,'operator');const a=store.claim(scope);store.fail(scope,r.id,a.token);
 const b=store.claim(scope);store.finish(scope,r.id,b.token,files);
 store.selectRelease(scope,r.id,0,'operator');
 const h=store.history(scope,r.id);
 assert.deepEqual(h.events.map(x=>[x.status,x.attempt]),[['awaiting-approval',0],['queued',0],['running',1],['queued',1],['running',2],['ready',2]]);
 assert.equal(h.promotions[0].revision,1);
 assert.throws(()=>store.history({...scope,tenantId:'two'},r.id));
 assert.equal(new WebsiteStore(db).history(scope,r.id).events.length,6);
 }finally{db.close();}
});

test('artifact integrity detects tampering and wrong scope; API views omit internal bindings',async()=>{
 const {verifyWebsiteArtifact}=await import('../dist/server/flow/website-integrity.js');
 const {publicWebsiteRelease,publicRuntimePlan}=await import('../dist/server/delivery/public-views.js');
 const {sha256}=await import('../dist/server/flow/website-plan.js');
 const bytes=Buffer.from('hello'),manifest=artifactManifest([{path:'index.html',bytes:bytes.length,sha256:sha256(bytes)}]),id='00000000-0000-0000-0000-000000000000',prefix='flow/'+id+'/'+id+'/'+manifest.digest+'/';
 const release={id,status:'ready',manifest,artifactPrefix:prefix,plan:{...plan,variables:{PUBLIC_VALUE:'do-not-return'},secrets:{KEY:'secret:fixture/key'}}};
 let current=bytes;
 const storage={async get(namespace,key){if(namespace!==JSON.stringify([scope.projectId,scope.tenantId,scope.environment])||key!==prefix+'index.html')return null;return {data:current};}};
 const signal=new AbortController().signal;
 assert.equal((await verifyWebsiteArtifact(storage,scope,release,signal)).status,'verified');
 assert.equal((await verifyWebsiteArtifact(storage,{...scope,tenantId:'two'},release,signal)).status,'mismatch');
 current=Buffer.from('wrong');
 assert.equal((await verifyWebsiteArtifact(storage,scope,release,signal)).status,'mismatch');
 const publicRelease=publicWebsiteRelease(release);
 assert.deepEqual(publicRelease.plan.variables,{});assert.deepEqual(publicRelease.plan.secrets,{});assert.equal(publicRelease.artifactPrefix,null);
 assert.equal(release.plan.secrets.KEY,'secret:fixture/key');
 assert.deepEqual(publicRuntimePlan({kind:'mobile',name:'app',spec:{signingRef:'secret:fixture/sign',channel:'staging'}}).spec,{channel:'staging'});
});

test('active website quota is isolated by tenant and preserves idempotent retries',()=>{
 const db=new DatabaseSync(':memory:');
 try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db);
 for(let i=0;i<50;i++)store.request(scope,'editor','quota-request-'+String(i).padStart(4,'0'),plan);
 assert.equal(store.inventory(scope).releases.length,50);
 assert.throws(()=>store.request(scope,'editor','quota-request-0050',plan));
 assert.equal(store.request(scope,'editor','quota-request-0000',plan).status,'awaiting-approval');
 assert.equal(store.request({...scope,tenantId:'two'},'editor','quota-request-0050',plan).status,'awaiting-approval');
 assert.throws(()=>websitePlan({...plan,secrets:{KEY:'secret:fixture/key'}}));
 }finally{db.close();}
});

test('separate origin serves selected verified artifacts and rolls back by revision',async()=>{
 const {createWebsiteOrigin}=await import('../dist/server/flow/website-origin.js');
 const {sqliteWebsiteOriginSource}=await import('../dist/server/flow/website-store.js');
 const {sha256}=await import('../dist/server/flow/website-plan.js');
 const db=new DatabaseSync(':memory:');let server;
 try{
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db),objects=new Map();
 function prepare(key,content){
  const r=store.request(scope,'editor',key,plan);store.approve(scope,r.id,'operator');const c=store.claim(scope);
  const data=Buffer.from(content),files=[{path:'index.html',bytes:data.length,sha256:sha256(data)}];
  const prefix='flow/'+r.id+'/'+c.token+'/'+artifactManifest(files).digest+'/';
  objects.set(JSON.stringify([scope.projectId,scope.tenantId,scope.environment])+prefix+'index.html',data);
  return store.finish(scope,r.id,c.token,files,prefix);
 }
 const a=prepare('origin-request-12345','first'),b=prepare('origin-request-54321','second');
 store.selectRelease(scope,a.id,0,'operator');
 server=createWebsiteOrigin(sqliteWebsiteOriginSource(db),{async get(s,k){const data=objects.get(s+k);return data?{data}:undefined;}},[{host:'example.org',scope},{host:'other.example.org',scope:{...scope,tenantId:'two'}}]);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 const request=(host='example.org',path='/')=>fetch(url+path,{headers:{host}});
 assert.equal(await (await request()).text(),'first');
 assert.equal((await request('other.example.org')).status,404);
 store.selectRelease(scope,b.id,1,'operator');assert.equal(await (await request()).text(),'second');
 store.selectRelease(scope,a.id,2,'operator');assert.equal(await (await request()).text(),'first');
 assert.equal((await request('example.org','/%2e%2e%2findex.html')).status,400);
 objects.clear();assert.equal((await request()).status,503);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));db.close();}
});

test('preview origin selection and retirement are scoped and fence pending builds',async()=>{
 const {createWebsiteOrigin}=await import('../dist/server/flow/website-origin.js');
 const {sha256,previewHostname}=await import('../dist/server/flow/website-plan.js');
 const db=new DatabaseSync(':memory:');let server;
 try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db),preview='pr-17',p={...plan,preview};
 const r=store.request(scope,'editor','preview-request-12345',p);
 store.approve(scope,r.id,'operator');const claim=store.claim(scope);
 const bytes=Buffer.from('preview'),files=[{path:'index.html',bytes:bytes.length,sha256:sha256(bytes)}],prefix='flow/'+r.id+'/'+claim.token+'/'+artifactManifest(files).digest+'/';
 store.finish(scope,r.id,claim.token,files,prefix);
 assert.equal(store.selectPreview(scope,r.id,0,'operator').revision,1);
 assert.throws(()=>store.selectPreview(scope,r.id,0,'operator'));
 assert.equal(store.selectedPreview({...scope,tenantId:'two'},preview),null);
 const host=previewHostname(JSON.stringify([scope.projectId,scope.tenantId,scope.environment]),preview,'example.org');
 server=createWebsiteOrigin(store,{async get(ns,k){return k===prefix+'index.html'?{data:bytes}:undefined;}},[{host,scope,preview,previewSuffix:'example.org'}]);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 assert.equal(await(await fetch(url,{headers:{host}})).text(),'preview');
 const queued=store.request(scope,'editor','preview-request-54321',p);store.approve(scope,queued.id,'operator');const running=store.claim(scope);
 assert.equal(store.retirePreview(scope,preview).revision,2);assert.equal(store.retirePreview(scope,preview).revision,2);
 assert.equal((await fetch(url,{headers:{host}})).status,404);
 assert.equal(store.getRelease(scope,queued.id).status,'dead');
 assert.throws(()=>store.finish(scope,queued.id,running.token,files));
 assert.throws(()=>store.request(scope,'editor','preview-request-99999',p));
 assert.throws(()=>store.selectPreview(scope,r.id,2,'operator'));
 }finally{if(server)await new Promise(resolve=>server.close(resolve));db.close();}
});

test('direct website release lookup rejects foreign tenant, project and environment',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two'),('beta','one');");
 const store=new WebsiteStore(db),r=store.request(scope,'editor','detail-key-123456',plan);
 assert.equal(store.getRelease(scope,r.id).id,r.id);
 for(const foreign of [{...scope,tenantId:'two'},{...scope,projectId:'beta'},{...scope,environment:'production'}])assert.throws(()=>store.getRelease(foreign,r.id));
 }finally{db.close();}
});

test('domain dispatch inventory is scoped and excludes provider receipts',async()=>{
 const {SqliteWebsiteAwsJournal}=await import('../dist/server/flow/aws-website-journal.js');
 const db=new DatabaseSync(':memory:');try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const store=new WebsiteStore(db),other={...scope,tenantId:'two'},domain='example.org';
 store.requestDomain(scope,domain);store.requestDomain(other,domain);await store.verifyDomain(scope,domain,async()=>true);
 const journal=new SqliteWebsiteAwsJournal(db),input={scope,domain,operationId:'fixture-domain-001',signal:new AbortController().signal},fingerprint='a'.repeat(64);
 assert.equal(journal.claim(input,'dns',fingerprint),true);assert.equal(journal.settle(input,'dns',fingerprint,{ChangeInfo:{Id:'/change/PRIVATE'}}),true);
 assert.deepEqual(store.inventory(scope).domains[0].dispatch,[{action:'dns',state:'completed',count:1}]);
 assert.deepEqual(store.inventory(other).domains[0].dispatch,[]);
 assert.equal(JSON.stringify(store.inventory(scope).domains).includes('PRIVATE'),false);
 }finally{db.close();}
});

test('website release pages filter status and preserve scope with shared cursors',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 let now=1;const store=new WebsiteStore(db,()=>now);
 const older=store.request(scope,'editor','website-page-key-001',plan);
 now=2;const newer=store.request(scope,'editor','website-page-key-002',{...plan,commit:'b'.repeat(40)});
 store.approve(scope,newer.id,'operator');
 assert.deepEqual(store.inventory(scope,{status:'queued'}).releases.map(r=>r.id),[newer.id]);
 assert.deepEqual(store.inventory(scope,{cursor:'2:'+newer.id}).releases.map(r=>r.id),[older.id]);
 assert.deepEqual(store.inventory({...scope,tenantId:'two'},{cursor:'2:'+newer.id}).releases,[]);
 assert.throws(()=>store.inventory(scope,{status:'unknown'}));
 }finally{db.close();}
});
