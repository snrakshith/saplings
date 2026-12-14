import test from 'node:test';
import assert from 'node:assert/strict';
import {InMemoryStore} from '@saplings/sdk';
import {createDeliveryNotificationRelay} from '../dist/server/delivery/notification-relay.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const other={...scope,environment:'production'};
const resourceId='00000000-0000-0000-0000-000000000001';
const event={kind:'runtime',resourceId,revision:3,key:'runtime:'+resourceId+':3',status:'unknown',at:1};
const signal=new AbortController().signal;
function fixture(){
 const store=new InMemoryStore(),bindings=[{scope,inboxTenantId:'alpha-staging-one'},{scope:other,inboxTenantId:'alpha-production-one'}];
 const config={store,bindings,async resolve(s){return {context:{tenantId:s.environment==='staging'?'alpha-staging-one':'alpha-production-one',actorId:'delivery-worker'},recipientId:'user-1'};},async authorize(){return true;}};
 return {store,config,relay:createDeliveryNotificationRelay(config)};
}
test('durable event replay deduplicates in canonical SDK inbox and isolates environments',async()=>{
 const {store,relay}=fixture();
 await Promise.all([relay(scope,event,signal),relay(scope,event,signal)]);
 await relay(other,event,signal);
 const staging=await store.list('alpha-staging-one','inapp-notifications'),production=await store.list('alpha-production-one','inapp-notifications');
 assert.equal(staging.length,1);assert.equal(production.length,1);assert.notEqual(staging[0].id,production[0].id);
 assert.equal(staging[0].to,'user-1');assert.equal(staging[0].body,'Runtime operation requires independent reconciliation.');
});
test('notification rejects unbound, unauthorized and malformed events; ignores intermediate events',async()=>{
 const {store,config,relay}=fixture();
 await assert.rejects(relay({...scope,tenantId:'two'},event,signal));
 await assert.rejects(relay(scope,{...event,key:'wrong'},signal));
 await assert.rejects(createDeliveryNotificationRelay({...config,async authorize(){return false;}})(scope,event,signal));
 await assert.rejects(createDeliveryNotificationRelay({...config,async resolve(){return {context:{tenantId:'wrong',actorId:'worker'},recipientId:'user-1'};}})(scope,event,signal));
 await relay(scope,{...event,status:'running'},signal);
 assert.equal((await store.list('alpha-staging-one','inapp-notifications')).length,0);
 assert.throws(()=>createDeliveryNotificationRelay({...config,bindings:[...config.bindings,{scope:{...scope,tenantId:'two'},inboxTenantId:'alpha-staging-one'}]}));
});

test('requester-bound notification composition checks the journal and blocks recipient changes on replay',async()=>{
 const {createNotificationWorkerOutbox}=await import('../dist/server/delivery/notification-host.js');
 const {InputError}=await import('../dist/server/input.js');
 const {store,config}=fixture();
 let recipient='user-1';
 const runtime={get(s,domain,id){if(s.tenantId!=='one'||domain!=='flow'||id!==resourceId)throw new InputError('Not found.',404);return {id,requestedBy:'editor',revision:3};},history(){return [{revision:3,status:'unknown',at:1}];}};
 const worker=createNotificationWorkerOutbox({store,bindings:config.bindings,runtime,outbox:{},async resolve(s,requester){assert.equal(requester,'editor');return {context:{tenantId:s.environment==='staging'?'alpha-staging-one':'alpha-production-one',actorId:'delivery-worker'},recipientId:recipient};},async authorize(){return true;}});
 const handler=worker.bindings[0].handler;
 await handler(scope,event,signal);
 await handler(scope,event,signal);
 recipient='user-2';
 await assert.rejects(handler(scope,event,signal));
 await assert.rejects(handler(scope,{...event,at:2},signal));
 await assert.rejects(handler(scope,{...event,resourceId:'00000000-0000-0000-0000-000000000002',key:'runtime:00000000-0000-0000-0000-000000000002:3'},signal));
 const rows=await store.list('alpha-staging-one','inapp-notifications');assert.equal(rows.length,1);assert.equal(rows[0].to,'user-1');
});

