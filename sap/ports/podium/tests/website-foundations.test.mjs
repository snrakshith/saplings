import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {WebsiteStore} from '../dist/server/flow/website-store.js';
import {websitePlan} from '../dist/server/flow/website-plan.js';
import {ingestGithubMergedPreview} from '../dist/server/flow/github-static-source.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const plan={repository:'owner/repo',commit:'a'.repeat(40),framework:'vite'};
test('public build variables cannot set arbitrary process or secret keys',()=>{
 assert.equal(websitePlan({...plan,variables:{VITE_PUBLIC_URL:'https://example.org'}}).variables.VITE_PUBLIC_URL,'https://example.org');
 assert.equal(websitePlan({...plan,framework:'astro',variables:{PUBLIC_URL:'https://example.org'}}).variables.PUBLIC_URL,'https://example.org');
 for(const variables of [{PATH:'/tmp'},{NODE_OPTIONS:'--require=evil'},{VITE_PUBLIC_TOKEN:'secret'},{PUBLIC_URL:'wrong-framework'}])assert.throws(()=>websitePlan({...plan,variables}));
 assert.throws(()=>websitePlan({...plan,framework:'static',variables:{PUBLIC_URL:'x'}}));
 assert.throws(()=>websitePlan({...plan,secrets:{KEY:'secret:fixture/key'}}));
});
test('signed merged PR retirement fences work, ignores unmerged closes and rejects unrelated repository',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 try{
 const store=new WebsiteStore(db),secret='x'.repeat(32),binding={scope,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
 const r=store.request(scope,'editor','preview-job-123456',{...plan,preview:'pr-7'});store.approve(scope,r.id,'operator');const claim=store.claim(scope);
 const event={action:'closed',number:7,repository:{id:123,full_name:'owner/repo'},installation:{id:456},pull_request:{number:7,merged:false,base:{ref:'main',repo:{id:123}}}};
 const send=(event,overrides={})=>{const body=Buffer.from(JSON.stringify(event)),signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');return ingestGithubMergedPreview({body,signature,secret,binding,authorize:async()=>true,retire:store.retirePreview.bind(store),...overrides});};
 assert.equal(await send(event),null);
 assert.equal(store.getRelease(scope,r.id).status,'running');
 const merged={...event,pull_request:{...event.pull_request,merged:true}};
 await assert.rejects(send(merged,{signature:'sha256='+'0'.repeat(64)}));
 await assert.rejects(send({...merged,repository:{id:999,full_name:'owner/repo'}}));
 assert.equal((await send(merged)).retired,true);assert.equal((await send(merged)).revision,1);
 assert.equal(store.getRelease(scope,r.id).status,'dead');assert.equal(store.heartbeat(scope,r.id,claim.token),false);
 assert.equal(store.preview({...scope,tenantId:'two'},'pr-7').retired,false);
 store.request(scope,'editor','other-preview-123456',{...plan,repository:'owner/other',preview:'pr-8'});
 await assert.rejects(send({...merged,number:8,pull_request:{...merged.pull_request,number:8}}));
 }finally{db.close();}
});

test('build stage journal is bounded, replay-safe and lease fenced',async()=>{
 const {runWebsiteJob}=await import('../dist/server/flow/website-worker.js');
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 try{
 const store=new WebsiteStore(db),r=store.request(scope,'editor','stage-job-1234567',plan);store.approve(scope,r.id,'operator');
 const objects=new Map(),storage={async put(s,k,data){objects.set(s+k,data);return {key:k,size:data.length,version:'v1'};},async get(s,k){return {data:objects.get(s+k)};}};
 const runner={async build(){return {checkedOutCommit:plan.commit,files:[{path:'index.html',data:Buffer.from('hello')}]};}};
 await runWebsiteJob(store,scope,runner,storage);
 assert.deepEqual(store.history(scope,r.id).buildLogs.map(l=>l.stage),['build-started','build-completed','upload-started','upload-verified']);
 assert.throws(()=>store.history({...scope,tenantId:'two'},r.id));
 const b=store.request(scope,'editor','stage-job-7654321',plan);store.approve(scope,b.id,'operator');const claim=store.claim(scope);
 store.recordBuildStage(scope,b.id,claim.token,'build-started');store.recordBuildStage(scope,b.id,claim.token,'build-started');
 assert.equal(store.history(scope,b.id).buildLogs.length,1);
 assert.throws(()=>store.recordBuildStage(scope,b.id,'stale','build-completed'));
 assert.throws(()=>store.recordBuildStage(scope,b.id,claim.token,'raw credential'));
 store.fail(scope,b.id,claim.token);assert.throws(()=>store.recordBuildStage(scope,b.id,claim.token,'attempt-failed'));
 }finally{db.close();}
});

test('GitHub framework checkout pins repository, commit and blob identity and removes scratch data',async()=>{
 const {githubSource}=await import('../dist/server/flow/github-static-source.js');
 const {generateKeyPairSync,createHash}=await import('node:crypto');
 const {readFile,stat}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const blobs=new Map(),tree=[];
 for(const [path,content] of [['package.json','{"dependencies":{"vite":"1"}}'],['package-lock.json','{}'],['src/main.ts','export {};']]){
 const data=Buffer.from(content),sha=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
 blobs.set(sha,{sha,encoding:'base64',content:data.toString('base64'),size:data.length});tree.push({path,sha,size:data.length,type:'blob',mode:'100644'});
 }
 const binding={scope,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'dist',framework:'vite'};
 const source=githubSource({appId:'123',privateKey:privateKey.export({format:'pem',type:'pkcs8'}).toString(),bindings:[binding]},async(url)=>{
 const path=new URL(url).pathname;let value;
 if(path.endsWith('/access_tokens'))value={token:'fixture',permissions:{contents:'read'}};
 else if(path==='/repos/owner/repo')value={id:123,full_name:'owner/repo'};
 else if(path.endsWith('/git/ref/heads/main'))value={ref:'refs/heads/main',object:{type:'commit',sha:plan.commit}};
 else if(path.includes('/git/commits/'))value={sha:plan.commit,tree:{sha:'b'.repeat(40)}};
 else if(path.includes('/git/trees/'))value={sha:'b'.repeat(40),truncated:false,tree};
 else if(path.includes('/git/blobs/'))value=blobs.get(path.split('/').at(-1));
 return new Response(JSON.stringify(value));
 });
 const input={scope,release:{plan:websitePlan(plan)},signal:new AbortController().signal};
 const checkout=await source.checkout(input);
 try{assert.equal(checkout.commit,plan.commit);assert.equal(await readFile(join(checkout.directory,'src/main.ts'),'utf8'),'export {};');}finally{await checkout.close();}
 await assert.rejects(stat(checkout.directory));
 await assert.rejects(source.checkout({...input,scope:{...scope,tenantId:'two'}}));
 tree[2].mode='120000';await assert.rejects(source.checkout(input));
});

test('framework push uses configured framework instead of default static',async()=>{
 const {ingestGithubStaticPush}=await import('../dist/server/flow/github-static-source.js');
 const secret='x'.repeat(32),binding={scope,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'dist',framework:'vite'};
 const body=Buffer.from(JSON.stringify({repository:{id:123,full_name:'owner/repo'},installation:{id:456},ref:'refs/heads/main',deleted:false,after:plan.commit}));
 const signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 await ingestGithubStaticPush({body,signature,secret,binding,authorize:async()=>true,request:(s,actor,key,p)=>{assert.deepEqual(s,scope);assert.equal(p.framework,'vite');assert.equal(p.output,'dist');return {id:'fixture'};}});
});

test('website health verifies the selected manifest through pinned public egress',async()=>{
 const {createWebsiteHealthProbe}=await import('../dist/server/flow/website-health.js');
 const {artifactManifest,sha256}=await import('../dist/server/flow/website-plan.js');
 const data=Buffer.from('hello'),manifest=artifactManifest([{path:'index.html',bytes:data.length,sha256:sha256(data)}]);
 let release={id:'release',plan:{preview:null},status:'ready',manifest,artifactPrefix:'verified'},address='8.8.8.8',wrong=false,changed=false,calls=0;
 const health=createWebsiteHealthProbe({bindings:[{scope,domain:'site.example.org'}],source:{async selectedRelease(){return release;},async selectedPreview(){return null;}},authorize:async()=>true,verifyOwnership:async()=>true,resolve:async()=>[{address,family:4}],read:async(host,ip,path,bytes)=>{calls++;assert.equal(host,'site.example.org');assert.equal(ip,'8.8.8.8');assert.equal(path,'/index.html');assert.equal(bytes,data.length);if(changed)release={...release,id:'other'};return {bytes:data.length,sha256:wrong?'0'.repeat(64):sha256(data)};}});
 const signal=new AbortController().signal;
 assert.equal((await health(scope,'site.example.org',signal)).status,'verified');
 wrong=true;assert.equal((await health(scope,'site.example.org',signal)).status,'mismatch');
 wrong=false;changed=true;assert.equal((await health(scope,'site.example.org',signal)).status,'selection-changed');
 address='127.0.0.1';assert.equal((await health(scope,'site.example.org',signal)).status,'unavailable');assert.equal(calls,3);
 await assert.rejects(health({...scope,tenantId:'two'},'site.example.org',signal));
});

test('AWS dispatch journal replays minimal receipts, denies cross-scope and never retries uncertainty',async()=>{
 const {SqliteWebsiteAwsJournal,createWebsiteAwsDispatch}=await import('../dist/server/flow/aws-website-journal.js');
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 try{
 const store=new WebsiteStore(db),domain='site.example.org';store.requestDomain(scope,domain);await store.verifyDomain(scope,domain,async()=>true);
 const journal=new SqliteWebsiteAwsJournal(db),dispatch=createWebsiteAwsDispatch(journal,async()=>true);
 const input={scope,domain,operationId:'operation-123456789',signal:new AbortController().signal};
 const fp='a'.repeat(64),arn='arn:aws:acm:us-east-1:123456789012:certificate/00000000-0000-0000-0000-000000000000';let writes=0;
 const write=async()=>{writes++;return {CertificateArn:arn,unexpected:'credential'};};
 assert.deepEqual(await dispatch(input,'certificate',write,fp),{CertificateArn:arn});
 assert.deepEqual(await dispatch(input,'certificate',write,fp),{CertificateArn:arn});assert.equal(writes,1);
 await assert.rejects(dispatch(input,'certificate',write,'b'.repeat(64)));assert.equal(writes,1);
 await assert.rejects(dispatch({...input,scope:{...scope,tenantId:'two'}},'certificate',write,fp));assert.equal(writes,1);
 await assert.rejects(dispatch(input,'dns',async()=>{writes++;throw Error('lost response');},fp));
 await assert.rejects(dispatch(input,'dns',async()=>{writes++;return {ChangeInfo:{Id:'/change/C1'}};},fp));assert.equal(writes,2);
 assert.equal(journal.get(input,'dns').state,'unknown');
 }finally{db.close();}
});

test('domain activation resumes on certificate, distribution and DNS observations',async()=>{
 const {activateWebsiteDomain,invalidateWebsiteDomain}=await import('../dist/server/flow/aws-website-workflow.js');
 const input={scope,domain:'site.example.org',operationId:'workflow-123456789',signal:new AbortController().signal};
 let issued=false,deployed=false,dns=false,validation=0,aliases=0;
 const provider={async requestCertificate(){return {arn:'certificate'};},async certificate(){return {issued,validation:[{}]};},async createCertificateValidation(){validation++;},async configureDistribution(){return {configured:true,deployed};},async verifyRouting(){return {distributionReady:deployed,certificateIssued:issued,httpsEnforced:true,dnsConfigured:dns};},async createAlias(){aliases++;},async invalidate(){return {id:'I1234567890'};},async invalidationStatus(){return {id:'I1234567890',completed:true};}};
 assert.equal((await activateWebsiteDomain(provider,input)).status,'certificate-pending');assert.equal(validation,1);
 issued=true;assert.equal((await activateWebsiteDomain(provider,input)).status,'distribution-pending');
 deployed=true;assert.equal((await activateWebsiteDomain(provider,input)).status,'dns-pending');assert.equal(aliases,1);
 dns=true;assert.equal((await activateWebsiteDomain(provider,input)).status,'configured');
 assert.equal((await invalidateWebsiteDomain(provider,input)).completed,true);
});

test('closed preview is reversible, fenced and resistant to stale observations',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one');");
 try{
 const store=new WebsiteStore(db),preview='pr-55',p={...plan,preview},r=store.request(scope,'editor','preview-closed-12345',p);store.approve(scope,r.id,'operator');const claim=store.claim(scope);
 const {artifactManifest}=await import('../dist/server/flow/website-plan.js'),files=[{path:'index.html',bytes:1,sha256:'b'.repeat(64)}];store.finish(scope,r.id,claim.token,files,'flow/'+r.id+'/'+claim.token+'/'+artifactManifest(files).digest+'/');
 store.selectPreview(scope,r.id,0,'operator');
 const closed=store.observePreview(scope,preview,p.repository,'closed',2000);assert.equal(closed.suspended,true);assert.equal(store.selectedPreview(scope,preview),null);
 assert.throws(()=>store.request(scope,'editor','preview-closed-23456',p));assert.equal(store.observePreview(scope,preview,p.repository,'open',1000).suspended,true);
 const reopened=store.observePreview(scope,preview,p.repository,'open',3000);assert.equal(reopened.suspended,false);assert.equal(reopened.requiresSelection,true);assert.equal(store.selectedPreview(scope,preview),null);
 assert.throws(()=>store.selectPreview(scope,r.id,1,'operator'));store.selectPreview(scope,r.id,reopened.revision,'operator');assert.equal(store.selectedPreview(scope,preview).id,r.id);
 assert.throws(()=>store.observePreview(scope,preview,'owner/other','closed',4000));assert.equal(store.observePreview(scope,preview,p.repository,'closed',2000).suspended,false);
 }finally{db.close();}
});

