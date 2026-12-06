import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { initializeTenantSetup } from '../packages/sdk/src/tenancy/tenant-setup.ts';
import { createManagedTenantLifecycle } from '../packages/sdk/src/tenancy/managed-lifecycle.ts';
function fixture(policy = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE rows(t TEXT,c TEXT,id TEXT,v TEXT,PRIMARY KEY(t,c,id))');
  let tail = Promise.resolve();
  let rejectAudit = false,
    checks = { identity: true, entitlement: true, runtime: true };
  const store = {
    async get(t, c, id) {
      const r = db.prepare('SELECT v FROM rows WHERE t=? AND c=? AND id=?').get(t, c, id);
      return r && JSON.parse(r.v);
    },
    async put(t, c, r) {
      db.prepare('INSERT OR REPLACE INTO rows VALUES(?,?,?,?)').run(t, c, r.id, JSON.stringify(r));
    },
    async delete(t, c, id) {
      return db.prepare('DELETE FROM rows WHERE t=? AND c=? AND id=?').run(t, c, id).changes > 0;
    },
    async list(t, c) {
      return db
        .prepare('SELECT v FROM rows WHERE t=? AND c=? ORDER BY id')
        .all(t, c)
        .map((r) => JSON.parse(r.v));
    },
    async page(t, c, n, a = '') {
      const rows = db
        .prepare('SELECT v FROM rows WHERE t=? AND c=? AND id>? ORDER BY id LIMIT ?')
        .all(t, c, a, n + 1)
        .map((r) => JSON.parse(r.v));
      return { items: rows.slice(0, n), next: rows.length > n ? rows[n - 1].id : undefined };
    },
    transaction(t, fn) {
      const work = tail.then(async () => {
        db.exec('BEGIN');
        try {
          const result = await fn(store);
          db.exec('COMMIT');
          return result;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      });
      tail = work.catch(() => {});
      return work;
    },
  };
  const sdk = {
    store,
    access: {
      async require(c, p) {
        if (!c.permissions?.includes(p)) throw Error('denied');
      },
    },
    audit: {
      async record(c, a, r, id, detail, tx) {
        if (rejectAudit) throw Error('audit failure');
        await tx.put(c.tenantId, 'audit', { id: detail.id, action: a, actor: c.actorId, detail });
      },
    },
  };
  return {
    store,
    service: createManagedTenantLifecycle(sdk, {
      regions: ['us-east-1'],
      readiness: async () => checks,
      ...policy,
    }),
    setChecks: (v) => {
      checks = v;
    },
    failAudit: () => {
      rejectAudit = true;
    },
    restoreAudit: () => {
      rejectAudit = false;
    },
    close: () => db.close(),
  };
}
const ctx = {
  tenantId: 'alpha',
  actorId: 'operator',
  permissions: [
    'tenant:lifecycle:read',
    'tenant:lifecycle:write',
    'capabilities:SAAS-019:provision',
    'tenant:setup:write',
  ],
};
const input = {
  name: 'North',
  region: 'us-east-1',
  operationKey: 'request-1',
  reason: 'initial setup',
};
const change = (revision, action) => ({
  revision,
  action,
  reason: 'operator review',
  operationKey: 'change-' + revision,
});
const run = (name, fn) =>
  test(name, async () => {
    const f = fixture();
    try {
      await fn(f);
    } finally {
      f.close();
    }
  });
const defaults = {
  quotas: [{ metric: 'api', period: 'monthly', limit: 100 }],
  entitlements: { workspace: true },
  ownerEmail: 'owner@example.invalid',
  ownerPermissions: ['projects:read', 'projects:write'],
  invitationSecret: randomBytes(32).toString('base64url'),
};
const ownerId = createHash('sha256').update(defaults.ownerEmail).digest('hex');
const invitationId = createHash('sha256').update(defaults.invitationSecret).digest('hex');
const withSetup = (name, fn, policy = {}) =>
  test(name, async () => {
    const f = fixture({ setup: async () => defaults, ...policy });
    try {
      await fn(f);
    } finally {
      f.close();
    }
  });
withSetup(
  '031 quotas, entitlement and zero usage initialized; custom quota and usage preserved',
  async (f) => {
    await f.store.put('alpha', 'quotas', { id: 'monthly:api', period: 'monthly', limit: 50 });
    await f.store.put('alpha', 'usage', { id: 'monthly:api', period: 'monthly', quantity: 7 });
    await f.service.provision(ctx, input);
    assert.equal((await f.store.get('alpha', 'quotas', 'monthly:api')).limit, 50);
    assert.equal((await f.store.get('alpha', 'usage', 'monthly:api')).quantity, 7);
    assert.equal((await f.store.get('alpha', 'entitlements', 'workspace')).enabled, true);
    await f.service.provision({ ...ctx, tenantId: 'beta' }, { ...input, operationKey: 'beta' });
    assert.equal((await f.store.get('beta', 'quotas', 'monthly:api')).limit, 100);
    assert.equal((await f.store.get('beta', 'usage', 'monthly:api')).quantity, 0);
  },
);
withSetup(
  '032 exact tenant owner invitation schema and credential not persisted in plaintext',
  async (f) => {
    await f.service.provision(ctx, input);
    const invite = await f.store.get('alpha', 'invitations', invitationId);
    assert.equal(invite.email, defaults.ownerEmail);
    assert.deepEqual(invite.roles, ['tenant-owner']);
    assert.equal(invite.invitedBy, ctx.actorId);
    assert.equal(await f.store.get('beta', 'invitations', invitationId), undefined);
    assert.deepEqual(
      (await f.store.get('alpha', 'roles', 'tenant-owner')).permissions,
      defaults.ownerPermissions,
    );
    assert.equal((await f.store.get('alpha', 'tenant-setup', 'initial')).ownerId, ownerId);
    for (const collection of [
      'invitations',
      'tenant-setup',
      'tenant-provision-requests',
      'audit',
      'tenant-lifecycle-history',
    ])
      assert.ok(
        !JSON.stringify(await f.store.list('alpha', collection)).includes(
          defaults.invitationSecret,
        ),
      );
  },
);
withSetup(
  '033 concurrent setup, exact replay, conflicting owner and role escalation rejected',
  async (f) => {
    await Promise.all([f.service.provision(ctx, input), f.service.provision(ctx, input)]);
    assert.equal((await f.store.list('alpha', 'invitations')).length, 1);
    assert.equal((await f.store.list('alpha', 'roles')).length, 1);
    assert.equal(
      (await f.store.transaction('alpha', (tx) => initializeTenantSetup(tx, ctx, defaults)))
        .replayed,
      true,
    );
    await assert.rejects(
      f.store.transaction('alpha', (tx) =>
        initializeTenantSetup(tx, ctx, { ...defaults, ownerEmail: 'other@example.invalid' }),
      ),
      /different inputs/,
    );
    await assert.rejects(
      f.service.provision(
        {
          ...ctx,
          tenantId: 'beta',
          permissions: ctx.permissions.filter((p) => p !== 'tenant:setup:write'),
        },
        input,
      ),
      /denied/,
    );
    await assert.rejects(
      f.store.transaction('beta', (tx) =>
        initializeTenantSetup(
          tx,
          { ...ctx, tenantId: 'beta' },
          { ...defaults, ownerPermissions: ['*'] },
        ),
      ),
      /Invalid owner grant/,
    );
  },
);
withSetup(
  '021 partial setup failure rolls back all local records and is recoverable on exact retry',
  async (f) => {
    f.failAudit();
    await assert.rejects(f.service.provision(ctx, input), /audit failure/);
    for (const c of [
      'tenant-profile',
      'tenant-setup',
      'roles',
      'invitations',
      'quotas',
      'usage',
      'entitlements',
      'tenant-provision-requests',
      'tenant-lifecycle-history',
    ])
      assert.equal((await f.store.list('alpha', c)).length, 0, c);
    f.restoreAudit();
    assert.equal((await f.service.provision(ctx, input)).status, 'active');
  },
);
withSetup(
  '022 readiness times out and never commits after late completion',
  async (f) => {
    await assert.rejects(f.service.provision(ctx, input), (e) => e.code === 'TIMEOUT');
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(await f.store.get('alpha', 'tenant-profile', 'profile'), undefined);
  },
  {
    readinessTimeoutMs: 10,
    readiness: async () => {
      await new Promise((r) => setTimeout(r, 30));
      return { identity: true, entitlement: true, runtime: true };
    },
  },
);
withSetup(
  '026 reactivation requires fresh host checks and current persisted setup; accepted owner satisfies gate',
  async (f) => {
    await f.service.provision(ctx, input);
    await f.service.transition(ctx, change(1, 'suspend'));
    await f.store.delete('alpha', 'invitations', invitationId);
    await assert.rejects(
      f.service.transition(ctx, change(2, 'activate')),
      /Owner bootstrap unavailable/,
    );
    await f.store.put('alpha', 'users', { id: ownerId, verified: true, roles: ['tenant-owner'] });
    await f.store.delete('alpha', 'entitlements', 'workspace');
    await assert.rejects(
      f.service.transition(ctx, change(2, 'activate')),
      /Entitlement setup incomplete/,
    );
    await f.store.put('alpha', 'entitlements', { id: 'workspace', enabled: true });
    assert.equal((await f.service.transition(ctx, change(2, 'activate'))).status, 'active');
  },
);
