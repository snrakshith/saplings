import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {MongoClient} from 'mongodb';import {createRepositories} from '../../server/db/mongo.ts';
test('support conversation, private ownership, escalation and commercial handoff',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),a={tenantId:'a',userId:'owner',role:'owner',email:'',sessionId:'s'};
 const create=(resource,name,data)=>r.transaction(()=>r.business.create(a,resource,{name,data}));
 const state=(row,to)=>r.transaction(()=>r.business.change(a,row.resource,row.id,row.revision,undefined,to));
 const customer=await create('customers','Customer',{email:'customer@example.invalid'});const ticket=await create('tickets','Issue',{customerId:customer.id,priority:'normal',description:'Issue'});
 await r.transaction(()=>r.support.message(a,r,ticket.id,'Note',true));await r.transaction(()=>r.support.message(a,r,ticket.id,'Response',false));
 await r.transaction(()=>r.support.tags(a,r,ticket.id,['technical']));await r.transaction(()=>r.support.escalate(a,r,ticket.id,'high','Needs review'));
 const detail=await r.support.details(a,r,ticket.id);assert.equal(detail.messages.length,2);assert.ok(detail.firstResponseAt);assert.deepEqual(detail.tags,['technical']);
 await assert.rejects(r.support.details({...a,tenantId:'b'},r,ticket.id),{code:'record_not_found'});
 let op=await create('opportunities','Deal',{amountMinor:1000,currency:'INR',probability:20});for(const next of ['discovery','proposal','negotiation'])op=await state(op,next);
 let proposal=await create('proposals','Proposal',{opportunityId:op.id,currency:'INR',amountMinor:1000,version:1,summary:'Terms'});proposal=await state(await state(proposal,'pending'),'approved');
 const result=await r.transaction(()=>r.business.handoff(a,proposal.id));assert.equal(result.replayed,false);assert.equal((await r.business.get(a,'opportunities',op.id)).state,'won');assert.equal((await r.transaction(()=>r.business.handoff(a,proposal.id))).replayed,true);
});
