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
  const reopened = await createRepositories(db);
  assert.equal((await reopened.configs.list('a')).length, 1);
  assert.equal((await reopened.events.list('a', { projectId: 'demo', environment: 'development' })).length, 1);
});
