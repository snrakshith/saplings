import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {MongoClient} from 'mongodb';import {createRepositories} from '../../server/db/mongo.ts';
test('LMS cohorts, attendance, bank assessment and native task assignments',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db);await r.identity.bootstrap('a','owner@example.invalid','example-only-password');const actor=(await r.identity.login('a','owner@example.invalid','example-only-password')).principal;
 const course=await r.transaction(()=>r.siza.create(actor,'lms',{name:'course',data:{lessons:['one','two'],sections:[{title:'chapter',start:0}]}}));
 const cohort=await r.transaction(()=>r.learningAdmin.createCohort(actor,r,course.id,'cohort'));
 await r.transaction(()=>r.learningAdmin.setMember(actor,r,cohort.id,actor.userId,true));
 await r.transaction(()=>r.learningAdmin.mark(actor,cohort.id,'session-1',actor.userId,true));
 assert.equal((await r.learningAdmin.report(actor,cohort.id)).attendance[0].present,true);
 await assert.rejects(r.learningAdmin.report({...actor,tenantId:'b'},cohort.id),{code:'cohort_not_found'});
 const q=await r.transaction(()=>r.learningAdmin.addQuestion(actor,'question',{prompt:'Choose A',choices:['A','B'],correct:0}));
 await r.transaction(()=>r.learningAdmin.configure(actor,r,course.id,[q.id],80));
 await r.transaction(()=>r.siza.transition(actor,'lms',course.id,1,'published'));
 assert.equal((await r.learning.assessment(actor,course.id)).questions[0].correct,undefined);
 const assignment=await r.transaction(()=>r.learningAdmin.assign(actor,r,cohort.id,'work','Complete chapter','2030-01-01T00:00:00Z'));
 assert.equal(assignment.tasks.length,1);assert.equal((await r.siza.get('a','task-master',assignment.tasks[0].taskId)).data.assigneeId,actor.userId);
});
