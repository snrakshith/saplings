import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSecureOfflineStore } from '../packages/offline/src/secure-store.ts';
import { createStore } from '../packages/state/src/store.ts';
import { persistAsyncStore } from '../packages/state/src/async-persistence.ts';
import { createBearerClient } from '../packages/client/src/bearer.ts';

test('bounded secure queue serializes writes, isolates scopes and preserves failed operations', async () => {
  const values = new Map();
  const storage = {
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => { values.set(key, value); },
    deleteItemAsync: async (key) => { values.delete(key); },
  };
  const open = (key) => createSecureOfflineStore({
    storage, key, validatePayload: (value) => typeof value === 'string', maxPending: 2,
  });
  const queue = open('a');
  await Promise.all([queue.add({ id: 'one', payload: 'first' }), queue.add({ id: 'two', payload: 'second' })]);
  await assert.rejects(queue.add({ id: 'three', payload: 'third' }));
  assert.equal((await open('a').list()).length, 2);
  assert.deepEqual(await open('b').list(), []);
  await queue.remove('one');
  assert.deepEqual(await queue.list(), [{ id: 'two', payload: 'second' }]);
  await queue.clear();
  assert.deepEqual(await queue.list(), []);
});

test('async state hydrates, persists in order, and protects corrupt storage', async () => {
  let data = '1';
  const writes = [];
  const store = createStore(0);
  const storage = {
    getItem: async () => data,
    setItem: async (_key, value) => { writes.push(value); data = value; },
  };
  const persistence = persistAsyncStore(store, { storage, key: 'prefs', parse: Number });
  assert.equal(await persistence.hydrate(), true);
  assert.equal(store.getState(), 1);
  store.setState(2);
  store.setState(3);
  await persistence.flush();
  assert.deepEqual(writes, ['2', '3']);
  persistence.dispose();
  data = '{';
  const broken = persistAsyncStore(store, { storage, key: 'prefs', parse: Number });
  assert.equal(await broken.hydrate(), false);
  store.setState(4);
  await broken.flush();
  assert.equal(data, '{');
  broken.dispose();
});

test('bearer client constrains routes, validates content and keeps replay keys', async () => {
  const requests = [];
  const client = createBearerClient({
    origin: 'https://api.example.test',
    routes: ['/records'],
    fetcher: async (url, init) => {
      requests.push([url, init]);
      return new Response('{}', { headers: { 'content-type': 'application/json' } });
    },
  });
  await assert.rejects(client('demo', '//evil.test'), { code: 'configuration' });
  await client('demo', '/records', { name: 'record' }, 'operation-1');
  assert.equal(requests.length, 1);
  assert.equal(requests[0][1].headers['Idempotency-Key'], 'operation-1');
});
