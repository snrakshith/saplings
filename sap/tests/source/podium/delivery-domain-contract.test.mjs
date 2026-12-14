import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryClient} from '@saplings/sdk/delivery';
import {runtimePlan} from '../dist/server/delivery/runtime-plans.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
test('canonical typed domain requests use the exact scope and existing server validation',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method,body)=>{calls.push({path,method,body});return body;});
 const mobile={kind:'mobile',name:'app',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',releaseKind:'ota',runtimeVersion:'1.0',channel:'staging',signingRef:'secret:mobile/signing'}};
 const db={kind:'database',name:'db',spec:{engine:'postgres',plan:'standard',storageGiB:20}};
 const job={kind:'scheduled-job',name:'job',spec:{image:'registry.example.org/app@sha256:'+'b'.repeat(64),schedule:'0 2 * * *',timeZone:'Etc/UTC',overlap:'Forbid',timeoutSeconds:900}};
 for(const plan of [mobile,db,job]){
  assert.equal(runtimePlan(plan,scope).kind,plan.kind);
  await client.requestDomainOperation(plan,'fixture-request-12345');
 }
 assert.ok(calls[0].path.endsWith('/tenants/one/environments/staging/delivery-platform/runtime/flow'));
 assert.ok(calls.slice(1).every(c=>c.path.endsWith('/tenants/one/environments/staging/delivery-platform/runtime/altair')));
 assert.ok(calls.every(c=>c.method==='POST'&&c.body.idempotencyKey==='fixture-request-12345'));
 assert.throws(()=>runtimePlan({...mobile,spec:{...mobile.spec,commit:'main'}},scope));
 assert.throws(()=>runtimePlan({...job,spec:{...job.spec,image:'app:latest'}},scope));
});
test('direct detail lookup does not depend on inventory window and rejects invalid identifiers',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method,body,signal)=>{calls.push({path,method,body,signal});return {id:'fixture'};});
 const id='00000000-0000-0000-0000-000000000001',signal=new AbortController().signal;
 await client.operation('altair',id,signal);
 assert.equal(calls[0].path,'/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/altair/'+id);
 assert.equal(calls[0].method,'GET');assert.equal(calls[0].signal,signal);
 assert.throws(()=>client.operation('altair','../foreign'));assert.equal(calls.length,1);
});

test('direct release lookup uses scoped SDK path and abort signal',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method,body,signal)=>{calls.push({path,method,body,signal});return {};});
 const id='00000000-0000-0000-0000-000000000001',signal=new AbortController().signal;
 await client.websiteRelease(id,signal);
 assert.deepEqual(calls,[{path:'/projects/alpha/tenants/one/environments/staging/delivery-platform/websites/'+id,method:'GET',body:undefined,signal}]);
 assert.throws(()=>client.websiteRelease('../foreign'));assert.equal(calls.length,1);
});

test('inventory SDK keeps filters inside the existing scoped read path',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method)=>{calls.push({path,method});return {};});
 await client.operationsPage('altair',{kind:'backup',status:'succeeded'});
 assert.deepEqual(calls,[{path:'/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/altair?kind=backup&status=succeeded',method:'GET'}]);
});

test('database-related inventory is canonical and rejects cross-domain identifiers',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method)=>{calls.push({path,method});return {};});
 const id='00000000-0000-0000-0000-000000000001';
 await client.operationsPage('altair',{resourceId:id,kind:'backup'});
 assert.deepEqual(calls,[{path:'/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/altair?kind=backup&resourceId='+id,method:'GET'}]);
 assert.throws(()=>client.operationsPage('flow',{resourceId:id}));
 assert.throws(()=>client.operationsPage('altair',{resourceId:'../foreign'}));
});

test('website release paging uses canonical scoped API',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method)=>{calls.push({path,method});return {};});
 await client.websitesPage({status:'ready',cursor:'100:00000000-0000-0000-0000-000000000001'});
 assert.deepEqual(calls,[{path:'/projects/alpha/tenants/one/environments/staging/delivery-platform/websites?status=ready&cursor=100%3A00000000-0000-0000-0000-000000000001',method:'GET'}]);
});

test('canonical reconciliation alias and transition guards share a single scoped transport',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method,body)=>{calls.push({path,method,body});return {};});
 const id='00000000-0000-0000-0000-000000000001';
 await client.reconcile('altair',id,3);await client.reconcilePostgres(id,3);
 assert.deepEqual(calls[0],calls[1]);
 for(const rev of [0,-1,1.5,NaN,Infinity]){
  assert.throws(()=>client.reconcilePostgres(id,rev),/Invalid revision/);
  assert.throws(()=>client.transition('altair',id,'approve',rev),/Invalid revision/);
 }
 assert.equal(calls.length,2);
});

test('legacy inventory aliases and typed request entry points use the same canonical implementation',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method,body,signal)=>{calls.push({path,method,body,signal});return {};});
 const signal=new AbortController().signal;
 await client.websites(signal);await client.websitesPage({},signal);
 await client.operations('altair',signal);await client.operationsPage('altair',{},signal);
 const plan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}};
 await client.request('altair',plan,'alias-key-123456789');await client.requestDomainOperation(plan,'alias-key-123456789');
 for(let i=0;i<6;i+=2)assert.deepEqual(calls[i],calls[i+1]);
 assert.throws(()=>client.requestDomainOperation({kind:'unknown'},'alias-key-123456789'),/Invalid runtime kind/);
 assert.equal(calls.length,6);
});

test('OTA rollout SDK validates revisions and percentages and retains canonical scope',async()=>{
 const calls=[],client=deliveryClient(scope,async(path,method,body,signal)=>{calls.push({path,method,body,signal});return {};});
 const id='00000000-0000-0000-0000-000000000001',signal=new AbortController().signal;
 await client.otaRollout(id,signal);await client.selectOtaRollout(id,0,25);
 assert.deepEqual(calls,[{path:'/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/flow/'+id+'/rollout',method:'GET',body:undefined,signal},{path:'/projects/alpha/tenants/one/environments/staging/delivery-platform/runtime/flow/'+id+'/rollout',method:'POST',body:{revision:0,percent:25},signal:undefined}]);
 for(const [revision,percent] of [[-1,0],[0,101],[1,2.5]])assert.throws(()=>client.selectOtaRollout(id,revision,percent));
 assert.throws(()=>client.otaRollout('../foreign'));assert.equal(calls.length,2);
});
