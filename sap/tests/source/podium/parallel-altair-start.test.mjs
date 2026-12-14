import test from 'node:test';
import assert from 'node:assert/strict';
import {createValkeyProvisioner} from '../dist/server/altair/valkey-provisioner.js';
import {issueDatabaseCredential,bindDatabaseApplication} from '../dist/server/altair/application-binding.js';
import {assessRestoreDrill,classifyDatabaseDrift,releaseOwnedFinalizer} from '../dist/server/altair/lifecycle-evidence.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},signal=new AbortController().signal;
const resource={id:'db1',status:'succeeded',plan:{kind:'database',name:'cache',spec:{engine:'valkey',plan:'dev',storageGiB:10}}};
test('Valkey driver selects pinned operator and observes native readiness',async()=>{
 let state='absent',writes=0;
 const port={operator:'valkey:fixture@1.0.0',async inspect(){return state;},async create(t){assert.equal(t.name,'cache');writes++;state='owned-ready';},async nativePing(){return true;}};
 const config={bindings:[{scope,context:'fixture',namespaceUid:'00000000-0000-0000-0000-000000000001'}],operators:[port],selectedOperator:port.operator,async authorize(){return true;},async verifyNamespace(){return true;},async dispatch(i,write){await write();return 'submitted';}};
 const driver=createValkeyProvisioner(config),input={scope,operation:{...resource,status:'running'},signal,fence:'test'};
 assert.equal(await driver.execute(input),'submitted');assert.equal(await driver.observe(input),'verified');assert.equal(writes,1);
 assert.throws(()=>createValkeyProvisioner({...config,selectedOperator:'latest'}));
});
test('credential issue returns references only; binding uses scoped CAS',async()=>{
 const port={async authorize(){return true;},async issue(){return {resourceId:'db1',reference:'secret:db/app',version:1,expiresAt:Date.now()+60000,raw:'private'};}};
 const receipt=await issueDatabaseCredential(port,scope,resource,'app','request-key-00001',signal);
 assert.equal(receipt.raw,undefined);
 const binding=await bindDatabaseApplication({async authorize(){return true;},async verify(){return true;},async compareAndSet(s,b,r){assert.equal(r,0);return true;}},scope,resource,'app',receipt,0,signal);
 assert.equal(binding.credentialReference,'secret:db/app');
});
test('restore drill checks RTO/RPO, isolation and cleanup',()=>{
 const backup={id:'b1',status:'succeeded',plan:{kind:'backup',spec:{resourceId:'db1'}}},restore={id:'r1',status:'succeeded',plan:{kind:'restore',spec:{resourceId:'db1',backupId:'b1'}}};
 const e={backupId:'b1',restoreId:'r1',checksumVerified:true,nativeConnectivity:true,isolatedTarget:true,cleanupVerified:true,elapsedMs:100,dataLossSeconds:2};
 assert.equal(assessRestoreDrill(backup,restore,e,{rtoMs:200,rpoSeconds:3}).passed,true);
 assert.deepEqual(assessRestoreDrill(backup,restore,{...e,cleanupVerified:false},{rtoMs:10,rpoSeconds:1}).failed,['cleanup','rto','rpo']);
});
test('drift requires fresh owned evidence and finalizer checks retention/dependencies',async()=>{
 const e={resourceId:'db1',identityVerified:true,desiredDigest:'a'.repeat(64),observedDigest:'b'.repeat(64),observedAt:100};
 assert.equal(classifyDatabaseDrift(resource,e,100),'drifted');assert.equal(classifyDatabaseDrift(resource,e,61001),'unknown');
 const op={id:'d1',status:'succeeded',plan:{kind:'delete',spec:{resourceId:'db1'}}};
 let dependentBindings=1;
 const port={async authorize(){return true;},async observe(){return {resourceId:'db1',deleteOperationId:'d1',uid:'00000000-0000-0000-0000-000000000001',resourceVersion:'1',retentionUntil:1,backupsVerified:true,dependentBindings,providerDeletionVerified:true,ownedFinalizer:true};},async remove(s,u,r,f){assert.equal(f,'saplings.io/database-retention');return true;}};
 assert.equal(await releaseOwnedFinalizer(port,scope,op,signal,()=>2),false);dependentBindings=0;assert.equal(await releaseOwnedFinalizer(port,scope,op,signal,()=>2),true);
});
