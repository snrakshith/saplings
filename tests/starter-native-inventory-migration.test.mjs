import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { openNativeStorageBroker } from '../platforms/podium/runtime/storage/native-broker.mjs';
import {
  reviewNativeInventoryMigration,
  applyNativeInventoryMigration,
} from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-inventory-migration.ts';

const scope = { projectId: 'portal', tenantId: 'tenant-a', environment: 'staging' },
  tenant = scope.tenantId,
  namespace = 'portal-v1',
  now = 1700000000000;
const limits = Object.fromEntries(
  ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [
    d,
    { bytes: 100, count: 5 },
  ]),
);
const target = {
  scope,
  namespace,
  endpoint: 'https://broker.invalid/governed',
  uploadOrigin: 'https://upload.invalid',
  downloadOrigin: 'https://download.invalid',
  limits,
};
const author = { tenantId: tenant, actorId: 'author', permissions: ['storage:inventory:propose'] };
const approver = {
  tenantId: tenant,
  actorId: 'reviewer',
  permissions: ['storage:inventory:approve'],
};
const digest = (data) => createHash('sha256').update(data).digest('hex');
function fixture() {
  const broker = openNativeStorageBroker({
    ...target,
    database: ':memory:',
    actorRules: { author: { domains: ['documents'], actions: ['head'] } },
    signingKey: Buffer.alloc(32, 9),
    clock: () => now,
  });
  const empty = broker.freezeInventory(),
    data = Buffer.from('legacy');
  const manifest = [
    {
      key: 'documents/legacy',
      domain: 'documents',
      version: 'legacy-1',
      bytes: data.length,
      contentType: 'text/plain',
      sha256: digest(data),
      legalHold: true,
      retainedUntil: 0,
    },
  ];
  broker.importInventory(
    empty.digest,
    manifest.map((r) => ({ ...r, data })),
    digest(JSON.stringify(manifest)),
  );
  return { store: new InMemoryStore(), broker, read: () => broker.frozenInventory() };
}
test('frozen historical native inventory adopts exact rows, preserves existing metadata and binds quota', async () => {
  const { store, broker, read } = fixture();
  try {
    const review = await reviewNativeInventoryMigration(store, author, target, read, now);
    await assert.rejects(
      applyNativeInventoryMigration(
        store,
        { ...approver, actorId: 'author' },
        target,
        read,
        review,
        review.reviewDigest,
        now,
      ),
      /independent/,
    );
    const applied = await applyNativeInventoryMigration(
      store,
      approver,
      target,
      read,
      review,
      review.reviewDigest,
      now,
    );
    assert.equal(applied.imported, 1);
    const row = await store.get(tenant, 'storage-governed-objects', 'documents/legacy');
    assert.equal(row.version, 'legacy-1');
    assert.equal(row.bytes, 6);
    assert.equal((await store.get(tenant, 'storage-governed-usage', 'all')).bytes, 6);
    assert.equal(
      (await store.get(tenant, 'storage-governed-binding', 'binding')).quotaDigest,
      read().quotaDigest,
    );
    await assert.rejects(
      applyNativeInventoryMigration(
        store,
        approver,
        target,
        read,
        review,
        review.reviewDigest,
        now,
      ),
      /Persisted/,
    );
    await store.put(tenant, 'storage-governed-objects', {
      ...row,
      metadata: { title: 'keep' },
      revision: 2,
    });
    const second = await reviewNativeInventoryMigration(store, author, target, read, now + 1);
    assert.equal(
      (
        await applyNativeInventoryMigration(
          store,
          approver,
          target,
          read,
          second,
          second.reviewDigest,
          now + 1,
        )
      ).imported,
      0,
    );
    assert.deepEqual(
      (await store.get(tenant, 'storage-governed-objects', 'documents/legacy')).metadata,
      { title: 'keep' },
    );
    assert.equal((await store.list(tenant, 'audit')).length, 2);
  } finally {
    broker.close();
  }
});
test('inventory migration rejects changed ledger, outstanding work, forged evidence and unfrozen source', async () => {
  const { store, broker, read } = fixture();
  try {
    const review = await reviewNativeInventoryMigration(store, author, target, read, now);
    await store.put(tenant, 'storage-governed-usage', {
      id: 'all',
      bytes: 1,
      count: 1,
      reservedBytes: 0,
      reservedCount: 0,
    });
    await assert.rejects(
      applyNativeInventoryMigration(
        store,
        approver,
        target,
        read,
        review,
        review.reviewDigest,
        now,
      ),
      /ledger changed/,
    );
    await store.put(tenant, 'storage-governed-uploads', { id: 'pending', status: 'reserved' });
    await assert.rejects(
      reviewNativeInventoryMigration(store, author, target, read, now),
      /Outstanding/,
    );
    await store.delete(tenant, 'storage-governed-uploads', 'pending');
    await assert.rejects(
      reviewNativeInventoryMigration(
        store,
        author,
        target,
        () => ({ ...read(), digest: 'wrong' }),
        now,
      ),
      /digest/,
    );
    broker.resumeInventory(read().digest);
    await assert.rejects(
      reviewNativeInventoryMigration(store, author, target, read, now),
      /frozen/,
    );
  } finally {
    broker.close();
  }
});
