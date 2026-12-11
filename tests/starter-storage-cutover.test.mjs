import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import {
  fenceLegacyStorage,
  disabledDirectStorage,
  validateStorageMode,
  assertLegacyStorageAvailable,
} from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-cutover.ts';
import { openGovernedStorage } from '../platforms/podium/templates/starter/backend/src/deployment/providers/governed-storage.ts';
const tenant = 'tenant-a',
  scope = { tenantId: tenant, projectId: 'portal', environment: 'staging' };
const binding = { id: 'binding', identity: 'native', quotaDigest: 'reviewed' };
test('native and legacy providers cannot be configured together', () => {
  assert.equal(validateStorageMode({ S3_BUCKET: 'old-bucket' }), false);
  assert.equal(validateStorageMode({ SAPLINGS_GOVERNED_STORAGE: '{}' }), true);
  assert.throws(
    () =>
      validateStorageMode({ S3_BUCKET: 'old-bucket', SAPLINGS_GOVERNED_STORAGE_TOKEN: 'secret' }),
    /cannot be enabled together/,
  );
});
test('persisted enrollment prevents legacy restart and direct SDK fallback', async () => {
  const store = new InMemoryStore();
  await store.put(tenant, 'storage-governed-binding', binding);
  await assert.rejects(assertLegacyStorageAvailable(store, tenant), /unavailable/);
  await assert.rejects(openGovernedStorage(store, scope, {}), /legacy fallback denied/);
  await assert.rejects(
    disabledDirectStorage.put(tenant, 'documents/a', new Uint8Array([1])),
    /unavailable/,
  );
  await assert.rejects(disabledDirectStorage.delete(tenant, 'documents/a'), /unavailable/);
});
test('old replica operations serialize with enrollment and no subsequent writer bypasses it', async () => {
  const store = new InMemoryStore();
  let calls = 0,
    release,
    entered;
  const started = new Promise((r) => (entered = r)),
    gate = new Promise((r) => (release = r));
  const raw = {
    async put(_t, key, data) {
      calls++;
      entered();
      await gate;
      return { key, version: 'v1', size: data.length };
    },
    async get() {
      calls++;
    },
    async list() {
      calls++;
      return [];
    },
    async delete() {
      calls++;
    },
  };
  const legacy = fenceLegacyStorage(store, raw);
  const before = legacy.put(tenant, 'starter/a/file', new Uint8Array([1]));
  await started;
  const enroll = store.put(tenant, 'storage-governed-binding', binding);
  release();
  await before;
  await enroll;
  await assert.rejects(legacy.put(tenant, 'starter/a/file', new Uint8Array([1])), /unavailable/);
  await assert.rejects(legacy.delete(tenant, 'starter/a/file'), /unavailable/);
  await assert.rejects(legacy.get(tenant, 'starter/a/file'), /unavailable/);
  assert.equal(calls, 1);
});
