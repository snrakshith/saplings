import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createManagedTenantLifecycle } from '../packages/sdk/src/tenancy/managed-lifecycle.ts';
function fixture() {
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
    }),
    setChecks: (v) => {
      checks = v;
    },
    failAudit: () => {
      rejectAudit = true;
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
run('015 durable request identity and conflicting digest', async (f) => {
  const first = await f.service.provision(ctx, input);
  assert.deepEqual(await f.service.provision(ctx, input), first);
  assert.match(
    (await f.store.get('alpha', 'tenant-provision-requests', 'request-1')).inputDigest,
    /^[a-f0-9]{64}$/,
  );
  await assert.rejects(f.service.provision(ctx, { ...input, name: 'Other' }), /key conflict/);
  await assert.rejects(f.service.provision({ ...ctx, actorId: 'other' }, input), /key conflict/);
});
run('016 actor target and operation audit committed atomically', async (f) => {
  await f.service.provision(ctx, input);
  const r = await f.store.get('alpha', 'audit', '0000000000000001');
  assert.equal(r.actor, 'operator');
  assert.equal(r.detail.operationKey, 'request-1');
  assert.equal(r.action, 'tenant.lifecycle.provision');
});
run('021 local failure rolls back profile request and evidence', async (f) => {
  f.failAudit();
  await assert.rejects(f.service.provision(ctx, input), /audit failure/);
  assert.equal(await f.store.get('alpha', 'tenant-profile', 'profile'), undefined);
  assert.equal(await f.store.get('alpha', 'tenant-provision-requests', 'request-1'), undefined);
  assert.deepEqual((await f.service.history(ctx)).items, []);
});
run('022 all three host checks must pass', async (f) => {
  for (const check of ['identity', 'entitlement', 'runtime']) {
    f.setChecks({ identity: true, entitlement: true, runtime: true, [check]: false });
    await assert.rejects(f.service.provision(ctx, input), /readiness/);
  }
  assert.equal(await f.store.get('alpha', 'tenant-profile', 'profile'), undefined);
});
run('026 reactivation requires correct revision and fresh checks', async (f) => {
  await f.service.provision(ctx, input);
  await f.service.transition(ctx, change(1, 'suspend'));
  f.setChecks({ identity: true, entitlement: false, runtime: true });
  await assert.rejects(f.service.transition(ctx, change(2, 'activate')), /readiness/);
  f.setChecks({ identity: true, entitlement: true, runtime: true });
  await assert.rejects(f.service.transition(ctx, change(1, 'activate')), /revision/);
  assert.equal((await f.service.transition(ctx, change(2, 'activate'))).status, 'active');
});
run('027 reason bounded and stored with transition', async (f) => {
  await f.service.provision(ctx, input);
  await assert.rejects(
    f.service.transition(ctx, { ...change(1, 'suspend'), reason: 'x'.repeat(501) }),
    /reason/,
  );
  await f.service.transition(ctx, change(1, 'suspend'));
  assert.equal((await f.service.history(ctx)).items[1].reason, 'operator review');
});
run('028 bounded scoped history pagination', async (f) => {
  await f.service.provision(ctx, input);
  for (let i = 1; i <= 51; i++)
    await f.service.transition(ctx, change(i, i % 2 ? 'suspend' : 'activate'));
  const first = await f.service.history(ctx);
  assert.equal(first.items.length, 50);
  const second = await f.service.history(ctx, first.next);
  assert.equal(second.items.length, 2);
  assert.equal(second.items[0].revision, 51);
  assert.deepEqual((await f.service.history({ ...ctx, tenantId: 'beta' })).items, []);
  await assert.rejects(f.service.history(ctx, 'bad'), /cursor/);
});
run('030 host region allowlist', async (f) => {
  await assert.rejects(
    f.service.provision(ctx, { ...input, region: 'eu-west-1' }),
    /not supported/,
  );
  assert.equal((await f.service.provision(ctx, input)).region, 'us-east-1');
});
run('concurrent provision and transition are revision fenced', async (f) => {
  const [a, b] = await Promise.all([
    f.service.provision(ctx, input),
    f.service.provision(ctx, input),
  ]);
  assert.deepEqual(a, b);
  const results = await Promise.allSettled([
    f.service.transition(ctx, change(1, 'suspend')),
    f.service.transition(ctx, change(1, 'suspend')),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
});
run('permission and impersonation denied', async (f) => {
  await assert.rejects(f.service.provision({ ...ctx, permissions: [] }, input), /denied/);
  await assert.rejects(
    f.service.provision({ ...ctx, impersonatorId: 'support' }, input),
    /Support sessions/,
  );
});
