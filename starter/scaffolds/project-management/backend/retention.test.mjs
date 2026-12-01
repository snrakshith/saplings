import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  InMemoryStore,
  StoreRateState,
  compactTransactionalHttpResponses,
  transactionalHttpOperation,
} from '@saplings/sdk';
import { cleanupBrowserState } from './retention.mjs';

test('bounded cleanup preserves active browser state and other tenants', async () => {
  const store = new InMemoryStore();
  for (const tenant of ['a', 'b']) {
    await store.put(tenant, 'project-browser-sessions', { id: 'expired', expiresAt: 1 });
    await store.put(tenant, 'project-browser-sessions', { id: 'active', expiresAt: 100 });
  }
  await cleanupBrowserState(store, 'a', {}, 50);
  assert.equal(await store.get('a', 'project-browser-sessions', 'expired'), undefined);
  assert.ok(await store.get('a', 'project-browser-sessions', 'active'));
  assert.ok(await store.get('b', 'project-browser-sessions', 'expired'));
});

test('rate cleanup preserves renewed windows and rotates across collections', async () => {
  const store = new InMemoryStore();
  const state = new StoreRateState(store, 1);
  const tenant = '__sapling_security:0';
  await store.put(tenant, 'rate-windows', { id: 'expired', count: 2, resetAt: 1 });
  await state.increment('active', 60000);
  await store.put(tenant, 'alert-cooldowns', { id: 'expired', expires: 1 });
  await state.claimAlert('active', 60000);
  const next = await state.pruneExpired();
  assert.equal(next.collection, 1);
  await state.pruneExpired(next);
  assert.equal(await store.get(tenant, 'rate-windows', 'expired'), undefined);
  assert.equal(await store.get(tenant, 'alert-cooldowns', 'expired'), undefined);
  assert.ok(await store.get(tenant, 'rate-windows', 'active'));
  assert.ok(await store.get(tenant, 'alert-cooldowns', 'active'));
});

test('compacted receipts reject late retries without repeating effects', async () => {
  const store = new InMemoryStore();
  const ctx = { tenantId: 'a', actorId: 'owner', permissions: [] };
  const request = { operation: 'projects:create', method: 'POST', key: 'one', input: {} };
  let writes = 0;
  const run = () =>
    transactionalHttpOperation(store, ctx, request, async () => {
      writes++;
      return { status: 201, body: { id: 'one' } };
    });
  await run();
  const [receipt] = await store.list('a', 'transactional-http');
  await store.put('a', 'transactional-http', {
    ...receipt,
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  });
  await store.put('a', 'legal-holds', { id: 'current', active: true });
  await compactTransactionalHttpResponses(store, 'a', 'projects:create', 1);
  assert.equal((await run()).replayed, true);
  await store.delete('a', 'legal-holds', 'current');
  await compactTransactionalHttpResponses(store, 'a', 'other:create', 1);
  assert.equal((await run()).replayed, true);
  await compactTransactionalHttpResponses(store, 'a', 'projects:create', 1);
  const saved = await store.get('a', 'transactional-http', receipt.id);
  assert.equal(saved.compacted, true);
  assert.equal(saved.result, undefined);
  await assert.rejects(run(), /response expired/);
  assert.equal(writes, 1);
});
