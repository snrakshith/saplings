import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {provisionerBindings,provisionerScopeKey,provisionerOperationIdentity,verifyProvisionerNamespace} from '../dist/server/altair/provisioner-identity.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'},namespaceUid='00000000-0000-0000-0000-000000000001';
const binding={scope,context:'fixture',namespaceUid};
test('identity registry is immutable, scope-bound and rejects duplicate physical namespaces',()=>{
 const input=structuredClone(binding),registry=provisionerBindings([input]);input.context='changed';
 const result=registry.get(scope);assert.equal(result.context,'fixture');result.context='changed';assert.equal(registry.get(scope).context,'fixture');
 assert.equal(registry.get(other),undefined);
 assert.throws(()=>provisionerBindings([binding,{...binding,scope:other}]));
 assert.throws(()=>provisionerBindings([binding,binding]));
 assert.throws(()=>provisionerBindings([{...binding,namespaceUid:'-'.repeat(36)}]));
 assert.notEqual(provisionerOperationIdentity(scope,'operation'),provisionerOperationIdentity(other,'operation'));
 assert.equal(provisionerOperationIdentity(scope,'operation'),createHash('sha256').update(JSON.stringify([JSON.stringify([scope.projectId,scope.tenantId,scope.environment]),'operation'])).digest('hex').slice(0,32));
});
test('live namespace identity uses only the reviewed binding and denies wrong namespace or UID',async()=>{
 const namespace='pd-'+createHash('sha256').update(provisionerScopeKey(scope)).digest('hex').slice(0,32);
 let calls=0;
 const runner=async args=>{calls++;assert.deepEqual(args,['--context','fixture','--namespace',namespace,'get','namespace',namespace,'-o','jsonpath={.metadata.uid}']);return {stdout:namespaceUid};};
 assert.equal(await verifyProvisionerNamespace(runner,binding,namespace),true);
 assert.equal(await verifyProvisionerNamespace(runner,binding,'wrong'),false);
 assert.equal(calls,1);
 assert.equal(await verifyProvisionerNamespace(async()=>({stdout:'other'}),binding,namespace),false);
});
