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
  const versions = await Promise.all(Array.from({ length: 4 }, () => repos.configs.create({ name: 'alpha', data: {} })));
  assert.deepEqual(versions.map((x) => x.revision).sort((a, b) => a - b), [1, 2, 3, 4]);
  assert.equal((await repos.configs.latest('alpha')).version, '1.0.3');
  const event = { projectId: 'demo', environment: 'development', event: 'visit', distinctId: 'user',
    eventId: 'e1', properties: { a: 1, b: 2 }, receivedAt: new Date().toISOString() };
  const receipts = await Promise.all([repos.events.record(event), repos.events.record({ ...event, properties: { b: 2, a: 1 } })]);
  assert.equal(receipts.filter((x) => x.accepted).length, 1);
  await assert.rejects(repos.events.record({ ...event, event: 'other' }), { code: 'event_id_conflict' });
  assert.equal((await repos.events.list({ projectId: 'other', environment: 'development' })).length, 0);
  assert.equal((await repos.events.list({ projectId: 'demo', environment: 'production' })).length, 0);
  const reopened = await createRepositories(db);
  assert.equal((await reopened.configs.list()).length, 1);
  assert.equal((await reopened.events.list({ projectId: 'demo', environment: 'development' })).length, 1);
});
