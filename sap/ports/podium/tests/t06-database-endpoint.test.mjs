import test from 'node:test';
import assert from 'node:assert/strict';
import {createDatabaseEndpointResolver} from '../dist/server/altair/database-endpoint.js';
import {provisionerNamespace,provisionerOperationIdentity} from '../dist/server/altair/provisioner-identity.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'};
const uid='00000000-0000-0000-0000-000000000001';
const serviceUid='00000000-0000-0000-0000-000000000002';
function fixture(engine='postgres',portNumber=5432){
 const operation={id:'db1',status:'running',plan:{kind:'database',name:'db',spec:{engine}}};
 const bindings=[{scope,context:'fixture',namespaceUid:uid}];
 const profile={engine,service:'db-internal',serviceUid,port:portNumber,caReference:'secret:db/ca'};
 const observation={namespace:provisionerNamespace(scope),name:profile.service,uid:serviceUid,operationIdentity:provisionerOperationIdentity(scope,operation.id),type:'ClusterIP',ports:[portNumber]};
 const signal=new AbortController().signal;
 let probes=0;
 const port={async authorize(){return true;},async verifyNamespace(){return true;},async profile(){return profile;},
  async observeService(){return observation;},async verifyNative(target,endpoint){probes++;assert.equal(endpoint.tls.required,true);assert.equal(endpoint.tls.rejectUnauthorized,true);assert.equal(endpoint.hostname,endpoint.tls.serverName);return true;}};
 return {operation,bindings,profile,observation,signal,port,probes:()=>probes};
}
const run=(f,s=scope)=>createDatabaseEndpointResolver(f.bindings,f.port)(s,f.operation,f.signal);
test('all four engines resolve only the configured internal DNS endpoint after native verification',async()=>{
 for(const [engine,port] of [['postgres',5432],['mongodb',27017],['valkey',6379],['kafka',9093]]){
  const f=fixture(engine,port),result=await run(f);
  assert.equal(result.hostname,'db-internal.'+provisionerNamespace(scope)+'.svc.cluster.local');
  assert.equal(result.port,port);assert.equal(result.engine,engine);assert.equal(f.probes(),1);
 }
});
test('foreign scope and changed namespace UID cannot reach native probe',async()=>{
 const f=fixture();
 assert.equal(await run(f,{...scope,tenantId:'other'}),null);
 f.port.verifyNamespace=async()=>false;
 assert.equal(await run(f),null);assert.equal(f.probes(),0);
});
test('invalid service profile or external DNS cannot reach native probe',async()=>{
 for(const patch of [{service:'attacker.example'},{service:'-invalid'},{port:0},{port:65536},{engine:'kafka'},{caReference:'raw-secret'}]){
  const f=fixture();Object.assign(f.profile,patch);
  assert.equal(await run(f),null);assert.equal(f.probes(),0);
 }
});
test('foreign or externally exposed service is rejected',async()=>{
 for(const patch of [{namespace:'foreign'},{uid:'00000000-0000-0000-0000-000000000003'},{operationIdentity:'foreign'},{name:'another'},{type:'ExternalName'},{type:'NodePort'},{externalName:'external.example'},{externalIPs:['192.0.2.1']},{ports:[1234]}]){
  const f=fixture();Object.assign(f.observation,patch);
  assert.equal(await run(f),null);assert.equal(f.probes(),0);
 }
});
test('failed TLS, revoked authorization and provider failure fail closed',async()=>{
 let f=fixture();f.port.verifyNative=async()=>false;assert.equal(await run(f),null);
 f=fixture();f.port.observeService=async()=>{throw Error('unavailable');};assert.equal(await run(f),null);
 f=fixture();let allowed=true;f.port.authorize=async()=>allowed;
 f.port.verifyNative=async()=>{allowed=false;return true;};assert.equal(await run(f),null);
});
test('service replacement and abort during native verification cannot return an endpoint',async()=>{
 let f=fixture();f.port.verifyNative=async()=>{f.observation.uid=uid;return true;};assert.equal(await run(f),null);
 f=fixture();const controller=new AbortController();f.signal=controller.signal;
 f.port.verifyNative=async()=>{controller.abort();return true;};assert.equal(await run(f),null);
});
