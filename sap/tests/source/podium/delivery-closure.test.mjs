import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {WebsiteStore} from '../dist/server/flow/website-store.js';
import {ingestGithubStaticPush} from '../dist/server/flow/github-static-source.js';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
import {runtimeScheduler} from '../dist/server/delivery/runtime-scheduler.js';
const s={projectId:'alpha',tenantId:'one',environment:'staging'},other={...s,tenantId:'two'};
function dbFixture(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");return db;}
test('signed push creates replay-stable independent approval request',async()=>{
 const db=dbFixture();try{
 const store=new WebsiteStore(db),secret='s'.repeat(32),binding={scope:s,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
 const body=Buffer.from(JSON.stringify({repository:{id:123,full_name:'owner/repo'},installation:{id:456},ref:'refs/heads/main',deleted:false,after:'a'.repeat(40)}));
 const signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 const input={body,signature,secret,binding,authorize:async()=>true,request:store.request.bind(store)};
 const first=await ingestGithubStaticPush(input),repeat=await ingestGithubStaticPush(input);
 assert.equal(first.id,repeat.id);assert.equal(first.status,'awaiting-approval');assert.equal(store.inventory(other).releases.length,0);
 await assert.rejects(ingestGithubStaticPush({...input,binding:{...binding,repositoryId:999}}));
 await assert.rejects(ingestGithubStaticPush({...input,signature:'sha256='+'0'.repeat(64)}));
 await assert.rejects(ingestGithubStaticPush({...input,authorize:async()=>false}));
 }finally{db.close();}
});
test('scheduler rotates across explicit scopes and never retries unknown work',async()=>{
 const db=dbFixture();try{
 const store=new RuntimeOperationStore(db),plan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}};
 for(const scope of [s,other]){const op=store.request(scope,'altair','editor','idempotency-key-12345',plan);store.transition(scope,'altair',op.id,1,'operator','approve');}
 const order=[],driver={async authorize(){return true;},async execute({scope}){order.push(scope.tenantId);return 'submitted';},async observe(){return 'unknown';}};
 const scheduler=runtimeScheduler(store,[{scope:s,domain:'altair',driver},{scope:other,domain:'altair',driver}],'fixture-worker');
 await scheduler.tick(1);await scheduler.tick(1);await scheduler.tick(2);
 assert.deepEqual(order,['one','two']);assert.equal(store.summary(s,'altair').unknown,1);
 }finally{db.close();}
});

test('unknown reconciliation requires independent provider observation and current revision',async()=>{
 const {reconcileRuntimeOperation}=await import('../dist/server/delivery/runtime-reconcile.js');
 const db=dbFixture();try{
 const store=new RuntimeOperationStore(db),plan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}};
 const op=store.request(s,'altair','editor','idempotency-key-12345',plan);store.transition(s,'altair',op.id,1,'operator','approve');
 const claim=store.claim(s,'altair','worker');const unknown=store.settle(s,'altair',op.id,claim.token,'worker','unknown');
 const host={async authorize(){return true;},async observe(){return 'unknown';}};
 assert.equal(await reconcileRuntimeOperation(store,s,'altair',unknown,'operator',host),null);
 await assert.rejects(reconcileRuntimeOperation(store,s,'altair',unknown,'editor',host));
 const settled=await reconcileRuntimeOperation(store,s,'altair',unknown,'operator',{...host,async observe(){return 'verified-success';}});
 assert.equal(settled.status,'succeeded');assert.equal(settled.outcome,'reconciled-succeeded');
 assert.equal(await reconcileRuntimeOperation(store,s,'altair',unknown,'operator',host),null);
 }finally{db.close();}
});

