import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createOfflineQueue } from '@saplings/sdk/offline';
import { createSecureQueueStore } from './secure-queue.mjs';

test('encrypted queue adapter survives reopen, isolates accounts and retries acknowledged IDs', async () => {
  const values = new Map();
  const native = {
    getItemAsync: async (key) => values.get(key),
    setItemAsync: async (key, value) => {
      values.set(key, value);
    },
    deleteItemAsync: async (key) => {
      values.delete(key);
    },
  };
  const store = createSecureQueueStore(native, 'account-a');
  const op = { id: randomUUID(), payload: { task: 'Offline task', minutes: 15 } };
  const unavailable = createOfflineQueue(store, async () => {
    throw Error('Offline');
  });
  await unavailable.enqueue(op);
  assert.equal((await unavailable.flush()).stopped, 'failed');
  const reopened = createSecureQueueStore(native, 'account-a');
  assert.deepEqual(await reopened.list(), [op]);
  assert.deepEqual(await createSecureQueueStore(native, 'account-b').list(), []);
  const delivered = [];
  const online = createOfflineQueue(reopened, async (value) => {
    delivered.push(value);
  });
  assert.equal((await online.flush()).delivered, 1);
  assert.deepEqual(delivered, [op]);
  assert.deepEqual(await reopened.list(), []);
  await assert.rejects(
    reopened.add({ id: randomUUID(), payload: { task: 'x'.repeat(101), minutes: 15 } }),
  );
});
