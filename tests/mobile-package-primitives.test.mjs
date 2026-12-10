import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createSecureOfflineStore } from '../packages/sdk/src/offline/secure-store.ts';
import { createStore } from '../packages/uikit/src/state/store.ts';
import { persistAsyncStore } from '../packages/uikit/src/state/async-persistence.ts';
import { createBearerClient } from '../packages/uikit/src/client/bearer.ts';
import { createTokenSession } from '../packages/uikit/src/client/token-session.ts';
import { createScopedConfigReader } from '../packages/uikit/src/remote-config/reader.ts';

test('bounded secure queue serializes writes, isolates scopes and preserves failed operations', async () => {
  const values = new Map();
  const storage = {
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => {
      values.set(key, value);
    },
    deleteItemAsync: async (key) => {
      values.delete(key);
    },
  };
  const open = (key) =>
    createSecureOfflineStore({
      storage,
      key,
      validatePayload: (value) => typeof value === 'string',
      maxPending: 2,
    });
  const queue = open('a');
  await Promise.all([
    queue.add({ id: 'one', payload: 'first' }),
    queue.add({ id: 'two', payload: 'second' }),
  ]);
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
    setItem: async (_key, value) => {
      writes.push(value);
      data = value;
    },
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

test('token session deduplicates refresh, persists only rotated refresh token and signs out', async () => {
  let stored = null;
  let calls = 0;
  let now = 0;
  const revoked = [];
  const session = createTokenSession({
    vault: {
      read: async () => stored,
      write: async (token) => {
        stored = token;
      },
      clear: async () => {
        stored = null;
      },
    },
    now: () => now,
    skewMs: 0,
    refresh: async (token) => {
      assert.equal(token, 'refresh-1');
      calls++;
      return { accessToken: 'access-2', refreshToken: 'refresh-2', expiresAt: 300 };
    },
    revoke: async (token) => {
      revoked.push(token);
    },
  });
  await session.establish({ accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: 100 });
  assert.equal(stored, 'refresh-1');
  now = 101;
  assert.deepEqual(await Promise.all([session.getAccessToken(), session.getAccessToken()]), [
    'access-2',
    'access-2',
  ]);
  assert.equal(calls, 1);
  assert.equal(stored, 'refresh-2');
  await session.signOut();
  assert.deepEqual(revoked, ['refresh-2']);
  await assert.rejects(session.getAccessToken(), /Sign in required/);
});

test('remote configuration validates values and resets stale in-flight results', async () => {
  let resolve;
  const reader = createScopedConfigReader({
    fallback: false,
    load: () =>
      new Promise((done) => {
        resolve = done;
      }),
    parse: (value) => {
      if (typeof value !== 'boolean') throw new Error('Invalid flag');
      return value;
    },
  });
  const pending = reader.read();
  await Promise.resolve();
  reader.reset();
  resolve(true);
  assert.equal(await pending, false);
});

test('secure offline stores serialize concurrent writes for a shared storage object and key', async () => {
  let data = null;
  const storage = {
    async getItemAsync() {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return data;
    },
    async setItemAsync(_key, value) {
      data = value;
    },
    async deleteItemAsync() {
      data = null;
    },
  };
  const options = { storage, key: 'same', validatePayload: (value) => typeof value === 'string' };
  const first = createSecureOfflineStore(options);
  const second = createSecureOfflineStore(options);
  await Promise.all([
    first.add({ id: 'one', payload: 'first' }),
    second.add({ id: 'two', payload: 'second' }),
  ]);
  assert.deepEqual(
    (await first.list()).map((row) => row.id),
    ['one', 'two'],
  );
});