test('durable runtime events reach SDK inbox through actual SQLite outbox composition',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {RuntimeOperationStore}=await import('../dist/server/delivery/runtime-store.js');
 const {SqliteDeliveryOutbox,relayDeliveryEvent}=await import('../dist/server/delivery/outbox.js');
 const {createNotificationWorkerOutbox}=await import('../dist/server/delivery/notification-host.js');
 const db=new DatabaseSync(':memory:');try{
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 const runtime=new RuntimeOperationStore(db),outbox=new SqliteDeliveryOutbox(db),{store,config}=fixture();
 const worker=createNotificationWorkerOutbox({store,outbox,runtime,bindings:config.bindings,async resolve(s,requester){assert.equal(requester,'editor');return config.resolve(s);},async authorize(){return true;}});
 const operation=runtime.request(scope,'flow','editor','notification-outbox-key-001',{kind:'container',name:'api',spec:{target:'eks',runtime:'node',image:'registry.example.org/api@sha256:'+'a'.repeat(64),port:8080}});
 runtime.transition(scope,'flow',operation.id,1,'operator','cancel');
 const handler=worker.bindings[0].handler;
 assert.equal(await relayDeliveryEvent(outbox,scope,handler,signal),true);
 assert.equal(await relayDeliveryEvent(outbox,scope,handler,signal),true);
 assert.equal(await relayDeliveryEvent(outbox,scope,handler,signal),false);
 const rows=await store.list('alpha-staging-one','inapp-notifications');
 assert.equal(rows.length,1);assert.equal(rows[0].body,'Runtime operation was cancelled.');
 assert.deepEqual(await store.list('alpha-production-one','inapp-notifications'),[]);
 }finally{db.close();}
});

test('hosted notification binds exact requester, rechecks membership and uses replay-stable alert receipt',async()=>{
 const {createHostedNotificationOutbox}=await import('../dist/server/delivery/notification-host.js');
 const {InputError}=await import('../dist/server/input.js');
 const {store}=fixture(),calls=[];
 const runtime={get(s,domain,id){if(domain!=='flow'||id!==resourceId)throw new InputError('Not found.',404);return {id,requestedBy:'editor',revision:3};},history(){return [{revision:3,status:'unknown',at:1}];}};
 let allowed=true,receipt=true;
 const settings={store,outbox:{},runtime,bindings:[{scope,inboxTenantId:'alpha-staging-one',actorId:'delivery-worker',recipients:{editor:'user-1'}}],membershipEndpoint:'https://identity.example.invalid/check',membershipToken:'x'.repeat(40),alertEndpoint:'https://alerts.example.invalid/events',alertToken:'y'.repeat(40)};
 const worker=createHostedNotificationOutbox(settings,async(url,init)=>{
  const body=JSON.parse(init.body);calls.push({url:url.href,body});
  return new Response(JSON.stringify(url.hostname.startsWith('identity')?{...body,allowed}:{accepted:receipt,eventId:body.eventId}),{headers:{'content-type':'application/json'}});
 });
 const handler=worker.bindings[0].handler;
 await handler(scope,event,signal);
 await handler(scope,event,signal);
 const alerts=calls.filter(c=>c.url===settings.alertEndpoint);
 assert.equal(alerts.length,2);assert.equal(alerts[0].body.eventId,alerts[1].body.eventId);
 assert.equal((await store.list('alpha-staging-one','inapp-notifications')).length,1);
 allowed=false;await assert.rejects(handler(scope,event,signal));
 assert.equal(calls.filter(c=>c.url===settings.alertEndpoint).length,2);
 allowed=true;receipt=false;await assert.rejects(handler(scope,event,signal));
 assert.equal((await store.list('alpha-staging-one','inapp-notifications')).length,1);
});
