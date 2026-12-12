import test from 'node:test';
import assert from 'node:assert/strict';
import {readDeliveryObservation} from '../dist/server/delivery/provider-observation.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},id='00000000-0000-0000-0000-000000000001';
const repo={get(s,d,key){assert.deepEqual(s,scope);assert.equal(d,'flow');assert.equal(key,id);return {id,status:'succeeded',plan:{kind:'container',name:'api'}};}};
const envelope=()=>({scope,domain:'flow',mode:'fixture',observedAt:Date.now(),resources:[{operationId:id,kind:'container',state:'degraded',cpuPercent:30,secret:'never expose',name:'untrusted'}]});
test('provider observation verifies scoped journal association and projects only safe metrics',async()=>{
 const result=await readDeliveryObservation(async()=>envelope(),scope,'flow',repo);
 assert.equal(result.state,'available');assert.equal(result.mode,'fixture');assert.equal(result.resources[0].name,'api');assert.equal(result.resources[0].memoryMiB,null);
 assert.deepEqual(result.alerts,[{operationId:id,code:'degraded'}]);assert.ok(!JSON.stringify(result).includes('never expose'));
});
test('missing, mismatched, stale, unauthorized and production fixture observations fail closed',async()=>{
 assert.equal((await readDeliveryObservation(undefined,scope,'flow',repo)).state,'unavailable');
 for(const raw of [{...envelope(),scope:{...scope,tenantId:'other'}},{...envelope(),observedAt:Date.now()-61000},{...envelope(),resources:[{...envelope().resources[0],cpuPercent:101}]}])assert.equal((await readDeliveryObservation(async()=>raw,scope,'flow',repo)).state,'unknown');
 assert.equal((await readDeliveryObservation(async()=>({...envelope(),scope:{...scope,environment:'production'}}),{...scope,environment:'production'},'flow',repo)).state,'unknown');
 assert.equal((await readDeliveryObservation(async()=>envelope(),scope,'flow',{get(){throw Error('Not found');}})).state,'unknown');
 assert.equal((await readDeliveryObservation(()=>new Promise(()=>{}),scope,'flow',repo,5)).state,'unknown');
});
