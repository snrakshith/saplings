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

import {createDeliveryTelemetryHost} from '../dist/server/delivery/telemetry-host.js';
test('configured telemetry transport uses only authorized scope and exact operation identity',async()=>{
 const calls=[],token='x'.repeat(40);
 const config={endpoint:'https://telemetry.example.invalid/read',bindings:[{...scope,domain:'flow'}]};
 const host=createDeliveryTelemetryHost(config,token,async(url,init)=>{
  const body=JSON.parse(init.body);calls.push(body);
  assert.equal(url.href,config.endpoint);assert.equal(init.redirect,'error');assert.equal(init.headers.authorization,'Bearer '+token);
  return new Response(JSON.stringify({...envelope(),mode:'live',operationId:id,revision:3,events:[{sequence:1,at:Date.now()-100,code:'build-started'}]}),{headers:{'content-type':'application/json'}});
 });
 const signal=new AbortController().signal;
 assert.equal((await readDeliveryObservation(host.observation,scope,'flow',repo)).state,'available');
 await host.diagnostics(scope,{id,revision:3,plan:{kind:'container',spec:{secret:'do-not-send'}}},signal);
 assert.deepEqual(calls[1],{scope,domain:'flow',action:'diagnostics',operationId:id,revision:3});
 await assert.rejects(host.observation({...scope,tenantId:'foreign'},'flow',signal));
 await assert.rejects(host.observation(scope,'altair',signal));
 assert.equal(calls.length,2);
 assert.throws(()=>createDeliveryTelemetryHost({...config,bindings:[...config.bindings,...config.bindings]},token));
 assert.throws(()=>createDeliveryTelemetryHost({...config,endpoint:'http://telemetry.example.invalid'},token));
 const fixture=createDeliveryTelemetryHost(config,token,async()=>new Response(JSON.stringify(envelope()),{headers:{'content-type':'application/json'}}));
 assert.equal((await readDeliveryObservation(fixture.observation,scope,'flow',repo)).state,'unknown');
});
test('usage history only accepts bounded, ordered and fresh numeric samples, preserving missing values',async()=>{
 const observed=envelope(),at=observed.observedAt;
 const sample={at:at-1000,cpuPercent:0,memoryMiB:null,storageGiB:3,secret:'never expose'};
 const read=history=>readDeliveryObservation(async()=>({...observed,resources:[{...observed.resources[0],usageHistory:history}]}),scope,'flow',repo);
 const good=await read([sample,{...sample,at,cpuPercent:42}]);
 assert.equal(good.state,'available');assert.deepEqual(good.resources[0].usageHistory,[{at:at-1000,cpuPercent:0,memoryMiB:null,storageGiB:3},{at,cpuPercent:42,memoryMiB:null,storageGiB:3}]);
 for(const invalid of [[sample,sample],[{...sample,at:at+1}],[{...sample,at:at-86400001}],[{...sample,cpuPercent:101}],Array.from({length:25},(_,i)=>({...sample,at:at-25+i}))]){
  assert.equal((await read(invalid)).state,'unknown');
 }
});

test('native observation reuses authorized provider read and never invokes mutation or invents usage',async()=>{
 const {createNativeDeliveryObservation}=await import('../dist/server/delivery/native-observation.js');
 const operation={id,status:'succeeded',revision:3,plan:{kind:'container',name:'api',spec:{target:'eks'}}};
 const repository={get(){return operation;}};
 let reads=0;
 const profile={scope,domain:'flow',operationId:id,provider:'container:eks',driver:{async authorize(){return true;},async observe(){reads++;return 'verified';},async execute(){throw Error('must never execute');}}};
 const reader=createNativeDeliveryObservation(repository,[profile]);
 const view=await readDeliveryObservation(reader,scope,'flow',repository);
 assert.equal(view.state,'available');assert.equal(view.resources[0].state,'ready');assert.equal(view.resources[0].cpuPercent,null);assert.equal(reads,1);
 assert.equal((await readDeliveryObservation(reader,{...scope,tenantId:'foreign'},'flow',repository)).state,'unknown');assert.equal(reads,1);
 const denied=createNativeDeliveryObservation(repository,[{...profile,driver:{...profile.driver,async authorize(){return false;}}}]);
 assert.equal((await readDeliveryObservation(denied,scope,'flow',repository)).state,'unknown');assert.equal(reads,1);
 const unknown=createNativeDeliveryObservation(repository,[{...profile,driver:{...profile.driver,async observe(){return 'unknown';}}}]);
 assert.equal((await readDeliveryObservation(unknown,scope,'flow',repository)).resources[0].state,'unknown');
 assert.throws(()=>createNativeDeliveryObservation(repository,[profile,profile]));
});