test('GitHub App source runner verifies repository and blob identity',async()=>{
 const {createHash,generateKeyPairSync}=await import('node:crypto');
 const {githubStaticSource}=await import('../dist/server/flow/github-static-source.js');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const data=Buffer.from('<html>fixture</html>'),blobSha=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
 const commit='a'.repeat(40),tree='b'.repeat(40),binding={scope:s,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
 const config={appId:'123',privateKey:privateKey.export({format:'pem',type:'pkcs8'}).toString(),bindings:[binding]};
 const release={plan:{repository:'owner/repo',commit,framework:'static',root:'.',output:'public',preview:null,secrets:{},variables:{}}};
 let tamper=false;
 const send=async(url,opts)=>{
  const path=new URL(url).pathname;
  let out;
  if(path==='/app/installations/456/access_tokens'){assert.deepEqual(JSON.parse(opts.body),{repository_ids:[123],permissions:{contents:'read'}});out={token:'fixture-token',permissions:{contents:'read'}};}
  else if(path==='/repos/owner/repo')out={id:123,full_name:'owner/repo'};
  else if(path.endsWith('/git/ref/heads/main'))out={ref:'refs/heads/main',object:{type:'commit',sha:commit}};
  else if(path.endsWith('/git/commits/'+commit))out={sha:commit,tree:{sha:tree}};
  else if(path.endsWith('/git/trees/'+tree))out={sha:tree,truncated:false,tree:[{path:'public/index.html',type:'blob',mode:'100644',sha:blobSha,size:data.length}]};
  else if(path.endsWith('/git/blobs/'+blobSha))out={sha:blobSha,size:data.length,encoding:'base64',content:(tamper?Buffer.alloc(data.length):data).toString('base64')};
  else throw Error('Unexpected path');
  return new Response(JSON.stringify(out),{headers:{'content-type':'application/json'}});
 };
 const runner=githubStaticSource(config,send);
 const input={scope:s,release,signal:new AbortController().signal};
 const built=await runner.build(input);assert.equal(built.checkedOutCommit,commit);assert.deepEqual(Buffer.from(built.files[0].data),data);
 await assert.rejects(runner.build({...input,scope:other}));
 tamper=true;await assert.rejects(runner.build(input));
});
test('CloudNativePG driver requires native connection verification after readiness',async()=>{
 const {createPostgresProvisioner}=await import('../dist/server/altair/postgres-provisioner.js');
 const nsUid='00000000-0000-0000-0000-000000000001';
 const operation={id:'fixture-operation',plan:{kind:'database',name:'db',spec:{engine:'postgres',plan:'dev',storageGiB:10}},status:'running',revision:3,requestedBy:'editor',approvedBy:'operator',createdAt:1,updatedAt:1,outcome:null};
 let created=null,connected=false;
 const runner=async(args,stdin)=>{
  if(args.includes('jsonpath={.metadata.uid}'))return {stdout:nsUid};
  if(args.includes('get'))return {stdout:created?JSON.stringify(created):''};
  if(args.includes('create')&&!args.includes('--dry-run=server'))created={...JSON.parse(stdin),status:{readyInstances:1,conditions:[{type:'Ready',status:'True'}]}};
  return {stdout:''};
 };
 const driver=createPostgresProvisioner({bindings:[{scope:s,context:'fixture',namespaceUid:nsUid}],runner,authorize:async()=>true,verifyConnectivity:async()=>connected,dispatch:async(_input,write)=>{await write();return 'submitted';}});
 const input={scope:s,operation,signal:new AbortController().signal,fence:'fixture'};
 assert.equal(await driver.execute(input),'submitted');
 assert.equal(await driver.observe(input),'unknown');
 connected=true;assert.equal(await driver.observe(input),'verified');
 assert.equal(await driver.authorize(other,operation),false);
});

test('independent worker exits cooperatively and reconciliation finds older records',async()=>{
 const {runDeliveryWorker}=await import('../dist/server/delivery/worker-host.js');
 const db=dbFixture();
 try{
 const store=new RuntimeOperationStore(db),controller=new AbortController();
 const op=store.request(s,'altair','editor','worker-stop-123456',{kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}});
 store.transition(s,'altair',op.id,1,'operator','approve');
 const driver={async authorize(){return true;},async execute({signal}){controller.abort();assert.equal(signal.aborted,true);return 'unknown';},async observe(){throw Error('Must not observe aborted job');}};
 await runDeliveryWorker({runtime:store,workerId:'fixture',bindings:[{scope:s,domain:'altair',driver}],close(){}},controller.signal,250);
 assert.equal(store.get(s,'altair',op.id).status,'unknown');
 assert.throws(()=>store.get(other,'altair',op.id));
 }finally{db.close();}
});

test('raw webhook HTTP server checks signature, scoped binding and replay',async()=>{
 const {createGithubWebhookServer}=await import('../dist/server/flow/github-webhook-server.js');
 const db=dbFixture();let server;
 try{
 const store=new WebsiteStore(db),secret='w'.repeat(32),id='fixture-webhook-123456',source={scope:s,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
 server=createGithubWebhookServer([{id,secret,source}],async()=>true,store.request.bind(store));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port+'/github/'+id;
 const body=JSON.stringify({repository:{id:123,full_name:'owner/repo'},installation:{id:456},ref:'refs/heads/main',deleted:false,after:'a'.repeat(40)});
 const signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 const post=(sig)=>fetch(url,{method:'POST',headers:{'content-type':'application/json','x-github-event':'push','x-hub-signature-256':sig},body});
 const first=await post(signature),second=await post(signature);
 assert.equal(first.status,202);assert.equal(second.status,202);assert.equal((await first.json()).id,(await second.json()).id);
 assert.equal((await post('sha256='+'0'.repeat(64))).status,403);
 assert.equal(store.inventory(other).releases.length,0);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));db.close();}
});

