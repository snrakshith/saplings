import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { createRepositories } from '../../server/db/mongo.ts';

test('Mongo indexes, concurrent config versions, idempotency, scope and persistence', async (t) => {
  const uri = process.env.SAP_TEST_MONGO_URI;
  assert.ok(uri, 'Set SAP_TEST_MONGO_URI to a disposable MongoDB test instance');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  const database = 'sap_test_' + randomUUID().replaceAll('-', '');
  await client.connect();
  const db = client.db(database);
  t.after(async () => { try { await db.dropDatabase(); } finally { await client.close(); } });
  const repos = await createRepositories(db);
  await repos.ping();
  const versions = await Promise.all(Array.from({ length: 4 }, () => repos.configs.create('a', { name: 'alpha', data: {} })));
  assert.deepEqual(versions.map((x) => x.revision).sort((a, b) => a - b), [1, 2, 3, 4]);
  assert.equal((await repos.configs.latest('a', 'alpha')).version, '1.0.3');
  const event = { projectId: 'demo', environment: 'development', event: 'visit', distinctId: 'user',
    eventId: 'e1', properties: { a: 1, b: 2 }, receivedAt: new Date().toISOString() };
  const receipts = await Promise.all([repos.events.record('a', event), repos.events.record('a', { ...event, properties: { b: 2, a: 1 } })]);
  assert.equal(receipts.filter((x) => x.accepted).length, 1);
  await assert.rejects(repos.events.record('a', { ...event, event: 'other' }), { code: 'event_id_conflict' });
  assert.equal((await repos.events.list('a', { projectId: 'other', environment: 'development' })).length, 0);
  assert.equal((await repos.events.list('a', { projectId: 'demo', environment: 'production' })).length, 0);
  assert.equal(await repos.configs.latest('b', 'alpha'), null);
  assert.equal((await repos.events.list('b', { projectId: 'demo', environment: 'development' })).length, 0);
  assert.equal((await repos.configs.history('a', 'alpha')).length, 4);
  assert.equal((await repos.configs.history('b', 'alpha')).length, 0);
  await assert.rejects(repos.configs.create('a', { name: 'alpha', data: {} }, 1), { code: 'revision_conflict' });
  const staging = await repos.configs.create('a', {name:'alpha',environment:'staging',data:{enabled:true}},0);
  assert.equal(staging.revision,1);
  assert.equal((await repos.configs.latest('a','alpha','staging')).data.enabled,true);
  assert.equal((await repos.configs.latest('a','alpha')).revision,4);
  assert.equal(await repos.configs.latest('b','alpha','staging'),null);
  const reopened = await createRepositories(db);
  assert.equal((await reopened.configs.list('a')).length, 1);
  assert.equal((await reopened.events.list('a', { projectId: 'demo', environment: 'development' })).length, 1);
});

test('Pulse source-derived flags persist, evaluate and isolate tenant and environment',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),scope={projectId:'demo',environment:'development'},flag={key:'checkout',enabled:true,defaultValue:false,rules:[{attribute:'plan',operator:'eq',value:'pro'}],rollout:100};
 const first=await r.pulseFlags.save('a',scope,flag,0);assert.equal(first.version,1);
 assert.equal((await r.pulseFlags.evaluate('a',scope,'checkout','user',{plan:'pro'})).value,true);
 assert.equal((await r.pulseFlags.evaluate('a',scope,'checkout','user',{plan:'free'})).reason,'not_targeted');
 await assert.rejects(r.pulseFlags.save('a',scope,flag,0),{code:'flag_revision_conflict'});
 assert.equal((await r.pulseFlags.save('a',scope,{...flag,enabled:false},1)).version,2);
 assert.equal((await r.pulseFlags.list('b',scope)).length,0);
 await assert.rejects(r.pulseFlags.evaluate('a',{...scope,environment:'production'},'checkout','user',{}),{code:'flag_not_found'});
 assert.equal((await (await createRepositories(db)).pulseFlags.list('a',scope))[0].version,2);
});

