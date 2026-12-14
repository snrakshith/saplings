import test from 'node:test';
import assert from 'node:assert/strict';
import {createStoreReconciler} from '../server/modules/podium/delivery/mobile-store-reconciliation.ts';

const scope={projectId:'alpha',tenantId:'one',environment:'test'};
const commit='a'.repeat(40);
function fixture(platform='android'){
 const operation={id:'release-1',status:'unknown',requestedBy:'developer',approvedBy:'operator',
  plan:{kind:'mobile',spec:{platform,releaseKind:'native',commit,androidApplicationId:'com.example.app',iosBundleId:'com.example.app'}}};
 const receipt={scope:{...scope},operationId:operation.id,platform,applicationId:'com.example.app',commit,
  artifactSha256:'b'.repeat(64),version:'42',releaseId:'store-release-42'};
 const observation={platform,applicationId:receipt.applicationId,version:receipt.version,releaseId:receipt.releaseId,state:'published'};
 const input={scope,operation,signal:new AbortController().signal};
 const port={async authorize(){return true;},async readReceipt(){return receipt;},async observe(){return observation;}};
 return {receipt,observation,input,port};
}
test('independent matching publication verifies on both platforms',async()=>{
 for(const platform of ['android','ios']){
  const {input,port}=fixture(platform);
  assert.equal(await createStoreReconciler(port)(input),'verified');
 }
});
test('wrong tenant, project, environment, operation or commit does not query provider',async()=>{
 for(const patch of [{scope:{...scope,tenantId:'other'}},{scope:{...scope,projectId:'other'}},{scope:{...scope,environment:'prod'}},{operationId:'other'},{commit:'c'.repeat(40)}]){
  const {input,port,receipt}=fixture();
  Object.assign(receipt,patch);
  let calls=0;port.observe=async()=>{calls++;return null;};
  assert.equal(await createStoreReconciler(port)(input),'unknown');
  assert.equal(calls,0);
 }
});
test('processing, rejected and mismatched releases never verify',async()=>{
 for(const patch of [{state:'processing'},{state:'review'},{state:'rejected'},{state:'unknown'},{version:'43'},{releaseId:'different'},{applicationId:'other.app'},{platform:'ios'}]){
  const {input,port,observation}=fixture();
  Object.assign(observation,patch);
  assert.equal(await createStoreReconciler(port)(input),'unknown');
 }
});
test('missing receipt, bad digest and unauthorized requests fail closed',async()=>{
 const {input,port,receipt}=fixture();
 receipt.artifactSha256='invalid';
 assert.equal(await createStoreReconciler(port)(input),'unknown');
 port.readReceipt=async()=>null;
 assert.equal(await createStoreReconciler(port)(input),'unknown');
 port.authorize=async()=>false;
 port.readReceipt=async()=>{assert.fail('unauthorized receipt lookup');};
 assert.equal(await createStoreReconciler(port)(input),'unknown');
});
test('abort, authorization revocation and unavailable provider remain unknown',async()=>{
 const {input,port,observation}=fixture();
 const controller=new AbortController();
 port.observe=async()=>{controller.abort();return observation;};
 assert.equal(await createStoreReconciler(port)({...input,signal:controller.signal}),'unknown');
 port.observe=async()=>{throw Error('provider unavailable');};
 assert.equal(await createStoreReconciler(port)(input),'unknown');
 let authorized=true;
 port.authorize=async()=>authorized;
 port.observe=async()=>{authorized=false;return observation;};
 assert.equal(await createStoreReconciler(port)(input),'unknown');
});
test('native release requires independent approval',async()=>{
 const {input,port}=fixture();
 input.operation.approvedBy=input.operation.requestedBy;
 assert.equal(await createStoreReconciler(port)(input),'unknown');
});
