import { test } from 'vitest';
import assert from 'node:assert/strict';
import { InMemoryStorage, StorageService } from '../../../../packages/sdk/dist/storage/storage.js';

test('configured cursor continues across service recreation and replicas; rejects another actor/key', async () => {
  const provider = new InMemoryStorage();
  const access = { requireService: async () => {} };
  const audit = { record: async () => {} };
  const key = new Uint8Array(32).fill(7);
  const first = new StorageService(provider, access, audit, 1024, undefined, key);
  const ctx = { tenantId: 'fixture-tenant', actorId: 'fixture-author' };
  for (const k of ['documents/a', 'documents/b'])
    await first.upload(ctx, { key: k, data: new Uint8Array([1]) });
  const page = await first.page(ctx, 'documents/', 1);
  assert.ok(page.next);
  const second = new StorageService(provider, access, audit, 1024, undefined, key);
  assert.equal((await second.page(ctx, 'documents/', 1, page.next)).items[0].key, 'documents/b');
  await assert.rejects(
    second.page({ ...ctx, actorId: 'other' }, 'documents/', 1, page.next),
    /Invalid or expired/,
  );
  await assert.rejects(
    new StorageService(provider, access, audit, 1024, undefined, new Uint8Array(32).fill(8)).page(
      ctx,
      'documents/',
      1,
      page.next,
    ),
    /Invalid or expired/,
  );
  assert.throws(
    () => new StorageService(provider, access, audit, 1024, undefined, new Uint8Array(31)),
    /32 bytes/,
  );
});
