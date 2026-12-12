import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { runtimePlan,containerPreview,scheduledJobPreview,validateSchedule,scopedNamespace } from '../dist/server/delivery/runtime-plans.js';
import { RuntimeOperationStore } from '../dist/server/delivery/runtime-store.js';
import { runRuntimeOperation } from '../dist/server/delivery/runtime-worker.js';
import { operatorMayAccess } from '../dist/server/middleware/operator-policy.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const other={...scope,tenantId:'two'};
const image='registry.example.org/app@sha256:'+'a'.repeat(64);
const container={kind:'container',name:'api',spec:{image,port:8080,target:'eks',runtime:'node'}};
const database={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev',storageGiB:10}};
function fixture(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");return db;}
test('plans enforce pinned images, mobile runners, engine fields and cron policy',()=>{
 const plan=runtimePlan(container,scope);assert.ok(containerPreview(scope,plan).files.length);
 assert.notEqual(scopedNamespace(scope),scopedNamespace(other));
 assert.throws(()=>runtimePlan({...container,spec:{...container.spec,image:'app:latest'}},scope));
 const mobile=runtimePlan({kind:'mobile',name:'app',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'ios',framework:'expo',channel:'staging',signingRef:'secret:ios/key'}},scope);
 assert.equal(mobile.spec.runner,'macos');
 assert.throws(()=>runtimePlan({...database,spec:{...database.spec,partitions:1}},scope));
 assert.throws(()=>validateSchedule('99 * * * *'));
 const job=runtimePlan({kind:'scheduled-job',name:'job',spec:{image,schedule:'0 2 * * *'}},scope);
 assert.equal(scheduledJobPreview(scope,job).spec.suspend,true);
});
test('durable operations scope, idempotency, approval, cancellation and unknown recovery',()=>{
 const db=fixture();try{let now=1;const store=new RuntimeOperationStore(db,()=>now);
 const first=store.request(scope,'flow','editor','request-key-123456',container);
 assert.equal(store.request(scope,'flow','editor','request-key-123456',container).id,first.id);
 assert.equal(store.list(other,'flow').length,0);
 assert.throws(()=>store.transition(other,'flow',first.id,1,'operator','approve'));
 assert.throws(()=>store.transition(scope,'flow',first.id,1,'editor','approve'));
 store.transition(scope,'flow',first.id,1,'operator','approve');
 const claim=store.claim(scope,'flow','worker');assert.ok(claim);now+=60001;
 assert.equal(store.claim(scope,'flow','worker2'),null);
 assert.throws(()=>store.settle(scope,'flow',first.id,claim.token,'worker','succeeded'));
 assert.equal(store.list(scope,'flow')[0].status,'unknown');
 assert.throws(()=>store.request(scope,'flow','editor','request-key-654321',container));
 const second=store.request(scope,'flow','editor','request-key-654321',{...container,name:'api-two'});
 assert.equal(store.transition(scope,'flow',second.id,1,'operator','cancel').status,'cancelled');
 assert.equal(store.history(scope,'flow',first.id).length,4);
 }finally{db.close();}
});
test('provider port requires observation; no retry of uncertain outcomes',async()=>{
 const db=fixture();try{const store=new RuntimeOperationStore(db);
 const req=store.request(scope,'altair','editor','request-key-123456',database);
 store.transition(scope,'altair',req.id,1,'operator','approve');
 assert.throws(()=>store.request(scope,'altair','editor','backup-key-123456',{kind:'backup',name:'backup',spec:{resourceId:req.id,encryptionRef:'secret:key'}}));
 const driver={async authorize(){return true;},async execute(){return 'submitted';},async observe(){return 'verified';}};
 assert.equal((await runRuntimeOperation(store,scope,'altair','worker',driver)).status,'succeeded');
 const backup=store.request(scope,'altair','editor','backup-key-123456',{kind:'backup',name:'backup',spec:{resourceId:req.id,encryptionRef:'secret:key'}});
 store.transition(scope,'altair',backup.id,1,'operator','approve');
 assert.equal((await runRuntimeOperation(store,scope,'altair','worker',{...driver,async observe(){return 'unknown';}})).status,'unknown');
 assert.equal(store.claim(scope,'altair','worker'),null);
 }finally{db.close();}
});
test('runtime routes have narrow role and environment gates',()=>{
 const path='/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/altair';
 const grant={id:'editor',role:'editor',projects:['alpha'],projectEnvironments:{alpha:['staging']}};
 assert.equal(operatorMayAccess(grant,'POST',path),true);
 assert.equal(operatorMayAccess({...grant,role:'viewer'},'POST',path),false);
 assert.equal(operatorMayAccess(grant,'POST',path.replace('staging','production')),false);
 assert.equal(operatorMayAccess(grant,'POST',path+'/00000000-0000-0000-0000-000000000000/approve'),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',path+'/00000000-0000-0000-0000-000000000000/approve'),true);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',path),false);
});