test('typed client builds scoped paths and rejects unsafe identifiers',async()=>{
 const {deliveryClient}=await import('../dist/shared/delivery-client.js');
 const calls=[],client=deliveryClient(s,async(...args)=>{calls.push(args);return {};});
 await client.operations('altair');await client.selectWebsite('00000000-0000-0000-0000-000000000000',3);
 assert.equal(calls[0][0],'/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/altair');
 assert.deepEqual(calls[1].slice(1,3),['POST',{revision:3}]);
 assert.throws(()=>deliveryClient({...s,tenantId:'../other'},async()=>{}));
 assert.throws(()=>client.websiteHistory('../other'));
});
test('CNPG resize uses UID/resourceVersion tests and verifies actual storage expansion',async()=>{
 const {createPostgresResizeDriver}=await import('../dist/server/altair/postgres-resize.js');
 const {scopedNamespace}=await import('../dist/server/delivery/runtime-plans.js');
 const {createHash}=await import('node:crypto');
 const db=dbFixture();try{
 const store=new RuntimeOperationStore(db),resource=store.request(s,'altair','editor','resize-db-request-12345',{kind:'database',name:'db',spec:{engine:'postgres',plan:'dev',storageGiB:10}});
 store.transition(s,'altair',resource.id,1,'operator','approve');
 const claim=store.claim(s,'altair','worker');store.settle(s,'altair',resource.id,claim.token,'worker','succeeded');
 const operation=store.request(s,'altair','editor','resize-request-12345',{kind:'resize',name:'db-resize',spec:{resourceId:resource.id,storageGiB:20}});
 const uid='00000000-0000-0000-0000-000000000001',identity=createHash('sha256').update(JSON.stringify([JSON.stringify([s.projectId,s.tenantId,s.environment]),resource.id])).digest('hex').slice(0,32);
 let size='10Gi',expanded=false,writes=0;
 const runner=async args=>{
 if(args.includes('namespace')&&args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
 if(args.includes('pvc'))return {stdout:JSON.stringify({items:[{kind:'PersistentVolumeClaim',metadata:{name:'db-1',namespace:scopedNamespace(s),labels:{'cnpg.io/cluster':'db','cnpg.io/pvcRole':'PG_DATA','cnpg.io/instanceName':'db-1'},ownerReferences:[{apiVersion:'postgresql.cnpg.io/v1',kind:'Cluster',name:'db',uid}]},spec:{volumeName:'pv-1',resources:{requests:{storage:size}}},status:{phase:'Bound',capacity:{storage:expanded?size:'10Gi'},conditions:[]}}]})};
 if(args.includes('patch')){
  const patch=JSON.parse(args[args.indexOf('-p')+1]);assert.equal(patch[0].path,'/metadata/uid');assert.equal(patch[1].path,'/metadata/resourceVersion');
  if(!args.includes('--dry-run=server')){writes++;size=patch[3].value;}return {stdout:''};
 }
 return {stdout:JSON.stringify({kind:'Cluster',metadata:{name:'db',namespace:scopedNamespace(s),uid,resourceVersion:'1',labels:{'saplings.io/operation':identity,'app.kubernetes.io/managed-by':'podium'}},spec:{instances:1,storage:{size}},status:{readyInstances:1,conditions:[{type:'Ready',status:'True'}]}})};
 };
 const driver=createPostgresResizeDriver({repository:store,runner,bindings:[{scope:s,context:'fixture',namespaceUid:uid}],authorize:async()=>true,dispatch:async(_input,write)=>{await write();return 'submitted';},verifyExpandedStorage:async()=>expanded});
 const input={scope:s,operation,signal:new AbortController().signal,fence:'fixture'};
 assert.equal(await driver.execute(input),'submitted');assert.equal(writes,1);assert.equal(await driver.observe(input),'unknown');
 expanded=true;assert.equal(await driver.observe(input),'verified');
 size='30Gi';assert.equal(await driver.execute(input),'rejected-before-write');assert.equal(writes,1);
 }finally{db.close();}
});

test('AWS website provider refuses unrelated DNS records and verifies exact HTTPS binding',async()=>{
 const {createAwsWebsiteProvider}=await import('../dist/server/flow/aws-website.js');
 const account='123456789012',domain='site.example.org',certificate='arn:aws:acm:us-east-1:'+account+':certificate/00000000-0000-0000-0000-000000000000';
 const b={scope:s,account,region:'us-east-1',domain,zoneId:'Z1234567890',distributionId:'E1234567890',distributionDomain:'dabc123.cloudfront.net'};
 let dns=null,caller=account,writes=0,viewerProtocol='redirect-to-https',deployment='Deployed',certificateState='ISSUED',beforeDnsDispatch=()=>{};
 const run=async args=>{
 const [service,action]=args;
 if(service==='sts')return {Account:caller};
 if(action==='get-distribution')return {Distribution:{Id:b.distributionId,ARN:'arn:aws:cloudfront::'+account+':distribution/'+b.distributionId,DomainName:b.distributionDomain,Status:deployment,DistributionConfig:{Enabled:true,Aliases:{Items:[domain]},DefaultCacheBehavior:{ViewerProtocolPolicy:viewerProtocol},ViewerCertificate:{ACMCertificateArn:certificate,SSLSupportMethod:'sni-only'}}}};
 if(action==='describe-certificate')return {Certificate:{CertificateArn:certificate,DomainName:domain,SubjectAlternativeNames:[domain],Status:certificateState}};
 if(action==='get-hosted-zone')return {HostedZone:{Id:'/hostedzone/'+b.zoneId,Name:'example.org.',Config:{PrivateZone:false}}};
 if(action==='list-resource-record-sets')return {ResourceRecordSets:dns?[dns]:[]};
 if(action==='change-resource-record-sets'){writes++;dns=JSON.parse(args[args.indexOf('--change-batch')+1]).Changes[0].ResourceRecordSet;return {ChangeInfo:{Id:'/change/C123'}};}
 if(action==='request-certificate')return {CertificateArn:certificate};
 if(action==='create-invalidation')return {Invalidation:{Id:'I1234567890',Status:'InProgress'}};
 throw Error('Unexpected AWS command');
 };
 const provider=createAwsWebsiteProvider({bindings:[b],run,authorize:async()=>true,verifyOwnership:async()=>true,dispatch:async(_input,kind,write)=>{if(kind==='dns')beforeDnsDispatch();return write();}});
 const input={scope:s,domain,operationId:'operation-fixture-12345',signal:new AbortController().signal};
 assert.equal((await provider.requestCertificate(input)).arn,certificate);
 assert.equal((await provider.verifyRouting(input)).dnsConfigured,false);
 for(const [change,restore] of [
  [()=>{viewerProtocol='allow-all';},()=>{viewerProtocol='redirect-to-https';}],
  [()=>{deployment='InProgress';},()=>{deployment='Deployed';}],
  [()=>{certificateState='PENDING_VALIDATION';},()=>{certificateState='ISSUED';}]
 ]){
  beforeDnsDispatch=change;
  await assert.rejects(provider.createAlias(input),/HTTPS/);
  assert.equal(writes,0);
  restore();
 }
 beforeDnsDispatch=()=>{};
 assert.equal((await provider.createAlias(input)).existing,false);
 assert.equal((await provider.createAlias(input)).existing,true);
 assert.equal(writes,1);
 assert.equal((await provider.verifyRouting(input)).dnsConfigured,true);
 assert.equal((await provider.invalidate(input)).completed,false);
 dns={Name:domain+'.',Type:'A',ResourceRecords:[{Value:'192.0.2.1'}]};
 await assert.rejects(provider.createAlias(input));assert.equal(writes,1);
 caller='000000000000';await assert.rejects(provider.verifyRouting(input));
});

test('CNPG health distinguishes missing, degraded, ready and mismatched identities',async()=>{
 const {createPostgresHealthReader}=await import('../dist/server/altair/postgres-health.js');
 const {scopedNamespace}=await import('../dist/server/delivery/runtime-plans.js');
 const {createHash}=await import('node:crypto');
 const op={id:'00000000-0000-0000-0000-000000000010',plan:{kind:'database',name:'db',spec:{engine:'postgres',plan:'standard',storageGiB:10}}};
 const ns=scopedNamespace(s),uid='00000000-0000-0000-0000-000000000001',identity=createHash('sha256').update(JSON.stringify([JSON.stringify([s.projectId,s.tenantId,s.environment]),op.id])).digest('hex').slice(0,32);
 let present=true,valid=true,tls=true,streaming=1;
 const runner=async args=>{
 if(args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
 if(args.includes('service'))return {stdout:JSON.stringify({metadata:{name:'db-rw',namespace:ns},spec:{type:'ClusterIP',clusterIP:'10.0.0.1'}})};
 if(!present)return {stdout:''};
 return {stdout:JSON.stringify({kind:'Cluster',metadata:{name:'db',namespace:ns,labels:{'saplings.io/operation':valid?identity:'other','app.kubernetes.io/managed-by':'podium'}},spec:{instances:2,storage:{size:'10Gi'}},status:{readyInstances:2,currentPrimary:'db-1',conditions:[{type:'Ready',status:'True'}]}})};
 };
 const health=createPostgresHealthReader({bindings:[{scope:s,context:'fixture',namespaceUid:uid}],runner,authorize:async()=>true,nativeProbe:async input=>{assert.equal(input.hostname,'db-rw.'+ns+'.svc');return {database:'app',user:'app',tls,writable:true,replicas:1,streamingReplicas:streaming,maxReplayLagBytes:0};}});
 const signal=new AbortController().signal;
 const ready=await health(s,op,signal);assert.equal(ready.state,'ready');assert.equal(ready.nativeObserved,true);assert.equal(ready.storageGiB,10);
 streaming=0;assert.equal((await health(s,op,signal)).state,'degraded');
 streaming=1;tls=false;assert.equal((await health(s,op,signal)).state,'degraded');
 valid=false;assert.equal((await health(s,op,signal)).state,'unknown');
 present=false;assert.equal((await health(s,op,signal)).state,'missing');
 await assert.rejects(health(other,op,signal));
});

test('T02 populated scope isolation for website releases and runtime operations',()=>{
 const db=dbFixture();
 try{
  db.exec("INSERT INTO tenants VALUES('beta','one');");
  const website=new WebsiteStore(db),runtime=new RuntimeOperationStore(db);
  const scopes=[s,other,{...s,projectId:'beta'},{...s,environment:'production'}];
  const webPlan={repository:'owner/repo',commit:'a'.repeat(40),framework:'vite'};
  const dbPlan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}};
  const rows=scopes.map(scope=>({
   scope,website:website.request(scope,'editor','t02-website-key-12345',webPlan),
   runtime:runtime.request(scope,'altair','editor','t02-runtime-key-12345',dbPlan)
  }));
  assert.equal(new Set(rows.map(r=>r.website.id)).size,scopes.length);
  assert.equal(new Set(rows.map(r=>r.runtime.id)).size,scopes.length);
  for(const row of rows){
   assert.deepEqual(website.inventory(row.scope).releases.map(r=>r.id),[row.website.id]);
   assert.equal(website.getRelease(row.scope,row.website.id).id,row.website.id);
   assert.equal(website.history(row.scope,row.website.id).events.length,1);
   assert.deepEqual(runtime.list(row.scope,'altair').map(r=>r.id),[row.runtime.id]);
   assert.deepEqual(runtime.page(row.scope,'altair',{}).operations.map(r=>r.id),[row.runtime.id]);
   assert.equal(runtime.get(row.scope,'altair',row.runtime.id).id,row.runtime.id);
   assert.equal(runtime.history(row.scope,'altair',row.runtime.id).length,1);
   assert.equal(runtime.summary(row.scope,'altair').proposed,1);
   assert.equal(runtime.dashboard(row.scope,'altair').activity[0].operationId,row.runtime.id);
   for(const foreign of rows.filter(r=>r!==row)){
    assert.throws(()=>website.getRelease(row.scope,foreign.website.id));
    assert.throws(()=>website.history(row.scope,foreign.website.id));
    assert.throws(()=>website.approve(row.scope,foreign.website.id,'operator'));
    assert.throws(()=>runtime.get(row.scope,'altair',foreign.runtime.id));
    assert.throws(()=>runtime.history(row.scope,'altair',foreign.runtime.id));
    assert.throws(()=>runtime.transition(row.scope,'altair',foreign.runtime.id,1,'operator','approve'));
   }
  }
  for(const row of rows){
   assert.equal(website.getRelease(row.scope,row.website.id).status,'awaiting-approval');
   assert.equal(runtime.get(row.scope,'altair',row.runtime.id).status,'proposed');
  }
 }finally{db.close();}
});
