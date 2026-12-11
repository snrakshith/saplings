import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import {
  openGovernedStorage,
  governedStorageBinding,
  governedStorageBroker,
} from '../platforms/podium/templates/starter/backend/src/deployment/providers/governed-storage.ts';
import { storageRecovery } from '../platforms/podium/templates/starter/backend/src/deployment/providers/storage-recovery.ts';

const scope = { projectId: 'portal', tenantId: 'tenant-a', environment: 'staging' };
const raw = {
  endpoint: 'https://broker.invalid/api',
  namespace: 'portal-v1',
  uploadOrigin: 'https://upload.invalid',
  downloadOrigin: 'https://download.invalid',
  limits: Object.fromEntries(
    ['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => [
      d,
      { bytes: 100, count: 2 },
    ]),
  ),
};
const env = {
  SAPLINGS_GOVERNED_STORAGE: JSON.stringify(raw),
  SAPLINGS_GOVERNED_STORAGE_TOKEN: 't'.repeat(40),
};
const attestation = {
  exclusiveNamespace: true,
  createOnly: true,
  exactSizeAndType: true,
  terminalEvidence: true,
  conditionalDelete: true,
  nativeProtection: true,
  empty: true,
};
function brokerFixture(handle) {
  return async (url, options) => {
    assert.equal(url, raw.endpoint);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.authorization, 'Bearer ' + env.SAPLINGS_GOVERNED_STORAGE_TOKEN);
    const { input, actor, ...envelope } = JSON.parse(options.body);
    assert.deepEqual(envelope.scope, scope);
    const result = await handle(envelope.action, input, actor);
    return Response.json({ ...envelope, result });
  };
}
test('governed storage enrollment is opt-in, empty, immutable and explicitly scoped', async () => {
  const store = new InMemoryStore();
  const send = brokerFixture(() => attestation);
  assert.equal(await openGovernedStorage(store, scope, {}, send), undefined);
  await assert.rejects(
    openGovernedStorage(
      store,
      scope,
      { SAPLINGS_GOVERNED_STORAGE: env.SAPLINGS_GOVERNED_STORAGE },
      send,
    ),
  );
  await assert.rejects(
    openGovernedStorage(
      store,
      scope,
      env,
      brokerFixture(() => ({ ...attestation, empty: false })),
    ),
    /empty/,
  );
  await assert.rejects(
    openGovernedStorage(
      store,
      scope,
      env,
      brokerFixture(() => ({ ...attestation, conditionalDelete: false })),
    ),
    /contract/,
  );
  const legacy = new InMemoryStore();
  await legacy.put(scope.tenantId, 'storage-governed-usage', { id: 'all', bytes: 5 });
  await assert.rejects(openGovernedStorage(legacy, scope, env, send), /migration/);
  const opened = await openGovernedStorage(store, scope, env, send);
  assert.ok(opened);
  assert.ok(
    await openGovernedStorage(
      store,
      scope,
      env,
      brokerFixture(() => ({ ...attestation, empty: false })),
    ),
  );
  await assert.rejects(
    openGovernedStorage(
      store,
      scope,
      { ...env, SAPLINGS_GOVERNED_STORAGE: JSON.stringify({ ...raw, namespace: 'other' }) },
      send,
    ),
    /rebound/,
  );
  const differentLimits = { ...raw, limits: { ...raw.limits, all: { bytes: 99, count: 2 } } };
  await assert.rejects(
    openGovernedStorage(
      store,
      scope,
      { ...env, SAPLINGS_GOVERNED_STORAGE: JSON.stringify(differentLimits) },
      send,
    ),
    /quota policy changed/,
  );
  const row = await store.get(scope.tenantId, 'storage-governed-binding', 'binding');
  await store.put(scope.tenantId, 'storage-governed-binding', { ...row, quotaDigest: 'changed' });
  await assert.rejects(opened.readiness(), /quota policy changed/);
  await assert.rejects(
    opened.service.usage({
      tenantId: scope.tenantId,
      actorId: 'author',
      permissions: ['storage:usage'],
    }),
    /quota policy changed/,
  );
  assert.throws(() => governedStorageBinding({ ...raw, uploadOrigin: 'http://upload.invalid' }));
});
test('broker refuses response mixups, foreign scope and untrusted signed URL origins', async () => {
  const actor = { tenantId: scope.tenantId, actorId: 'author' };
  const binding = governedStorageBinding(raw);
  const token = env.SAPLINGS_GOVERNED_STORAGE_TOKEN;
  const row = {
    id: 'req-1',
    key: 'documents/test.txt',
    domain: 'documents',
    bytes: 4,
    contentType: 'text/plain',
    expiresAt: Date.now() + 60000,
    requestedBy: actor.actorId,
    status: 'reserved',
  };
  const bad = governedStorageBroker(
    binding,
    token,
    scope,
    brokerFixture(() => ({
      url: 'https://foreign.invalid/file',
      expiresAt: row.expiresAt,
      headers: {},
    })),
  );
  await assert.rejects(bad.provider.issueUpload(actor, row), /grant/);
  const good = governedStorageBroker(
    binding,
    token,
    scope,
    brokerFixture(() => ({
      url: 'https://upload.invalid/file',
      expiresAt: row.expiresAt,
      headers: { 'content-type': 'text/plain' },
    })),
  );
  assert.equal((await good.provider.issueUpload(actor, row)).url, 'https://upload.invalid/file');
  await assert.rejects(good.provider.head({ ...actor, tenantId: 'foreign' }, row.key), /tenant/);
  const mixed = governedStorageBroker(binding, token, scope, async (_url, options) => {
    const { input, actor, ...envelope } = JSON.parse(options.body);
    return Response.json({ ...envelope, requestId: 'wrong', result: null });
  });
  await assert.rejects(mixed.provider.head(actor, row.key), /scope mismatch/);
});
test('recovery persists bounded cursor, wraps failed observations and never dispatches deletes', async () => {
  const store = new InMemoryStore(),
    tenant = scope.tenantId;
  for (const [id, status] of [
    ['a', 'complete'],
    ['b', 'reserved'],
    ['c', 'reserved'],
  ])
    await store.put(tenant, 'storage-governed-uploads', { id, status });
  await store.put(tenant, 'storage-governed-deletes', { id: 'd', status: 'executing' });
  await store.put('other', 'storage-governed-uploads', { id: 'z', status: 'reserved' });
  const calls = [];
  let fail = true;
  const service = {
    async recoverUpload(ctx, id) {
      assert.equal(ctx.tenantId, tenant);
      calls.push(id);
      if (id === 'b' && fail) throw Error('timeout');
      return { status: 'complete' };
    },
    async reconcileDelete(ctx, id) {
      assert.equal(ctx.tenantId, tenant);
      calls.push(id);
      return { status: 'reconciling' };
    },
    async executeDelete() {
      throw Error('must never dispatch');
    },
  };
  let tick = storageRecovery(store, service, tenant, 2);
  const first = await tick();
  assert.equal(first.failed, 1);
  assert.deepEqual(calls, ['b', 'd']);
  assert.equal((await store.get(tenant, 'storage-governed-recovery', 'uploads')).after, 'b');
  tick = storageRecovery(store, service, tenant, 2);
  const second = await tick();
  assert.equal(second.settled, 1);
  assert.deepEqual(calls, ['b', 'd', 'c', 'd']);
  fail = false;
  assert.equal((await tick()).settled, 1);
  assert.equal(calls.includes('z'), false);
  const controller = new AbortController();
  controller.abort();
  assert.equal((await tick(controller.signal)).skipped, true);
});

