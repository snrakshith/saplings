import assert from 'node:assert/strict';
import { test } from 'vitest';
import { AccessService } from '../packages/sdk/src/kingsman/saas-access.ts';
import { IdentityService } from '../packages/sdk/src/kingsman/saas-api-keys.ts';
function fixture() {
  const data = new Map();
  const key = (t, c, id) => JSON.stringify([t, c, id]);
  const store = {
    async get(t, c, id) {
      return structuredClone(data.get(key(t, c, id)));
    },
    async put(t, c, row) {
      data.set(key(t, c, row.id), structuredClone(row));
    },
    async list(t, c) {
      return [...data]
        .filter(([k]) => JSON.parse(k)[0] === t && JSON.parse(k)[1] === c)
        .map(([, v]) => structuredClone(v));
    },
  };
  const access = new AccessService(store, {
    enabled: true,
    defaultDecision: 'deny',
    enforceOnServices: true,
  });
  const audit = { async record() {} };
  return { store, access, identity: new IdentityService(store, access, audit, 30) };
}
const ctx = { tenantId: 'alpha', actorId: 'admin', permissions: ['*'] };
test('025 API key issued while active is denied during suspension; unrelated tenant unaffected', async () => {
  const { store, identity } = fixture();
  const beta = { ...ctx, tenantId: 'beta' };
  await store.put('alpha', 'tenant-profile', { id: 'profile', status: 'active' });
  await store.put('beta', 'tenant-profile', { id: 'profile', status: 'active' });
  const a = await identity.createApiKey(ctx, { name: 'deployment', scopes: ['projects:read'] });
  const b = await identity.createApiKey(beta, { name: 'deployment', scopes: ['projects:read'] });
  assert.equal((await identity.verifyApiKey('alpha', a.secret)).id, a.id);
  assert.equal(await identity.verifyApiKey('beta', a.secret), undefined);
  await store.put('alpha', 'tenant-profile', { id: 'profile', status: 'suspended' });
  assert.equal(await identity.verifyApiKey('alpha', a.secret), undefined);
  await assert.rejects(identity.createApiKey(ctx, { name: 'new', scopes: ['projects:read'] }), {
    code: 'TENANT_FROZEN',
  });
  assert.equal((await identity.verifyApiKey('beta', b.secret)).id, b.id);
  await store.put('alpha', 'tenant-profile', { id: 'profile', status: 'active' });
  assert.equal((await identity.verifyApiKey('alpha', a.secret)).id, a.id);
  await identity.revokeApiKey(ctx, a.id);
  assert.equal(await identity.verifyApiKey('alpha', a.secret), undefined);
});
test('023 service authorization refuses suspended context even if RBAC enforcement is off', async () => {
  const { store, access } = fixture();
  const disabled = new AccessService(store, {
    enabled: false,
    defaultDecision: 'allow',
    enforceOnServices: false,
  });
  await access.requireService(ctx, 'projects:write');
  await store.put('alpha', 'tenant-profile', { id: 'profile', status: 'suspended' });
  for (const guard of [access, disabled]) {
    await assert.rejects(guard.requireService(ctx, 'projects:write'), { code: 'TENANT_FROZEN' });
    await guard.requireService({ ...ctx, tenantId: 'beta' }, 'projects:write');
  }
});
