import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SQLiteStore } from '../packages/adapters/src/database/sqlite.ts';
import { AccessService } from '../packages/sdk/src/kingsman/saas-access.ts';
import { IdentityService } from '../packages/sdk/src/kingsman/saas-api-keys.ts';
const ctx = {
  tenantId: 'alpha',
  actorId: 'operator',
  permissions: ['apikeys:read', 'apikeys:write', 'billing:read', 'billing:meter'],
};
async function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'b17-machine-')),
    store = new SQLiteStore(join(dir, 'store.sqlite')),
    access = new AccessService(store, {
      enabled: true,
      defaultDecision: 'deny',
      enforceOnServices: true,
    }),
    audit = {
      async record(c, action, collection, id, detail, tx) {
        await (tx ?? store).put(c.tenantId, 'audit', {
          id: action + ':' + id + ':' + (detail?.revision ?? 'none'),
          action,
          detail,
        });
      },
    },
    identity = new IdentityService(store, access, audit, 30);
  try {
    await run(identity, store);
  } finally {
    await store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
test('machine accounts are separate, scoped, redacted, rotated atomically', () =>
  fixture(async (identity, store) => {
    const first = await identity.createServiceAccount(ctx, {
      name: 'meter',
      scopes: ['billing:meter'],
      ttlDays: 30,
    });
    assert.equal(
      (await identity.verifyApiKey('alpha', first.secret)).serviceAccountId,
      first.account.id,
    );
    assert.equal(await identity.verifyApiKey('beta', first.secret), undefined);
    assert.equal(await store.get('alpha', 'users', first.account.id), undefined);
    assert.ok(!JSON.stringify(await identity.listKeys(ctx)).includes(first.secret));
    assert.ok(!('digest' in (await identity.listKeys(ctx))[0]));
    const next = await identity.rotateServiceAccount(ctx, first.account.id, {
      revision: 1,
      scopes: ['billing:read'],
      ttlDays: 30,
    });
    assert.equal(await identity.verifyApiKey('alpha', first.secret), undefined);
    assert.deepEqual((await identity.verifyApiKey('alpha', next.secret)).scopes, ['billing:read']);
    await assert.rejects(
      identity.rotateServiceAccount(ctx, first.account.id, {
        revision: 1,
        scopes: ['billing:read'],
        ttlDays: 30,
      }),
      /changed/,
    );
    await assert.rejects(
      identity.rotateServiceAccount(ctx, first.account.id, {
        revision: 2,
        scopes: ['users:write'],
        ttlDays: 30,
      }),
      /grant|permission/i,
    );
    assert.equal(await identity.revokeApiKey(ctx, next.account.keyId), true);
    assert.equal(await identity.verifyApiKey('alpha', next.secret), undefined);
  }));
test('concurrent machine rotations commit one revision and one new active key', () =>
  fixture(async (identity) => {
    const first = await identity.createServiceAccount(ctx, {
      name: 'meter',
      scopes: ['billing:meter'],
      ttlDays: 30,
    });
    const results = await Promise.allSettled([
      identity.rotateServiceAccount(ctx, first.account.id, {
        revision: 1,
        scopes: ['billing:read'],
        ttlDays: 30,
      }),
      identity.rotateServiceAccount(ctx, first.account.id, {
        revision: 1,
        scopes: ['billing:meter'],
        ttlDays: 30,
      }),
    ]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await identity.listKeys(ctx)).filter((k) => !k.revoked).length, 1);
  }));
