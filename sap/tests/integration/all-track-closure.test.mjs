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

test('native mobile store fixture requires independent approval, durable published observation and scoped selection',async t=>{
 const {r,actor,tx,db}=await fixture(t),d=r.podiumDelivery,s={tenantId:'a',projectId:'demo',environment:'development'},reviewer={...actor,userId:'reviewer',role:'admin'};
 await tx(()=>d.profile(s,actor,{id:'native',name:'Native',repository:'demo/mobile',framework:'expo',androidApplicationId:'com.example.app'}));
 const p=await tx(()=>d.propose(s,actor,{kind:'mobile',name:'native',spec:{profileId:'native',repository:'demo/mobile',framework:'expo',platform:'android',channel:'stable',releaseKind:'native',androidApplicationId:'com.example.app',commit:'a'.repeat(40),signingRef:'secret:fixture'}}));
 await tx(()=>d.transition(s,reviewer,p.id,{revision:1,action:'approve'}));
 await tx(()=>d.transition(s,reviewer,p.id,{revision:2,action:'execute',confirm:p.id}));
 assert.equal((await d.nativeStoreStatus(s,p.id)).state,'processing');
 await assert.rejects(tx(()=>d.select(s,reviewer,p.id,0)),{code:'native_store_evidence_unavailable'});
 await assert.rejects(tx(()=>d.changeNativeStore(s,actor,p.id,{revision:1,state:'review'})),{code:'native_fixture_transition_denied'});
 await tx(()=>d.changeNativeStore(s,reviewer,p.id,{revision:1,state:'review'}));
 const done=await tx(()=>d.changeNativeStore(s,reviewer,p.id,{revision:2,state:'published'}));
 assert.equal(done.fixtureVerified,true);assert.equal(done.providerVerified,false);assert.equal(done.nativeBuildVerified,false);
 assert.equal((await tx(()=>d.select(s,reviewer,p.id,0))).revision,1);
 assert.equal((await (await createRepositories(db)).podiumDelivery.nativeStoreStatus(s,p.id)).fixtureVerified,true);
 await assert.rejects(d.nativeStoreStatus({...s,tenantId:'b'},p.id),{code:'native_release_not_found'});
 await db.collection('sap_podium_native_store_receipts').updateOne({...s,operationId:p.id},{$set:{fixtureBytes:'tampered'}});
 assert.equal((await d.nativeStoreStatus(s,p.id)).fixtureVerified,false);
});
test('team read deny overrides an existing environment grant without broadening scope',async t=>{
 const {r,actor,tx,db}=await fixture(t),s={tenantId:'a',projectId:'demo',environment:'development'},member={...actor,userId:'reader',email:'reader@example.invalid',role:'editor'},g=r.podiumGovernance.teams;
 await db.collection('sap_members').insertOne({tenantId:'a',userId:member.userId,email:member.email,role:'editor',active:true,password:'fixture-not-a-password-hash'});
 await tx(()=>g.save(s,actor,{id:'engineering',name:'Engineering',owner:actor.userId,members:[member.userId],expectedRevision:0},r));
 await tx(()=>g.role(s,actor,{teamId:'engineering',id:'reader',name:'Reader',rules:{allow:['read'],deny:[]},expectedRevision:0}));
 await tx(()=>g.assign(s,actor,{teamId:'engineering',roleId:'reader',userId:member.userId}));
 assert.equal((await g.access(s,member)).read,false);
 await tx(()=>g.grant(s,actor,{userId:member.userId,permission:'write',ttlHours:1},r));assert.equal((await g.access(s,member)).write,true);
 const patch={teamId:'engineering',id:'reader',name:'Reader',rules:{allow:[],deny:['read']},expectedRevision:2};
 await assert.rejects(tx(()=>g.role(s,actor,patch)),{code:'team_role_review_required'});
 const review=await g.previewRole(s,actor,patch);assert.deepEqual(review.affected,[member.userId]);
 await assert.rejects(tx(()=>g.role(s,actor,{...patch,reviewDigest:'0'.repeat(64)})),{code:'team_role_review_required'});
 await tx(()=>g.role(s,actor,{...patch,reviewDigest:review.digest}));assert.deepEqual(await g.access(s,member),{read:false,write:false,admin:false});
 assert.equal((await g.access({...s,environment:'production'},member)).read,false);
});

