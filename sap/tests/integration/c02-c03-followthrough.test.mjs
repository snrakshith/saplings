import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {createRepositories} from '../../server/db/mongo.ts';
import {generateTemplate} from '../../server/modules/podium/templates/generate.ts';
async function fixture(t){
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();
 const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db);await r.identity.bootstrap('a','owner@example.invalid','example-only-password');const actor=(await r.identity.login('a','owner@example.invalid','example-only-password')).principal;
 return {r,db,actor,tx:fn=>r.transaction(fn)};
}
test('cohort lifecycle keeps attendance and rejects stale, archived and foreign mutations',async t=>{
 const {r,actor,tx}=await fixture(t);
 const course=await tx(()=>r.siza.create(actor,'lms',{name:'Course',data:{lessons:['one','two'],sections:[{title:'chapter',start:0}]}}));
 const c=await tx(()=>r.learningAdmin.createCohort(actor,r,course.id,'Cohort'));
 await tx(()=>r.learningAdmin.setMember(actor,r,c.id,actor.userId,true));
 await tx(()=>r.learningAdmin.mark(actor,c.id,'session-1',actor.userId,true));
 const before=await r.learningAdmin.report(actor,c.id),archived=await tx(()=>r.learningAdmin.changeCohort(actor,c.id,before.revision,'archived'));
 await assert.rejects(tx(()=>r.learningAdmin.mark(actor,c.id,'session-2',actor.userId,true)),{code:'cohort_archived'});
 await assert.rejects(tx(()=>r.learningAdmin.changeCohort(actor,c.id,before.revision,'active')),{code:'cohort_revision_conflict'});
 await assert.rejects(tx(()=>r.learningAdmin.changeCohort({...actor,tenantId:'b'},c.id,archived.revision,'active')),{code:'cohort_not_found'});
 await tx(()=>r.learningAdmin.changeCohort(actor,c.id,archived.revision,'active','Reopened'));
 assert.equal((await r.learningAdmin.report(actor,c.id)).attendance.length,1);
});
test('Vaulta inherited write grants permit rename but not trash; revocation removes access',async t=>{
 const {r,tx}=await fixture(t),a={tenantId:'a',userId:'alice',role:'editor',email:'',sessionId:'s'},b={...a,userId:'bob'};
 const folder=await tx(()=>r.vaulta.create(a,'folder',null)),file=await tx(()=>r.vaulta.create(a,'file',folder.id,'YQ=='));
 await tx(()=>r.vaulta.share(a,folder.id,b.userId,true,null,'read'));
 await assert.rejects(tx(()=>r.vaulta.mutate(b,file.id,file.revision,'rename','denied')),{code:'item_not_found'});
 await tx(()=>r.vaulta.share(a,folder.id,b.userId,true,null,'write'));
 const renamed=await tx(()=>r.vaulta.mutate(b,file.id,file.revision,'rename','allowed'));assert.equal(renamed.name,'allowed');
 await assert.rejects(tx(()=>r.vaulta.mutate(b,file.id,renamed.revision,'trash')),{code:'item_not_found'});
 await tx(()=>r.vaulta.share(a,folder.id,b.userId,false));
 await assert.rejects(tx(()=>r.vaulta.mutate(b,file.id,renamed.revision,'rename','denied')),{code:'item_not_found'});
});
test('campaign report excludes nonconsenting and foreign contacts, and does not claim causation',async t=>{
 const {r,actor,db,tx}=await fixture(t);
 const insert=(resource,id,state,data,tenantId='a')=>({resource,id,state,data,tenantId,name:id,ownerId:actor.userId,revision:1,updatedAt:new Date().toISOString()});
 await db.collection('sap_business_records').insertMany([
 insert('campaigns','campaign','running',{}),
 insert('contacts','allowed','active',{consented:true}),insert('contacts','denied','active',{consented:false}),
 insert('marketing_events','one','completed',{campaignId:'campaign',contactId:'allowed',eventType:'click'}),
 insert('marketing_events','two','completed',{campaignId:'campaign',contactId:'denied',eventType:'click'}),
 insert('marketing_events','foreign','completed',{campaignId:'campaign',contactId:'allowed',eventType:'click'},'b'),
 insert('leads','lead','qualified',{contactId:'allowed'}),insert('opportunities','won','won',{leadId:'lead',currency:'USD',amountMinor:1200})
 ]);
 const report=await tx(()=>r.integrations.campaignAttribution(actor,r,'campaign'));
 assert.equal(report.eligibleContacts,1);assert.equal(report.eligibleEvents,1);assert.equal(report.causalAttribution,false);assert.deepEqual(report.associatedRevenue,[{currency:'USD',amountMinor:1200}]);
 await assert.rejects(tx(()=>r.integrations.campaignAttribution({...actor,role:'viewer'},r,'campaign')),{code:'forbidden'});
});
test('scoped website diagnostics verify stored bytes and do not claim provider execution',async t=>{
 const {r,actor,tx}=await fixture(t),scope={tenantId:'a',projectId:'demo',environment:'development'},reviewer={...actor,userId:'reviewer',role:'admin'};
 const bytes=Buffer.from('<h1>Fixture</h1>'),sha256=createHash('sha256').update(bytes).digest('hex');
 const row=await tx(()=>r.podiumDelivery.propose(scope,actor,{kind:'website',name:'web',spec:{repository:'demo/web',commit:'a'.repeat(40),framework:'static'},files:[{path:'index.html',bytes:bytes.length,sha256}]}));
 await tx(()=>r.podiumDelivery.stageWebsite(scope,actor,row.id,{revision:1,files:[{path:'index.html',base64:bytes.toString('base64')}]}));
 await tx(()=>r.podiumDelivery.transition(scope,reviewer,row.id,{revision:1,action:'approve'}));await tx(()=>r.podiumDelivery.transition(scope,reviewer,row.id,{revision:2,action:'execute',confirm:row.id}));
 const d=await r.podiumDelivery.diagnostics(scope,row.id);assert.equal(d.artifactVerified,true);assert.equal(d.providerVerified,false);assert.equal(d.status,'succeeded');
 await assert.rejects(r.podiumDelivery.diagnostics({...scope,tenantId:'foreign'},row.id),{code:'delivery_not_found'});
});
test('reviewed provisioning archive is recoverable and tenant scoped',async t=>{
 const {r,actor,tx}=await fixture(t),category='mobile-saas',name='closure-app',archiveSha256=generateTemplate(category,{name,foundation:'local'}).sha256;
 const draft=await tx(()=>r.podiumTemplateRegistry.register(actor,{category,name,archiveSha256,version:'1.0.0'}));
 await tx(()=>r.podiumTemplateRegistry.transition(actor,category,'1.0.0',{action:'approve',expectedRevision:1,reviewSha256:draft.reviewSha256}));
 await r.podiumProvisioning.jobs.enqueue(actor,{id:'closure-job',category,name,archiveSha256,templateVersion:'1.0.0'},r);assert.equal(await r.podiumProvisioning.jobs.tick(r),1);
 assert.equal((await r.podiumProvisioning.recoverArchive(actor.tenantId,'closure-job')).sha256,archiveSha256);
 await assert.rejects(r.podiumProvisioning.recoverArchive('foreign','closure-job'),{code:'mock_repository_unavailable'});
});
