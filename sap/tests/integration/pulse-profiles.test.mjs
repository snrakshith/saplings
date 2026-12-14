import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {MongoClient} from 'mongodb';import {createRepositories} from '../../server/db/mongo.ts';import {trends} from '../../server/modules/pulse/analytics.ts';
test('Pulse profiles and aliases are tenant/environment isolated and resolve report subjects',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),scope={projectId:'demo',environment:'development'};
 const e={...scope,event:'visit',distinctId:'anon',eventId:'e1',properties:{},receivedAt:new Date().toISOString()};
 await r.events.record('a',e);await r.events.record('a',{...e,eventId:'e2',distinctId:'person'});await r.events.record('b',e);
 await r.transaction(()=>r.pulseAnalytics.identify('a',scope,'person',{plan:'pro'},'anon'));
 assert.equal((await r.pulseAnalytics.profile('a',scope,'person')).events.length,2);
 await assert.rejects(r.transaction(()=>r.pulseAnalytics.identify('a',scope,'other',{},'anon')),{code:'alias_conflict'});
 await assert.rejects(r.pulseAnalytics.profile('b',scope,'person'),{code:'profile_not_found'});
 assert.equal(trends(await r.pulseAnalytics.window('a',scope,30,new Date(),'visit'))[0].users,1);
 assert.equal((await r.pulseAnalytics.window('a',{...scope,environment:'production'},30,new Date())).length,0);
});
