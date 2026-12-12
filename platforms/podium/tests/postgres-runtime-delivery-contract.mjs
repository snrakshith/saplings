import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {migratePostgres} from '../dist/server/persistence/postgres/postgres-repository.js';
import {PostgresDeliveryOutbox} from '../dist/server/persistence/postgres/postgres-delivery-outbox.js';
import {PostgresRuntimeRepository} from '../dist/server/persistence/postgres/postgres-runtime-repository.js';
export async function runRuntimePostgresContract(pool,peerPool=pool){
 await Promise.all([migratePostgres(pool),migratePostgres(peerPool)]);
 const project='runtime-'+randomUUID(),s={projectId:project,tenantId:'one',environment:'staging'},other={...s,tenantId:'two'};
 const a=new PostgresRuntimeRepository(pool),b=new PostgresRuntimeRepository(peerPool);
 try{
  await pool.query('INSERT INTO console_pg_projects(id,name) VALUES($1,$1)',[project]);
  for(const tenant of ['one','two'])await pool.query("INSERT INTO console_pg_tenants(project_id,id,name,config) VALUES($1,$2,$2,'{}'::jsonb)",[project,tenant]);
  const mobileProfile={id:'app',name:'App',repository:'Owner/Repo',framework:'expo',androidApplicationId:'com.example.app'};
  const profiles=await Promise.all([a.createMobileProfile(s,'editor',mobileProfile),b.createMobileProfile(s,'editor',mobileProfile)]);
  assert.deepEqual(profiles[0],profiles[1]);assert.deepEqual(await a.mobileProfiles(other),[]);
  await assert.rejects(b.createMobileProfile(s,'editor',{...mobileProfile,repository:'foreign/repo'}));
  const service={id:'orders',name:'Orders',repository:'Owner/Orders'};
  const services=await Promise.all([a.createAltairService(s,'editor',service),b.createAltairService(s,'editor',service)]);
  assert.deepEqual(services[0],services[1]);assert.equal(services[0].repository,'owner/orders');
  assert.deepEqual(await a.altairServices(other),[]);
  await assert.rejects(b.createAltairService(s,'editor',{...service,repository:'foreign/repo'}));
  await assert.rejects(b.request(other,'altair','editor','service-scope-key-12345',{kind:'database',name:'db',spec:{engine:'postgres',plan:'dev',serviceId:'orders'}}));
  const plan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev',serviceId:'orders'}};
  const [x,y]=await Promise.all([a.request(s,'altair','editor','idempotency-key-12345',plan),b.request(s,'altair','editor','idempotency-key-12345',plan)]);
  assert.equal(x.id,y.id);
  await assert.rejects(pool.query("UPDATE console_pg_runtime_operations SET lease_token='invalid' WHERE project_id=$1 AND id=$2",[project,x.id]),/console_pg_runtime_lease_shape/);
  await assert.rejects(pool.query("UPDATE console_pg_runtime_operations SET approved_by=requested_by WHERE project_id=$1 AND id=$2",[project,x.id]),/console_pg_runtime_independent_approval/);
  await assert.rejects(pool.query("INSERT INTO console_pg_runtime_events(project_id,tenant_id,environment,id,revision,status,actor,at) VALUES($1,'one','staging',$2,99,'invalid','editor',1)",[project,x.id]),/console_pg_runtime_event_shape/);
  assert.equal((await a.history(s,'altair',x.id)).length,1);
  for(const foreign of [other,{...s,environment:'production'},{...s,projectId:'foreign-'+randomUUID()}]){
   await assert.rejects(b.get(foreign,'altair',x.id));
   await assert.rejects(b.history(foreign,'altair',x.id));
   await assert.rejects(b.transition(foreign,'altair',x.id,1,'operator','approve'));
   assert.deepEqual(await b.list(foreign,'altair'),[]);
   assert.deepEqual((await b.page(foreign,'altair',{})).operations,[]);
   assert.deepEqual((await b.dashboard(foreign,'altair')).activity,[]);
   assert.equal((await b.summary(foreign,'altair')).proposed,0);
  }
  assert.equal((await b.get(s,'altair',x.id)).status,'proposed');
  const outboxA=new PostgresDeliveryOutbox(pool),outboxB=new PostgresDeliveryOutbox(peerPool);
  const events=await Promise.all([outboxA.claim(s),outboxB.claim(s)]);assert.equal(events.filter(Boolean).length,1);const event=events.find(Boolean);assert.equal(event.event.status,'proposed');assert.equal(await outboxA.settle(other,event.event.key,event.token,true),false);assert.equal(await outboxB.settle(s,event.event.key,event.token,true),true);assert.equal((await a.list(other,'altair')).length,0);
  await assert.rejects(b.transition(other,'altair',x.id,1,'operator','approve'));
  await assert.rejects(a.transition(s,'altair',x.id,1,'editor','approve'));
  await a.transition(s,'altair',x.id,1,'operator','approve');
  const claims=await Promise.all([a.claim(s,'altair','a'),b.claim(s,'altair','b')]);assert.equal(claims.filter(Boolean).length,1);
  await pool.query('UPDATE console_pg_runtime_operations SET lease_until=0 WHERE project_id=$1',[project]);
  assert.equal(await a.claim(s,'altair','a'),null);
  await assert.rejects(b.settle(s,'altair',x.id,claims.find(Boolean).token,'b','succeeded'));
  assert.equal((await b.summary(s,'altair')).unknown,1);
  const restarted=new PostgresRuntimeRepository(peerPool);
  assert.equal((await restarted.get(s,'altair',x.id)).status,'unknown');
  assert.equal(await restarted.heartbeat(s,'altair',x.id,claims.find(Boolean).token),false);
  assert.equal((await restarted.request(s,'altair','editor','idempotency-key-12345',plan)).id,x.id);
  await assert.rejects(restarted.get({...s,environment:'production'},'altair',x.id));
  await assert.rejects(a.request(s,'altair','editor','other-request-key-12345',plan));
  assert.equal((await b.history(s,'altair',x.id)).length,4);
  assert.equal((await b.page(s,'altair',{kind:'database',status:'unknown'})).operations[0].id,x.id);
  assert.deepEqual((await b.page(other,'altair',{kind:'database'})).operations,[]);
  assert.deepEqual((await b.page(s,'altair',{status:'unknown',cursor:'0:00000000-0000-0000-0000-000000000000'})).operations,[]);
  assert.deepEqual((await b.page(s,'altair',{resourceId:x.id})).operations,[]);
  assert.deepEqual((await b.page(other,'altair',{resourceId:x.id})).operations,[]);
  await assert.rejects(b.page(s,'flow',{resourceId:x.id}));
  const dashboard=await b.dashboard(s,'altair');assert.deepEqual(dashboard.counts,[{kind:'database',status:'unknown',count:1}]);assert.equal(dashboard.dailyActivity.reduce((n,d)=>n+d.requested,0),1);assert.equal(dashboard.dailyActivity.reduce((n,d)=>n+d.unknown,0),1);assert.equal(dashboard.activity.length,4);assert.equal(dashboard.activity[0].operationId,x.id);assert.deepEqual((await b.dashboard(other,'altair')).counts,[]);assert.deepEqual((await b.dashboard(s,'flow')).activity,[]);
  const container={kind:'container',name:'first',spec:{target:'ecs',runtime:'node',image:'registry.example.org/app@sha256:'+'a'.repeat(64),port:8080,cpu:4096,memoryMiB:16384,replicas:20,maxReplicas:20}};
  const quota=await Promise.allSettled([a.request(s,'flow','editor','quota-race-key-00001',container),b.request(s,'flow','editor','quota-race-key-00002',{...container,name:'second'})]);
  assert.equal(quota.filter(r=>r.status==='fulfilled').length,1);
  assert.match(String(quota.find(r=>r.status==='rejected').reason),/quota exceeded/);
  await assert.doesNotReject(b.request(other,'flow','editor','quota-race-key-00003',container));
  // Database quota race: two independent repository instances compete for the final replicated storage slot.
  const critical=name=>({kind:'database',name,spec:{engine:'postgres',plan:'critical',storageGiB:200}});
  await a.request(s,'altair','editor','t06-storage-key-0001',critical('db-one'));
  await a.request(s,'altair','editor','t06-storage-key-0002',critical('db-two'));
  const storageRace=await Promise.allSettled([a.request(s,'altair','editor','t06-storage-key-0003',critical('db-three')),b.request(s,'altair','editor','t06-storage-key-0004',critical('db-four'))]);
  assert.equal(storageRace.filter(r=>r.status==='fulfilled').length,1);
  assert.match(String(storageRace.find(r=>r.status==='rejected').reason),/quota exceeded: storageGiB/);
  await assert.doesNotReject(b.request(other,'altair','editor','t06-storage-key-0003',critical('db-three')));
 }finally{
  for(const table of ['console_pg_delivery_outbox','console_pg_runtime_events','console_pg_runtime_operations','console_pg_tenants'])await pool.query('DELETE FROM '+table+' WHERE project_id=$1',[project]);
  await pool.query('DELETE FROM console_pg_projects WHERE id=$1',[project]);
 }
}
