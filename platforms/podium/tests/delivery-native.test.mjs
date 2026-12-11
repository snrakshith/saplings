import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,symlink,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { discoverMobileArtifacts,selectStoreArtifact } from '../dist/server/flow/mobile-artifacts.js';
import { createNativeMobileDriver } from '../dist/server/flow/mobile-driver.js';
import { createEksRuntimeDriver } from '../dist/server/flow/container-driver.js';
import { runtimePlan } from '../dist/server/delivery/runtime-plans.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const signal=new AbortController().signal;
const op=plan=>({id:'fixture-operation',plan:runtimePlan(plan,scope),status:'running',revision:3,requestedBy:'editor',approvedBy:'operator',createdAt:1,updatedAt:1,outcome:null});
test('mobile discovery hashes artifacts and rejects symlinks',async()=>{
 const root=await mkdtemp(join(tmpdir(),'podium-mobile-'));
 try{await writeFile(join(root,'app.aab'),'fixture');await writeFile(join(root,'app.apk'),'debug');
 const found=await discoverMobileArtifacts(root,'android');assert.equal(found.length,2);assert.equal(selectStoreArtifact(found,'android').sha256.length,64);
 await symlink(join(root,'app.aab'),join(root,'linked.aab'));await assert.rejects(discoverMobileArtifacts(root,'android'));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('mobile pipeline denies OTA, wrong checkout and unverified signature',async()=>{
 let published=0;
 const operation=op({kind:'mobile',name:'app',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'ios',framework:'expo',channel:'staging',signingRef:'secret:ios/key'}});
 const receipt={commit:'a'.repeat(40),runner:'macos',receiptId:'fixture-receipt-12345',artifacts:[{format:'ipa',path:'app.ipa',bytes:1,sha256:'b'.repeat(64)}]};
 const host={async authorize(){return true;},async build(){return receipt;},async verifySigning(){return true;},async publish(){published++;return 'submitted';},async observe(){return 'verified';}};
 const input={scope,operation,signal,fence:'fixture-fence'};
 assert.equal(await createNativeMobileDriver({...host,async verifySigning(){return false;}}).execute(input),'rejected-before-write');
 assert.equal(await createNativeMobileDriver({...host,async build(){return {...receipt,commit:'c'.repeat(40)};}}).execute(input),'rejected-before-write');
 assert.equal(published,0);
 const driver=createNativeMobileDriver(host);assert.equal(await driver.execute(input),'submitted');assert.equal(await driver.observe(input),'verified');
 assert.equal(await driver.authorize(scope,{...operation,plan:{...operation.plan,spec:{...operation.plan.spec,releaseKind:'ota'}}}),false);
});
test('EKS driver requires stable host binding and dispatch gate',async()=>{
 let binding='fixture-binding',applies=0;
 const operation=op({kind:'container',name:'api',spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),port:8080,target:'eks',runtime:'node'}});
 const provider={async bindingIdentity(){return binding;},async validate(){},async apply(){applies++;},async matches(){return true;}};
 const host={provider,async authorize(){return true;},async acceptResourceProfile(){return true;},async dispatch(_input,apply){await apply();return 'submitted';}};
 const driver=createEksRuntimeDriver(host),input={scope,operation,signal,fence:'fixture-fence'};
 assert.equal(await driver.execute(input),'submitted');assert.equal(applies,1);
 binding='other-binding';assert.equal(await driver.observe(input),'unknown');
 const denied=createEksRuntimeDriver({...host,async authorize(){return false;}});assert.equal(await denied.execute(input),'rejected-before-write');assert.equal(applies,1);
});

test('artifact evidence rejects wrong scope, digest, expired statements and tampering',async()=>{
 const {generateKeyPairSync,sign}=await import('node:crypto');
 const {artifactEvidenceBytes,verifyArtifactEvidence}=await import('../dist/server/delivery/artifact-evidence.js');
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const pem=publicKey.export({type:'spki',format:'pem'});
 const now=Date.now(),e={scope,operationId:'fixture-op',sourceCommit:'a'.repeat(40),artifactDigest:'b'.repeat(64),builderId:'runner-1',issuedAt:now};
 const signature=sign(null,artifactEvidenceBytes(e),privateKey).toString('base64url');
 assert.equal(verifyArtifactEvidence(e,signature,e,pem,now),true);
 assert.equal(verifyArtifactEvidence(e,signature,{...e,scope:{...scope,tenantId:'other'}},pem,now),false);
 assert.equal(verifyArtifactEvidence({...e,artifactDigest:'c'.repeat(64)},signature,e,pem,now),false);
 assert.equal(verifyArtifactEvidence(e,signature,e,pem,now+86400001),false);
});

test('EKS requested resources are actually rendered and observed by the provider',async()=>{
 const {containerPreview}=await import('../dist/server/delivery/runtime-plans.js');
 const plan=runtimePlan({kind:'container',name:'api',spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),port:8080,target:'eks',runtime:'node',cpu:1024,memoryMiB:2048}},scope);
 const rendered=JSON.parse(containerPreview(scope,plan).files[0].content);
 assert.deepEqual(rendered.items[0].spec.template.spec.containers[0].resources,{requests:{cpu:'1000m',memory:'2048Mi'},limits:{cpu:'1000m',memory:'2048Mi'}});
 assert.throws(()=>runtimePlan({kind:'container',name:'api',spec:{...plan.spec,cpu:333}},scope));
 let seen;
 const provider={async bindingIdentity(){return 'bound';},async validate(_target,workload){seen=workload.resources;},async apply(){},async matches(){return true;}};
 const driver=createEksRuntimeDriver({provider,async authorize(){return true;},async acceptResourceProfile(profile){return profile.requests.cpu==='1000m'&&profile.requests.memory==='2048Mi';},async dispatch(_input,apply){await apply();return 'submitted';}});
 const operation=op({kind:'container',name:'api',spec:{...plan.spec}});
 const input={scope,operation,signal,fence:'fixture-fence'};
 assert.equal(await driver.execute(input),'submitted');assert.deepEqual(seen,{cpuMillis:1000,memoryMiB:2048});
 assert.equal(await driver.observe(input),'verified');
});
