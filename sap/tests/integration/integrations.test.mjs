import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {MongoClient} from 'mongodb';import {createRepositories} from '../../server/db/mongo.ts';
test('native form conversions are tenant-scoped and idempotent; response pagination is complete',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),a={tenantId:'a',userId:'owner',role:'owner',email:'',sessionId:'s'};
 const form=await r.transaction(()=>r.siza.create(a,'forma',{name:'form',data:{questions:['Name','Email',{label:'Do you consent to marketing contact?',kind:'radio',required:true,options:['yes','no'],purpose:'marketing-consent'}]}}));
 await r.transaction(()=>r.siza.transition(a,'forma',form.id,1,'published'));
 const response=await r.transaction(()=>r.siza.submit(a,form.id,['Example','example@example.invalid','yes']));
 await r.transaction(()=>r.siza.submit(a,form.id,['Other','other@example.invalid','no']));
 const first=await r.siza.responsePage('a',form.id,'',1);assert.ok(first.nextCursor);const second=await r.siza.responsePage('a',form.id,first.nextCursor,1);assert.equal(second.nextCursor,null);assert.notEqual(first.items[0].id,second.items[0].id);
 const input={formId:form.id,responseId:response.id,nameIndex:0,emailIndex:1,consentIndex:2};
 const convert=()=>r.transaction(()=>r.integrations.run(a,r,'form-lead',input));
 const lead=await convert();assert.equal(lead.replayed,false);assert.equal((await convert()).leadId,lead.leadId);assert.equal((await r.business.list(a,'leads')).length,1);
 await assert.rejects(r.transaction(()=>r.integrations.run({...a,tenantId:'b'},r,'form-lead',input)),{code:'submission_not_found'});
 const other=[first.items[0],second.items[0]].find(x=>x.id!==response.id);
 await assert.rejects(r.transaction(()=>r.integrations.run(a,r,'form-lead',{...input,responseId:other.id})),{code:'marketing_consent_required'});
 const doc=await r.transaction(()=>r.siza.create(a,'cms',{name:'doc',data:{body:'Knowledge text'}}));await r.transaction(()=>r.siza.transition(a,'cms',doc.id,1,'published'));
 const article=await r.transaction(()=>r.integrations.run(a,r,'cms-knowledge',{documentId:doc.id,revision:2}));assert.ok(article.articleId);
});