test('GitHub source rejects commits outside the bound branch and closed/forked previews before blob reads',async()=>{
 const {githubStaticSource}=await import('../dist/server/flow/github-static-source.js');
 const {generateKeyPairSync}=await import('node:crypto');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const binding={scope,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
 let prState='closed',headRepo=123,blobReads=0;
 const runner=githubStaticSource({appId:'123',privateKey:privateKey.export({format:'pem',type:'pkcs8'}).toString(),bindings:[binding]},async(url,opts)=>{
 const path=new URL(url).pathname;
 if(path.endsWith('/access_tokens'))return new Response(JSON.stringify({token:'fixture',permissions:JSON.parse(opts.body).permissions}));
 if(path==='/repos/owner/repo')return new Response(JSON.stringify({id:123,full_name:'owner/repo'}));
 if(path.endsWith('/git/ref/heads/main'))return new Response(JSON.stringify({ref:'refs/heads/main',object:{type:'commit',sha:'b'.repeat(40)}}));
 if(path.includes('/compare/'))return new Response(JSON.stringify({status:'diverged',base_commit:{sha:'a'.repeat(40)},merge_base_commit:{sha:'c'.repeat(40)}}));
 if(path.endsWith('/pulls/7'))return new Response(JSON.stringify({number:7,state:prState,merged:false,head:{sha:'a'.repeat(40),repo:{id:headRepo}},base:{ref:'main',repo:{id:123}}}));
 blobReads++;throw Error('Unexpected source access.');
 });
 const input={scope,release:{plan:websitePlan({repository:'owner/repo',commit:'a'.repeat(40),framework:'static',output:'public'})},signal:new AbortController().signal};
 await assert.rejects(runner.build(input),/outside the bound branch/);
 const preview={...input,release:{plan:{...input.release.plan,preview:'pr-7'}}};
 await assert.rejects(runner.build(preview),/not the bound open pull request head/);
 prState='open';headRepo=999;await assert.rejects(runner.build(preview),/not the bound open pull request head/);assert.equal(blobReads,0);
});

test('build diagnostic codes are scoped, bounded and never store arbitrary compiler text',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 try{
 const store=new WebsiteStore(db),r=store.request(scope,'editor','diagnostic-job-123456',plan);store.approve(scope,r.id,'operator');
 const {runWebsiteJob}=await import('../dist/server/flow/website-worker.js');
 const {WebsiteBuildFailure}=await import('../dist/server/flow/build-diagnostics.js');
 const runner={async build(input){await input.report('source-verified');await input.report('source-verified');throw new WebsiteBuildFailure('compiler-failed');}};
 await assert.rejects(runWebsiteJob(store,scope,runner,{}));
 assert.deepEqual(store.history(scope,r.id).diagnostics.map(d=>d.code),['source-verified','compiler-failed']);
 assert.throws(()=>store.history({...scope,tenantId:'two'},r.id));
 const claim=store.claim(scope);assert.throws(()=>store.recordBuildDiagnostic(scope,r.id,claim.token,'raw password text'));
 store.fail(scope,r.id,claim.token);assert.throws(()=>store.recordBuildDiagnostic(scope,r.id,claim.token,'cancelled'));
 }finally{db.close();}
});
