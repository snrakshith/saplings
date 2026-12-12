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
