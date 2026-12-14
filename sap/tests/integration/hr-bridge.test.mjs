import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {MongoClient} from 'mongodb';import {createRepositories} from '../../server/db/mongo.ts';
test('HR employee link and training completion require matching identity and certificate',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db);await r.identity.bootstrap('a','owner@example.invalid','example-only-password');const a=(await r.identity.login('a','owner@example.invalid','example-only-password')).principal;
 const e=await r.transaction(()=>r.business.create(a,'employees',{name:'Employee',data:{email:a.email,department:'IT',jobTitle:'Engineer'}}));await r.transaction(()=>r.business.change(a,'employees',e.id,e.revision,undefined,'active'));
 await r.transaction(()=>r.integrations.run(a,r,'hr-member-link',{employeeId:e.id,userId:a.userId}));
 const course=await r.transaction(()=>r.siza.create(a,'lms',{name:'course',data:{lessons:['one'],enrollmentApproval:true}}));const published=await r.transaction(()=>r.siza.transition(a,'lms',course.id,1,'published'));
 const assignment=await r.transaction(()=>r.integrations.run(a,r,'hr-training',{employeeId:e.id,courseId:course.id,revision:published.revision}));
 await assert.rejects(r.transaction(()=>r.integrations.run(a,r,'hr-training-sync',{assignmentId:assignment.assignmentId})),{code:'certificate_required'});
 await r.transaction(()=>r.siza.learn(a,course.id,0));const cert=await r.transaction(()=>r.learning.certificate(a,course.id));
 const result=await r.transaction(()=>r.integrations.run(a,r,'hr-training-sync',{assignmentId:assignment.assignmentId}));assert.equal(result.certificateId,cert.id);
});