test('Harbor, Pigeon and Kubera native foundation records isolate tenants',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db);
 const p=await r.harborProjects.save('a',{name:'Gateway',description:'',status:'active'});assert.equal(p.revision,1);assert.equal((await r.harborProjects.save('a',{name:'Gateway',description:'updated',status:'inactive'},p.id,1)).revision,2);await assert.rejects(r.harborProjects.save('b',{name:'Gateway',description:'',status:'active'},p.id,2),{code:'project_revision_conflict'});assert.equal((await r.harborProjects.list('b')).length,0);
 const input={key:'welcome',channel:'email',subject:'Hello',body:'Hello {{name}}'};const template=await r.pigeonTemplates.save('a',input,0);assert.equal(template.revision,1);assert.equal((await r.pigeonTemplates.preview('a','welcome','email',{name:'Example'})).body,'Hello Example');await assert.rejects(r.pigeonTemplates.preview('b','welcome','email',{name:'Example'}),{code:'template_not_found'});await assert.rejects(r.pigeonTemplates.save('a',input,0),{code:'template_revision_conflict'});assert.equal((await r.pigeonTemplates.save('a',input,1)).revision,2);
 const product=await r.kuberaProducts.create('a',{name:'Subscription',description:'',priceMinor:1200,currency:'INR',metadata:{}});assert.equal(product.priceMinor,1200);assert.equal((await r.kuberaProducts.list('b')).length,0);
 const reopened=await createRepositories(db);assert.equal((await reopened.harborProjects.list('a')).length,1);assert.equal((await reopened.pigeonTemplates.list('a'))[0].revision,2);assert.equal((await reopened.kuberaProducts.list('a'))[0].id,product.id);
});

test('Pulse analytics windows and Kubera orders enforce tenant boundaries, replay and atomic persistence',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),scope={projectId:'demo',environment:'development'},stamp=new Date().toISOString();
 await r.events.record('a',{...scope,eventId:'one',event:'view',distinctId:'u',properties:{},receivedAt:stamp});
 assert.equal((await r.pulseAnalytics.window('a',scope,1,new Date())).length,1);
 assert.equal((await r.pulseAnalytics.window('b',scope,1,new Date())).length,0);
 assert.equal((await r.pulseAnalytics.window('a',{...scope,environment:'production'},1,new Date())).length,0);
 const product=await r.kuberaProducts.create('a',{name:'Plan',description:'',priceMinor:1200,currency:'INR',metadata:{}});
 const actor={tenantId:'a',userId:'owner',role:'owner',email:'owner@example.invalid',sessionId:'s'};
 const input={productId:product.id,quantity:2,customerEmail:'customer@example.invalid',idempotencyKey:'order-test-01'};
 const first=await r.kuberaOrders.create(actor,input,r.transaction,r.identity);assert.equal(first.order.amountMinor,2400);assert.equal(first.replayed,false);
 assert.equal((await r.kuberaOrders.create(actor,input,r.transaction,r.identity)).replayed,true);
 await assert.rejects(r.kuberaOrders.create(actor,{...input,quantity:3},r.transaction,r.identity),{code:'idempotency_conflict'});
 await assert.rejects(r.kuberaOrders.create({...actor,tenantId:'b'},input,r.transaction,r.identity),{code:'product_not_found'});
 await assert.rejects(r.kuberaOrders.create(actor,{...input,idempotencyKey:'rollback-test'},r.transaction,{async record(){throw Error('audit unavailable');}}),/audit unavailable/);
 assert.equal((await r.kuberaOrders.list('a')).length,1);assert.equal((await r.kuberaOrders.listInvoices('a')).length,1);assert.equal(await r.kuberaOrders.outbox.countDocuments({tenantId:'a'}),1);
 assert.equal((await r.kuberaOrders.listInvoices('b')).length,0);
});

test('Podium project directory and components preserve tenant scope, revisions and pagination',async t=>{
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),catalog=r.podiumCatalog;
 const p={id:'demo',name:'Demo',environments:['development','test']};
 assert.equal((await catalog.saveProject('a',p,0)).revision,1);await assert.rejects(catalog.saveProject('a',p,0),{code:'project_revision_conflict'});
 assert.equal((await catalog.saveProject('a',{...p,name:'Renamed'},1)).revision,2);
 const c={id:'api',name:'api',kind:'service',owner:'team',documentation:null,version:null,status:'active'};
 assert.equal((await catalog.saveComponent('a','demo',c,0)).revision,1);await assert.rejects(catalog.saveComponent('b','demo',c,0),{code:'project_not_found'});
 assert.equal((await catalog.search('a','api','component','demo')).items.length,1);
 assert.equal((await catalog.search('a','.*','project')).items.length,0);assert.equal((await catalog.search('b','renamed','project')).items.length,0);
 await catalog.saveComponent('a','demo',{...c,status:'archived'},1);assert.equal((await catalog.search('a','api','component','demo')).items.length,0);
 assert.equal((await catalog.listComponents('a','demo')).items[0].revision,2);
});