test('pending recovery index prioritizes active work over historical backlog and deduplicates observations', async () => {
  const store = new InMemoryStore(),
    tenant = scope.tenantId;
  for (let i = 0; i < 30; i++)
    await store.put(tenant, 'storage-governed-uploads', {
      id: 'history-' + String(i).padStart(2, '0'),
      status: 'complete',
    });
  await store.put(tenant, 'storage-governed-uploads', { id: 'z-live', status: 'reserved' });
  await store.put(tenant, 'storage-governed-pending-uploads', { id: 'z-live', status: 'reserved' });
  await store.put(tenant, 'storage-governed-deletes', { id: 'd-live', status: 'executing' });
  await store.put(tenant, 'storage-governed-pending-deletes', {
    id: 'd-live',
    status: 'executing',
  });
  await store.put('other', 'storage-governed-pending-uploads', {
    id: 'foreign',
    status: 'reserved',
  });
  const calls = [];
  const service = {
    async recoverUpload(ctx, id) {
      assert.equal(ctx.tenantId, tenant);
      calls.push(id);
      return { status: 'reserved' };
    },
    async reconcileDelete(ctx, id) {
      assert.equal(ctx.tenantId, tenant);
      calls.push(id);
      return { status: 'reconciling' };
    },
  };
  const tick = storageRecovery(store, service, tenant, 2);
  const result = await tick();
  assert.deepEqual(calls, ['z-live', 'd-live']);
  assert.equal(result.pending, 2);
  assert.ok(result.examined <= 8);
});
