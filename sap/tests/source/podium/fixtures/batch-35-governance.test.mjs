import { test } from 'vitest';
import assert from 'node:assert/strict';
import { GovernanceService } from '../../../../packages/sdk/dist/data/governance.js';
import { InMemoryStore } from '../../../../packages/sdk/dist/runtime/store.js';
import { InMemoryStorage, StorageService } from '../../../../packages/sdk/dist/storage/storage.js';

const author = { tenantId: 'alpha', actorId: 'author' };
const reviewer = { ...author, actorId: 'reviewer' };
test('retention preview is exact, stale data and self approval are denied; hold lifecycle is audited', async () => {
  const store = new InMemoryStore();
  const service = new GovernanceService(store, async () => {}, { notes: { days: 1 } });
  const row = { id: 'a', createdAt: '2000-01-01T00:00:00.000Z', title: 'old' };
  await store.put('alpha', 'notes', row);
  const first = await service.previewRetention(author, 'notes');
  assert.deepEqual(first.recordIds, ['a']);
  await store.put('alpha', 'notes', { ...row, title: 'changed' });
  await assert.rejects(
    service.requestRetention(author, 'notes', undefined, first.snapshotHash),
    /preview changed/,
  );
  const second = await service.previewRetention(author, 'notes');
  const request = await service.requestRetention(author, 'notes', undefined, second.snapshotHash);
  await assert.rejects(
    service.decideRetention(author, request.id, 'approved'),
    /Independent reviewer/,
  );
  await store.put('alpha', 'notes', row);
  await assert.rejects(
    service.decideRetention(reviewer, request.id, 'approved'),
    /snapshot changed/,
  );
  const hold = await service.setHold(author, 'investigation');
  await assert.rejects(service.previewRetention(author, 'notes'), /Legal hold active/);
  await assert.rejects(service.releaseHold(author, hold.revision), /Independent hold release/);
  await service.releaseHold(reviewer, hold.revision);
  const events = await store.list('alpha', 'audit');
  assert.deepEqual(
    events.map((e) => e.action),
    ['governance.hold.set', 'governance.hold.released'],
  );
  assert.equal((await store.list('beta', 'audit')).length, 0);
  assert.ok(await store.get('alpha', 'notes', 'a'));
});

test('storage traverses more than 10,000 objects in a domain without gaps or cross-tenant leakage', async () => {
  const provider = new InMemoryStorage();
  const data = new Uint8Array([1]);
  for (let i = 0; i < 10001; i++)
    await provider.put('alpha', 'documents/' + String(i).padStart(5, '0'), data);
  await provider.put('beta', 'documents/00000', data);
  await provider.put('alpha', 'reports/00000', data);
  const storage = new StorageService(
    provider,
    { requireService: async () => {} },
    { record: async () => {} },
    1024,
    undefined,
    new Uint8Array(32).fill(2),
  );
  let cursor,
    count = 0;
  do {
    const page = await storage.page(author, 'documents/', 100, cursor);
    for (const row of page.items) {
      assert.equal(row.key, 'documents/' + String(count++).padStart(5, '0'));
      assert.equal(row.size, 1);
    }
    cursor = page.next;
  } while (cursor);
  assert.equal(count, 10001);
});

test('retention preview scope cannot be reused by another actor', async () => {
  const store = new InMemoryStore();
  const service = new GovernanceService(store, async () => {}, { notes: { days: 1 } });
  await store.put('alpha', 'notes', { id: 'a', createdAt: '2000-01-01T00:00:00Z' });
  const preview = await service.previewRetention(author, 'notes');
  await assert.rejects(
    service.requestRetention(reviewer, 'notes', undefined, preview.snapshotHash),
    /preview changed/,
  );
  const request = await service.requestRetention(author, 'notes', undefined, preview.snapshotHash);
  const result = await service.decideRetention(reviewer, request.id, 'approved');
  assert.equal(result.deleted, 1);
  assert.equal(await store.get('alpha', 'notes', 'a'), undefined);
});