test('delegated team invitation is scoped and single-use',async t=>{
 const {r,actor,tx,db}=await fixture(t),s={tenantId:'a',projectId:'demo',environment:'development'},g=r.podiumGovernance.teams;
 const editor={...actor,userId:'editor-invite',email:'editor@example.invalid',role:'editor'},viewer={...actor,userId:'viewer-invite',email:'viewer@example.invalid',role:'viewer'};
 await db.collection('sap_members').insertMany([editor,viewer].map(a=>({tenantId:a.tenantId,userId:a.userId,email:a.email,role:a.role,active:true,password:'fixture-not-a-password-hash'})));
 await tx(()=>g.save(s,actor,{id:'engineering',name:'Engineering',owner:actor.userId,members:[editor.userId],expectedRevision:0},r));
 await tx(()=>g.role(s,actor,{teamId:'engineering',id:'inviter',name:'Inviter',rules:{allow:['read','invite'],deny:[]},expectedRevision:0}));
 await tx(()=>g.assign(s,actor,{teamId:'engineering',roleId:'inviter',userId:editor.userId}));
 await tx(()=>g.grant(s,actor,{userId:editor.userId,permission:'write',ttlHours:1},r));
 await assert.rejects(tx(()=>g.invite(s,editor,{teamId:'engineering',recipient:viewer.userId,ttlHours:1},r)),{code:'team_invite_recipient_unscoped'});
 await tx(()=>g.grant(s,actor,{userId:viewer.userId,permission:'read',ttlHours:1},r));
 const invite=await tx(()=>g.invite(s,editor,{teamId:'engineering',recipient:viewer.userId,ttlHours:1},r));
 assert.ok(!Object.hasOwn((await g.listInvites(s,viewer))[0],'digest'));
 await assert.rejects(tx(()=>g.decideInvite(s,editor,{id:invite.id,token:invite.token,decision:'accept'})),{code:'team_invite_unavailable'});
 const results=await Promise.allSettled([tx(()=>g.decideInvite(s,viewer,{id:invite.id,token:invite.token,decision:'accept'})),tx(()=>g.decideInvite(s,viewer,{id:invite.id,token:invite.token,decision:'accept'}))]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.ok((await g.list(s,actor)).teams[0].members.includes(viewer.userId));assert.equal((await g.access(s,viewer)).write,false);assert.equal((await g.access({...s,environment:'production'},viewer)).read,false);
});
test('concurrent notification recovery produces exactly one verified receipt',async t=>{
 const {r,actor,tx,db}=await fixture(t),p=r.notificationDelivery;
 const svc=await tx(()=>p.service(actor,{name:'Recovery',active:true,expectedRevision:0}));
 await tx(()=>p.provider(actor,{serviceId:svc.id,id:'email',channel:'email',kind:'mock',credentialRef:'secret:fixture',active:true,expectedRevision:0}));
 await tx(()=>r.pigeonTemplates.save('a',{key:'welcome',channel:'email',subject:'Welcome',body:'Hello'},0));
 const row=await tx(()=>p.enqueue('a',svc.id,{providerId:'email',templateKey:'welcome',idempotencyKey:'recovery-one',channel:'email',recipient:'example@example.invalid',variables:{}},r));
 const now=Date.now();await p.jobs.updateOne({tenantId:'a',id:row.id},{$set:{status:'running',leaseUntil:now-1,claim:'expired',attempts:1}});
 const other=(await createRepositories(db)).notificationDelivery;const results=await Promise.all([p.tick(r,now),other.tick(r,now)]);
 assert.equal(results.reduce((a,b)=>a+b,0),1);assert.equal(await p.receipts.countDocuments({tenantId:'a',jobId:row.id}),1);assert.equal((await p.verifyReceipt(actor,row.id)).verified,true);assert.equal(await p.tick(r,now+60000),0);
});

test('role archive refuses active assignments and prevents reuse of archived permission rules',async t=>{
 const {r,actor,tx,db}=await fixture(t),s={tenantId:'a',projectId:'demo',environment:'development'},g=r.podiumGovernance.teams,member={...actor,userId:'archive-member',email:'archive@example.invalid',role:'editor'};
 await db.collection('sap_members').insertOne({tenantId:'a',userId:member.userId,email:member.email,role:'editor',active:true,password:'fixture-not-a-password-hash'});
 await tx(()=>g.save(s,actor,{id:'archive-team',name:'Archive team',owner:actor.userId,members:[member.userId],expectedRevision:0},r));
 await tx(()=>g.role(s,actor,{teamId:'archive-team',id:'invite',name:'Invite',rules:{allow:['invite'],deny:[]},expectedRevision:0}));
 await tx(()=>g.assign(s,actor,{teamId:'archive-team',roleId:'invite',userId:member.userId}));
 const archive={teamId:'archive-team',id:'invite',expectedRevision:2};
 await assert.rejects(tx(()=>g.archiveRole(s,actor,archive)),{code:'team_role_active_assignments'});
 await tx(()=>g.assign(s,actor,{teamId:'archive-team',roleId:null,userId:member.userId}));
 assert.equal((await tx(()=>g.archiveRole(s,actor,archive))).status,'archived');
 await assert.rejects(tx(()=>g.assign(s,actor,{teamId:'archive-team',roleId:'invite',userId:member.userId})),{code:'team_assignment_unavailable'});
 await assert.rejects(tx(()=>g.role(s,actor,{teamId:'archive-team',id:'invite',name:'Invite',rules:{allow:['invite'],deny:[]},expectedRevision:3})),{code:'team_role_revision_conflict'});
});
test('aborted transaction rolls back shared audit and scoped notification job together',async t=>{
 const {r,actor,tx}=await fixture(t),p=r.notificationDelivery;
 const svc=await tx(()=>p.service(actor,{name:'Atomic',active:true,expectedRevision:0}));
 await tx(()=>p.provider(actor,{serviceId:svc.id,id:'email',channel:'email',kind:'mock',credentialRef:'secret:fixture',active:true,expectedRevision:0}));
 await tx(()=>r.pigeonTemplates.save('a',{key:'welcome',channel:'email',subject:'Welcome',body:'Hello'},0));
 const request={providerId:'email',templateKey:'welcome',idempotencyKey:'atomic-one',channel:'email',recipient:'example@example.invalid',variables:{}};
 await assert.rejects(tx(async()=>{await p.enqueue('a',svc.id,request,r);await r.identity.record(actor,'sap.test.abort','atomic-one');throw Error('injected rollback');}),/injected rollback/);
 assert.equal(await p.jobs.countDocuments({tenantId:'a'}),0);
 assert.equal((await r.identity.audit('a')).filter(x=>x.action==='sap.test.abort').length,0);
 const row=await tx(()=>p.enqueue('a',svc.id,request,r));assert.equal(await p.tick(r),1);assert.equal((await p.verifyReceipt(actor,row.id)).verified,true);
});