test('provider preview is not a deployment and validates Fargate sizing',async()=>{
 const {ecsPreview,databasePreview}=await import('../dist/server/delivery/runtime-plans.js');
 const ecs=runtimePlan({...container,spec:{...container.spec,target:'ecs',cpu:512,memoryMiB:1024}},scope);
 assert.equal(ecsPreview(scope,ecs).applied,false);
 assert.throws(()=>runtimePlan({...container,spec:{...container.spec,target:'ecs',cpu:256,memoryMiB:16384}},scope));
 const postgres=databasePreview(scope,runtimePlan(database,scope));
 assert.equal(postgres.manifest.kind,'Cluster');
 assert.equal(postgres.applied,false);
 const valkey=databasePreview(scope,runtimePlan({...database,spec:{engine:'valkey',plan:'dev'}},scope));
 assert.equal(valkey.manifest,null);
});

test('resource quota is checked transactionally across domains and retains uncertain capacity',()=>{
 const db=fixture();try{
  const store=new RuntimeOperationStore(db);
  const plan={...container,spec:{...container.spec,target:'ecs',cpu:4096,memoryMiB:16384,replicas:20,maxReplicas:20}};
  const first=store.request(scope,'flow','editor','quota-key-12345678',plan);
  assert.equal(store.request(scope,'flow','editor','quota-key-12345678',plan).id,first.id);
  assert.throws(()=>store.request(scope,'flow','editor','quota-key-87654321',{...plan,name:'api-two'}),/quota exceeded/);
  assert.doesNotThrow(()=>store.request(other,'flow','editor','quota-key-87654321',{...plan,name:'api-two'}));
  store.transition(scope,'flow',first.id,1,'operator','cancel');
  assert.doesNotThrow(()=>store.request(scope,'flow','editor','quota-key-87654321',{...plan,name:'api-two'}));
 }finally{db.close();}
});

