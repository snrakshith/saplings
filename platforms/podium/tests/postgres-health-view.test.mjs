import test from 'node:test';
import assert from 'node:assert/strict';
import {readPostgresHealth} from '../dist/server/altair/postgres-health-view.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const operation={id:'op',status:'succeeded',plan:{kind:'database',spec:{engine:'postgres'}}};
const good={state:'ready',instances:3,readyInstances:3,primary:'private-name',nativeObserved:true,replicas:2,streamingReplicas:2,maxReplayLagBytes:0,tls:true,writable:true,secret:'never expose'};
test('scoped PostgreSQL health projects only verified public counts and zero lag',async()=>{
 const view=await readPostgresHealth(async(s,o)=>{assert.deepEqual(s,scope);assert.equal(o,operation);return good;},scope,operation);
 assert.equal(view.state,'ready');assert.equal(view.maxReplayLagBytes,0);assert.ok(view.observedAt>0);
 assert.equal(Object.hasOwn(view,'primary'),false);assert.equal(Object.hasOwn(view,'secret'),false);
});
test('unconfigured and non-ready observations cannot fabricate readiness',async()=>{
 let calls=0;const read=async()=>{calls++;return good;};
 assert.equal((await readPostgresHealth(undefined,scope,operation)).state,'unavailable');
 assert.equal((await readPostgresHealth(read,scope,{...operation,status:'unknown'})).state,'unavailable');
 assert.equal(calls,0);
 for(const value of [{...good,tls:false},{...good,streamingReplicas:1},{...good,replicas:NaN}]){
  const view=await readPostgresHealth(async()=>value,scope,operation);
  assert.equal(view.state,'unknown');assert.equal(view.replicas,null);
 }
 assert.equal((await readPostgresHealth(async()=>({...good,state:'degraded',writable:false}),scope,operation)).state,'degraded');
 const unprobed=await readPostgresHealth(async()=>({...good,state:'degraded',nativeObserved:false,replicas:0,tls:false,writable:false}),scope,operation);
 assert.equal(unprobed.state,'degraded');assert.equal(unprobed.readyInstances,3);assert.equal(unprobed.replicas,null);assert.equal(unprobed.tls,null);
 assert.equal((await readPostgresHealth(async()=>({...good,nativeObserved:false}),scope,operation)).state,'unknown');
});
test('timeout aborts reader and errors return no raw provider details',async()=>{
 let aborted=false;
 const view=await readPostgresHealth(async(_s,_o,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve(good);},{once:true})),scope,operation,5);
 assert.equal(view.state,'unknown');assert.equal(aborted,true);
 const failed=await readPostgresHealth(async()=>{throw Error('private token');},scope,operation);
 assert.equal(failed.state,'unknown');assert.equal(JSON.stringify(failed).includes('private token'),false);
});
