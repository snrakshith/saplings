import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {createRepositories} from '../../server/db/mongo.ts';
import {OidcService} from '../../server/identity/oidc.ts';
import {generateTemplate} from '../../server/modules/podium/templates/generate.ts';
async function fixture(t){
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db);await r.identity.bootstrap('a','owner@example.invalid','example-only-password');const actor=(await r.identity.login('a','owner@example.invalid','example-only-password')).principal;return {r,db,actor,tx:f=>r.transaction(f)};
}
test('expired certificate starts fresh cycle while prior certificate remains verifiable as expired',async t=>{
 const {r,db,actor,tx}=await fixture(t);const c=await tx(()=>r.siza.create(actor,'lms',{name:'Course',data:{lessons:['one'],sections:[{title:'Chapter',start:0}]}}));await tx(()=>r.siza.transition(actor,'lms',c.id,c.revision,'published'));await tx(()=>r.learning.enroll(actor,c.id));
 await db.collection('sap_siza_learning').updateOne({tenantId:'a',courseId:c.id,userId:actor.userId},{$set:{completed:[0]}});
 const cert=await tx(()=>r.learning.certificate(actor,c.id));await assert.rejects(tx(()=>r.learning.restartCertification(actor,c.id,cert.id)),{code:'recertification_not_available'});
 await db.collection('sap_siza_certificates').updateOne({tenantId:'a',id:cert.id},{$set:{expiresAt:'2000-01-01T00:00:00.000Z'}});
 assert.equal((await tx(()=>r.learning.restartCertification(actor,c.id,cert.id))).cycle,1);
 assert.equal((await r.learning.certificateStatus(actor,c.id,cert.id)).valid,false);
 await assert.rejects(tx(()=>r.learning.certificate(actor,c.id)),{code:'lessons_incomplete'});
 await db.collection('sap_siza_learning').updateOne({tenantId:'a',courseId:c.id,userId:actor.userId},{$set:{completed:[0]}});
 assert.notEqual((await tx(()=>r.learning.certificate(actor,c.id))).id,cert.id);
});
test('delegated upload is owned by destination and fails atomically on revocation',async t=>{
 const {r,tx}=await fixture(t),a={tenantId:'a',userId:'alice',role:'editor',email:'',sessionId:'s'},b={...a,userId:'bob'};
 const folder=await tx(()=>r.vaulta.create(a,'shared',null));await tx(()=>r.vaulta.share(a,folder.id,b.userId,true,null,'write'));
 const file=await tx(()=>r.vaulta.create(b,'one',folder.id,'YQ=='));assert.equal(file.ownerId,a.userId);
 const upload=await tx(()=>r.vaulta.beginUpload(b,'two',folder.id,1));await tx(()=>r.vaulta.chunk(b,upload.id,0,'Yg=='));await tx(()=>r.vaulta.share(a,folder.id,b.userId,false));
 await assert.rejects(tx(()=>r.vaulta.finishUpload(b,upload.id)),{code:'folder_not_found'});assert.equal((await r.vaulta.uploadStatus(b,upload.id)).offset,1);
});
test('concurrent OIDC callback consumes state exactly once',async t=>{
 const {r,db,actor,tx}=await fixture(t),issuer='https://issuer.example.invalid';
 await tx(()=>r.identity.linkOidc(actor,actor.userId,issuer,'subject'));
 let calls=0;const service=new OidcService(db,{issuer,async authorize(state){return issuer+'/?state='+state;},async exchange(){calls++;return 'subject';}},r.identity,r.transaction);await service.initialize();
 const proof='a'.repeat(64),state=new URL((await service.start('a',proof)).url).searchParams.get('state');
 const results=await Promise.allSettled([service.finish('code',state,proof),service.finish('code',state,proof)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(calls,1);assert.equal(results.find(x=>x.status==='rejected').reason.code,'oidc_invalid_state');
});
test('notification receipt is provider-bound, tenant-scoped and detects tampered digest',async t=>{
 const {r,actor,tx,db}=await fixture(t),p=r.notificationDelivery;
 const svc=await tx(()=>p.service(actor,{name:'Notifications',active:true,expectedRevision:0}));
 await tx(()=>p.provider(actor,{serviceId:svc.id,id:'email',channel:'email',kind:'mock',credentialRef:'secret:fixture',active:true,expectedRevision:0}));
 await tx(()=>r.pigeonTemplates.save('a',{key:'welcome',channel:'email',subject:'Welcome',body:'Hello'},0));
 const row=await tx(()=>p.enqueue('a',svc.id,{providerId:'email',templateKey:'welcome',idempotencyKey:'receipt-one',channel:'email',recipient:'example@example.invalid',variables:{}},r));
 assert.equal(await p.tick(r),1);assert.equal((await p.verifyReceipt(actor,row.id)).verified,true);assert.equal((await p.verifyReceipt(actor,row.id)).providerVerified,false);
 await assert.rejects(p.verifyReceipt({...actor,tenantId:'b'},row.id),{code:'notification_receipt_not_found'});
 await db.collection('sap_pigeon_receipts').updateOne({tenantId:'a',jobId:row.id},{$set:{bindingSha256:'a'.repeat(64)}});assert.equal((await p.verifyReceipt(actor,row.id)).verified,false);
});
test('fixture TLS requires verified domain and development/test scope, with revision-fenced revocation',async t=>{
 const {r,actor,tx}=await fixture(t),s={tenantId:'a',projectId:'demo',environment:'development'},d=r.podiumDelivery;
 const domain=await tx(()=>d.domain(s,'example.invalid'));await assert.rejects(tx(()=>d.fixtureTls(s,actor,{domain:domain.domain,revision:0,action:'issue'})),{code:'verified_domain_required'});
 const proof=await d.domainObservation(s,domain.domain,async()=>[[domain.challenge.value]]);await tx(()=>d.confirmDomain(s,proof));
 const issued=await tx(()=>d.fixtureTls(s,actor,{domain:domain.domain,revision:0,action:'issue'}));assert.equal(issued.tlsProvisioned,false);assert.equal(issued.state,'issued');
 await assert.rejects(tx(()=>d.fixtureTls(s,actor,{domain:domain.domain,revision:0,action:'revoke'})),{code:'fixture_tls_revision_conflict'});
 assert.equal((await tx(()=>d.fixtureTls(s,actor,{domain:domain.domain,revision:1,action:'revoke'}))).state,'revoked');
 await assert.rejects(tx(()=>d.fixtureTls({...s,environment:'production'},actor,{domain:domain.domain,revision:0,action:'issue'})),{code:'invalid_fixture_tls'});
});
test('provisioning cancellation rejects stale revisions and prevents worker execution',async t=>{
 const {r,actor,tx}=await fixture(t),category='mobile-saas',name='cancel-app',archiveSha256=generateTemplate(category,{name,foundation:'local'}).sha256;
 const draft=await tx(()=>r.podiumTemplateRegistry.register(actor,{category,name,archiveSha256,version:'1.0.0'}));
 await tx(()=>r.podiumTemplateRegistry.transition(actor,category,'1.0.0',{action:'approve',expectedRevision:1,reviewSha256:draft.reviewSha256}));
 const jobs=r.podiumProvisioning.jobs;const job=await jobs.enqueue(actor,{id:'cancel-job',category,name,archiveSha256,templateVersion:'1.0.0'},r);
 await assert.rejects(jobs.change(actor,job.id,job.revision+1,'cancel',r),{code:'provisioning_job_conflict'});
 assert.equal((await jobs.change(actor,job.id,job.revision,'cancel',r)).state,'cancelled');assert.equal(await jobs.tick(r),0);assert.equal((await jobs.run(actor,job.id,r)).state,'cancelled');
});