test('dashboard aggregates the full scoped journal, limits activity and never exposes configuration',()=>{
 const db=fixture();try{
 const store=new RuntimeOperationStore(db,()=>100);
 const mobile={kind:'mobile',name:'app',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',channel:'staging',signingRef:'secret:mobile/signing',androidApplicationId:'com.example.app',iosBundleId:'com.example.app-ios'}};
 const first=store.request(scope,'flow','editor','dashboard-mobile-key-001',mobile);
 assert.equal(first.plan.spec.androidApplicationId,'com.example.app');
 assert.throws(()=>runtimePlan({...mobile,spec:{...mobile.spec,androidApplicationId:'invalid/id'}},scope));
 store.request(other,'flow','editor','dashboard-mobile-key-001',mobile);
 store.request(scope,'altair','editor','dashboard-db-key-000001',database);
 for(let i=0;i<51;i++){
  const req=store.request(scope,'flow','editor','dashboard-test-key-'+i,{...container,name:'service-'+i});
  store.transition(scope,'flow',req.id,1,'operator','cancel');
 }
 const result=store.dashboard(scope,'flow');
 assert.deepEqual(result.counts,[{kind:'container',status:'cancelled',count:51},{kind:'mobile',status:'proposed',count:1}]);
 assert.equal(result.dailyActivity.at(-1).requested,52);assert.equal(result.dailyActivity.at(-1).cancelled,51);
 assert.equal(store.dashboard(other,'flow').dailyActivity.at(-1).requested,1);
 assert.equal(result.outbox.pending,104);assert.equal(store.dashboard(other,'flow').outbox.pending,1);
 assert.equal(result.activity.length,100);assert.equal(result.basis,'operation-journal');
 assert.equal(JSON.stringify(result).includes('secret:mobile/signing'),false);
 assert.equal(store.dashboard(other,'flow').counts[0].count,1);
 assert.deepEqual(store.dashboard(scope,'altair').counts,[{kind:'database',status:'proposed',count:1}]);
 }finally{db.close();}
});

test('mobile profiles are scoped, immutable and checked atomically against release plans',()=>{
 const db=fixture();try{
 const store=new RuntimeOperationStore(db,()=>100);
 const profile={id:'app',name:'App',repository:'Owner/Repo',framework:'expo',androidApplicationId:'com.example.app'};
 const saved=store.createMobileProfile(scope,'editor',profile);
 assert.equal(saved.repository,'owner/repo');assert.deepEqual(store.createMobileProfile(scope,'editor',profile),saved);
 assert.throws(()=>store.createMobileProfile(scope,'editor',{...profile,repository:'other/repo'}),/already exists/);
 assert.deepEqual(store.mobileProfiles(other),[]);
 const mobile={kind:'mobile',name:'app',spec:{profileId:'app',repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',channel:'staging',signingRef:'secret:mobile/signing',androidApplicationId:'com.example.app'}};
 assert.throws(()=>store.request(other,'flow','editor','profile-release-key-0001',mobile),/scoped mobile project/);
 assert.throws(()=>store.request(scope,'flow','editor','profile-release-key-0001',{...mobile,spec:{...mobile.spec,repository:'foreign/repo'}}),/scoped mobile project/);
 assert.equal(store.request(scope,'flow','editor','profile-release-key-0001',mobile).plan.spec.profileId,'app');
 assert.throws(()=>db.prepare("UPDATE podium_mobile_profiles SET created_by='other'").run(),/immutable/);
 }finally{db.close();}
});

test('runtime inventory pages filter the complete journal and never cross scope',()=>{
 const db=fixture();try{
 const store=new RuntimeOperationStore(db,()=>100);
 for(let i=0;i<105;i++){const op=store.request(scope,'flow','editor','inventory-key-000-'+i,{...container,name:'svc-'+i});store.transition(scope,'flow',op.id,1,'operator','cancel');}
 store.request(other,'flow','editor','foreign-inventory-key',container);
 store.request(scope,'altair','editor','inventory-db-key',database);
 const a=store.page(scope,'flow',{kind:'container',status:'cancelled'});
 assert.equal(a.operations.length,100);assert.ok(a.nextCursor);
 const b=store.page(scope,'flow',{kind:'container',status:'cancelled',cursor:a.nextCursor});
 assert.equal(b.operations.length,5);assert.equal(b.nextCursor,null);
 assert.equal(new Set([...a.operations,...b.operations].map(op=>op.id)).size,105);
 assert.equal(store.page(other,'flow',{status:'cancelled',cursor:a.nextCursor}).operations.length,0);
 assert.throws(()=>store.page(scope,'flow',{kind:'database'}));assert.throws(()=>store.page(scope,'flow',{cursor:'invalid'}));
 }finally{db.close();}
});

test('database lifecycle journal filters by scoped resource and rejects flow filters',async()=>{
 const db=fixture();try{
 const store=new RuntimeOperationStore(db);
 const driver={async authorize(){return true;},async execute(){return 'submitted';},async observe(){return 'verified';}};
 const provision=async(s,name)=>{
  const op=store.request(s,'altair','editor','resource-key-'+name,{...database,name});
  store.transition(s,'altair',op.id,1,'operator','approve');
  assert.equal((await runRuntimeOperation(store,s,'altair','worker',driver)).status,'succeeded');
  return op.id;
 };
 const a=await provision(scope,'first'),b=await provision(scope,'second'),foreign=await provision(other,'third');
 for(const [s,id,name] of [[scope,a,'one'],[scope,b,'two'],[other,foreign,'three']])store.request(s,'altair','editor','backup-related-key-'+name,{kind:'backup',name,spec:{resourceId:id,encryptionRef:'secret:backups/key'}});
 assert.equal(store.page(scope,'altair',{resourceId:a,kind:'backup'}).operations.length,1);
 assert.equal(store.page(scope,'altair',{resourceId:a}).operations[0].plan.spec.resourceId,a);
 assert.deepEqual(store.page(other,'altair',{resourceId:a}).operations,[]);
 assert.throws(()=>store.page(scope,'flow',{resourceId:a}));
 }finally{db.close();}
});
