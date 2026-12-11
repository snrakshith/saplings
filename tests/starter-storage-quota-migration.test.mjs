import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { storageQuotaDigest } from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-policy.ts';
import {
  reviewStorageQuotaMigration,
  applyStorageQuotaMigration,
} from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-quota-migration.ts';
const tenant = 'tenant-a',
  identity = 'exclusive-namespace',
  now = 1700000000000;
const limits = (bytes = 100) =>
  Object.fromEntries(
    ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [d, { bytes, count: 10 }]),
  );
const author = { tenantId: tenant, actorId: 'author', permissions: ['storage:quota:propose'] };
const approver = { tenantId: tenant, actorId: 'reviewer', permissions: ['storage:quota:approve'] };
const usage = (id, bytes = 0, count = 0) => ({
  id,
  bytes,
  count,
  reservedBytes: 0,
  reservedCount: 0,
});
async function fixture() {
  const store = new InMemoryStore();
  await store.put(tenant, 'storage-governed-binding', {
    id: 'binding',
    identity,
    quotaDigest: storageQuotaDigest(limits()),
    createdAt: now,
  });
  for (const id of ['all', 'documents'])
    await store.put(tenant, 'storage-governed-usage', usage(id, 20, 1));
  return store;
}
test('independently approved quota migration is atomic, preserves usage and rejects replay', async () => {
  const store = await fixture(),
    next = limits(80);
  const review = await reviewStorageQuotaMigration(store, author, identity, limits(), next, now);
  await assert.rejects(
    applyStorageQuotaMigration(
      store,
      { ...approver, actorId: 'author' },
      review,
      review.reviewDigest,
      next,
      now,
    ),
    /independent/,
  );
  await assert.rejects(
    applyStorageQuotaMigration(store, approver, review, 'wrong', next, now),
    /independent/,
  );
  await assert.rejects(
    applyStorageQuotaMigration(store, approver, review, review.reviewDigest, limits(90), now),
    /independent/,
  );
  await assert.rejects(
    applyStorageQuotaMigration(store, approver, review, review.reviewDigest, next, now + 300000),
    /independent/,
  );
  const { reviewDigest: _digest, ...proposal } = review;
  const forged = { ...proposal, requestedBy: 'invented-principal' };
  const forgedDigest = createHash('sha256').update(JSON.stringify(forged)).digest('hex');
  await assert.rejects(
    applyStorageQuotaMigration(
      store,
      approver,
      { ...forged, reviewDigest: forgedDigest },
      forgedDigest,
      next,
      now,
    ),
    /Persisted pending/,
  );
  const stored = await store.get(tenant, 'storage-governed-quota-reviews', review.reviewDigest);
  const reorder = (o) => Object.fromEntries(Object.entries(o).reverse());
  await store.put(tenant, 'storage-governed-quota-reviews', {
    ...stored,
    review: reorder({ ...stored.review, usage: stored.review.usage.map(reorder) }),
  });
  const result = await applyStorageQuotaMigration(
    store,
    approver,
    review,
    review.reviewDigest,
    next,
    now,
  );
  assert.equal(result.quotaDigest, storageQuotaDigest(next));
  assert.equal(
    (await store.get(tenant, 'storage-governed-binding', 'binding')).quotaDigest,
    result.quotaDigest,
  );
  assert.deepEqual(await store.get(tenant, 'storage-governed-usage', 'all'), usage('all', 20, 1));
  await assert.rejects(
    applyStorageQuotaMigration(store, approver, review, review.reviewDigest, next, now),
    /Persisted pending/,
  );
  assert.equal((await store.list(tenant, 'audit')).length, 1);
});
test('rejects quota below usage, corrupted aggregates, pending reservations and uncertain deletes', async () => {
  const store = await fixture();
  await assert.rejects(
    reviewStorageQuotaMigration(store, author, identity, limits(), limits(10), now),
    /below/,
  );
  await store.put(tenant, 'storage-governed-usage', {
    ...usage('all', 20, 1),
    reservedBytes: 1,
    reservedCount: 1,
  });
  await assert.rejects(
    reviewStorageQuotaMigration(store, author, identity, limits(), limits(80), now),
    /reservations/,
  );
  await store.put(tenant, 'storage-governed-usage', usage('all', 21, 1));
  await assert.rejects(
    reviewStorageQuotaMigration(store, author, identity, limits(), limits(80), now),
    /aggregate/,
  );
  await store.put(tenant, 'storage-governed-usage', usage('all', 20, 1));
  await store.put(tenant, 'storage-governed-deletes', { id: 'op', status: 'reconciling' });
  await assert.rejects(
    reviewStorageQuotaMigration(store, author, identity, limits(), limits(80), now),
    /Uncertain/,
  );
});
test('rejects ledger drift after review and does not overwrite binding', async () => {
  const store = await fixture(),
    next = limits(80);
  const review = await reviewStorageQuotaMigration(store, author, identity, limits(), next, now);
  for (const id of ['all', 'documents'])
    await store.put(tenant, 'storage-governed-usage', usage(id, 21, 1));
  await assert.rejects(
    applyStorageQuotaMigration(store, approver, review, review.reviewDigest, next, now),
    /Usage changed/,
  );
  assert.equal(
    (await store.get(tenant, 'storage-governed-binding', 'binding')).quotaDigest,
    storageQuotaDigest(limits()),
  );
});
