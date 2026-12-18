import { test } from 'vitest';
import assert from 'node:assert/strict';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { DrizzleStore } from '../../packages/adapters/dist/database/drizzle.js';
import { createSapling } from '../../packages/sdk/dist/index.js';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
test('live PostgreSQL: non-owner RLS, scoped transactions, immutable audit, atomic quotas', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required; use disposable DB');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const store = new DrizzleStore(drizzle(pool));
  const a = randomUUID(),
    b = randomUUID();
  try {
    await store.put(a, 'projects', { id: 'p', name: 'private' });
    assert.equal(await store.get(b, 'projects', 'p'), undefined);
    assert.equal(
      (await pool.query('SELECT * FROM sapling_records WHERE tenant_id=$1', [a])).rowCount,
      0,
    );
    await assert.rejects(() => store.transaction(a, (tx) => tx.get(b, 'projects', 'p')));
    await store.put(a, 'audit', { id: 'a' });
    await assert.rejects(() => store.put(a, 'audit', { id: 'a', changed: true }));
    await assert.rejects(() =>
      store.transaction(a, async () => {
        throw Error('rollback');
      }),
    );
    const s = createSapling({
      app: { id: 'integration', environment: 'test' },
      providers: { store },
    });
    const c = { tenantId: a, actorId: 'admin', permissions: ['*'] };
    await s.billing.setQuota(c, 'api', 3);
    const r = await Promise.allSettled(Array.from({ length: 8 }, () => s.billing.meter(c, 'api')));
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 3);
  } finally {
    await pool.end();
  }
});
test('live PostgreSQL: role health, rollback, cursor and lease fencing', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const store = new DrizzleStore(drizzle(pool)),
    a = randomUUID();
  const ctx = { tenantId: a, actorId: 'worker', permissions: ['*'] };
  try {
    await store.health();
    await assert.rejects(() =>
      store.transaction(a, async (tx) => {
        await tx.put(a, 'projects', { id: 'rollback' });
        throw Error('rollback');
      }),
    );
    assert.equal(await store.get(a, 'projects', 'rollback'), undefined);
    for (let n = 0; n < 5; n++) await store.put(a, 'projects', { id: `p${n}`, name: `test ${n}` });
    const p = await store.page(a, 'projects', 2);
    assert.equal(p.items.length, 2);
    assert.ok(p.next);
    assert.equal((await store.page(a, 'projects', 2, p.next)).items[0].id, 'p2');
    assert.equal((await store.search(a, 'projects', 'test', ['name'], 3)).length, 3);
    const s = createSapling({
      app: { id: 'integration', environment: 'test' },
      providers: { store },
    });
    const w = s.automation;
    await w.enqueue(ctx, { type: 'report.generate', idempotencyKey: 'once' });
    const claims = await Promise.all([w.claim(ctx, 1000), w.claim(ctx, 1000)]);
    assert.equal(claims.filter(Boolean).length, 1);
    await new Promise((r) => setTimeout(r, 1100));
    const next = await w.claim(ctx);
    assert.ok(next);
    await assert.rejects(() => w.finish(ctx, claims.find(Boolean), true), { code: 'CONFLICT' });
    await w.finish(ctx, next, true);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('sapling.tenant_id',$1,true)", [a]);
      await assert.rejects(() =>
        client.query(
          'INSERT INTO sapling_records(tenant_id,collection,id,body) VALUES($1,$2,$3,$4)',
          [a, 'projects', 'bad', { id: 'different' }],
        ),
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
});

test('live PostgreSQL: retained transaction handles cannot access pooled connections', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const store = new DrizzleStore(drizzle(pool));
  let retained;
  const tenant = randomUUID();
  try {
    await store.transaction(tenant, async (tx) => {
      retained = tx;
      await tx.put(tenant, 'projects', { id: 'retained' });
    });
    await assert.rejects(retained.get(tenant, 'projects', 'retained'), /closed/);
    await assert.rejects(retained.put(tenant, 'projects', { id: 'bad' }), /closed/);
  } finally {
    await pool.end();
  }
});

import { transactionalHttpOperation, TransactionalEventConsumer } from '@saplings/sdk';
import { MemoryEventJournal, RealtimeHub } from '@saplings/sdk/realtime';
test('live PostgreSQL: transactional mutation replay and durable consumer commit', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }),
    store = new DrizzleStore(drizzle(pool)),
    tenantId = randomUUID(),
    ctx = { tenantId, actorId: 'worker' },
    principal = { tenantId, userId: 'worker' },
    journal = new MemoryEventJournal(),
    hub = new RealtimeHub({ authenticate: () => principal, authorize: () => true, journal });
  try {
    let calls = 0;
    const request = {
      operation: 'project:create',
      method: 'POST',
      key: 'stable',
      input: { name: 'example' },
    };
    const handler = async (tx) => {
      calls++;
      await tx.put(tenantId, 'projects', { id: 'p', name: 'example' });
      return { status: 201, body: { id: 'p' } };
    };
    const results = await Promise.all(
      Array.from({ length: 5 }, () => transactionalHttpOperation(store, ctx, request, handler)),
    );
    assert.equal(calls, 1);
    assert.equal(results.filter((r) => !r.replayed).length, 1);
    await hub.publish(principal, 'updates', 1);
    const consumer = new TransactionalEventConsumer(store, journal);
    await assert.rejects(
      consumer.process(ctx, 'updates', 'worker', async (tx, e) => {
        await tx.put(tenantId, 'effects', { id: e.id });
        throw Error('rollback');
      }),
    );
    assert.equal((await store.list(tenantId, 'effects')).length, 0);
    const r = await consumer.process(ctx, 'updates', 'worker', async (tx, e) =>
      tx.put(tenantId, 'effects', { id: e.id }),
    );
    assert.equal(r.processed, 1);
    assert.equal((await consumer.process(ctx, 'updates', 'worker', async () => {})).processed, 0);
  } finally {
    await hub.close();
    await pool.end();
  }
});

test('live PostgreSQL: indexed public text search remains tenant scoped and excludes deleted records', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }),
    s = new DrizzleStore(drizzle(pool)),
    a = randomUUID(),
    b = randomUUID();
  try {
    await s.put(a, 'projects', { id: '1', name: 'blue ocean' });
    await s.put(a, 'projects', {
      id: '2',
      name: 'blue ocean',
      deletedAt: new Date().toISOString(),
    });
    await s.put(b, 'projects', { id: '3', name: 'blue ocean' });
    assert.deepEqual(
      (await s.fullTextSearch(a, 'projects', 'blue ocean')).map((r) => r.id),
      ['1'],
    );
    assert.equal((await s.fullTextSearch(a, 'projects', 'unmatched')).length, 0);
  } finally {
    await pool.end();
  }
});

test('live PostgreSQL: offboarding fences resource access and durable job admission across SDK instances', async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw Error('TEST_DATABASE_URL required');
  const firstPool = new pg.Pool({ connectionString });
  const secondPool = new pg.Pool({ connectionString });
  const store = new DrizzleStore(drizzle(firstPool));
  const first = createSapling({
    app: { id: 'tenant-freeze-first', environment: 'test' },
    providers: { store },
  });
  const second = createSapling({
    app: { id: 'tenant-freeze-second', environment: 'test' },
    providers: { store: new DrizzleStore(drizzle(secondPool)) },
  });
  const tenant = { tenantId: randomUUID(), actorId: 'service', permissions: ['*'] };
  const otherTenant = { ...tenant, tenantId: randomUUID() };

  try {
    const project = await first.projects.create(tenant, { name: 'Original' });
    const job = await first.automation.enqueue(tenant, { type: 'report.generate' });
    const event = await first.automation.outbox(tenant, { type: 'project.updated', payload: {} });
    await store.put(tenant.tenantId, 'tenant-profile', { id: 'profile', status: 'offboarding' });

    await assert.rejects(second.projects.create(tenant, { name: 'Paused' }), {
      code: 'TENANT_FROZEN',
    });
    await assert.rejects(second.projects.update(tenant, project.id, { name: 'Paused' }), {
      code: 'TENANT_FROZEN',
    });
    await assert.rejects(second.projects.delete(tenant, project.id), { code: 'TENANT_FROZEN' });
    await assert.rejects(second.automation.enqueue(tenant, { type: 'report.generate' }), {
      code: 'TENANT_FROZEN',
    });
    await assert.rejects(
      second.automation.outbox(tenant, { type: 'project.updated', payload: {} }),
      {
        code: 'TENANT_FROZEN',
      },
    );
    assert.equal(await second.automation.claim(tenant), undefined);
    assert.equal(await second.worker.relay(tenant), 0);
    assert.equal((await store.get(tenant.tenantId, 'outbox', event.id)).status, 'pending');
    assert.equal((await store.get(tenant.tenantId, 'durable-jobs', job.id)).status, 'queued');
    // Frozen tenants cannot read through the SDK, but their persisted data must remain intact.
    for (const sdk of [first, second]) {
      await assert.rejects(sdk.projects.get(tenant, project.id), {
        code: 'TENANT_FROZEN',
        statusCode: 403,
      });
      await assert.rejects(sdk.projects.list(tenant), {
        code: 'TENANT_FROZEN',
        statusCode: 403,
      });
    }
    assert.equal((await store.get(tenant.tenantId, 'projects', project.id)).name, 'Original');

    const otherProject = await second.projects.create(otherTenant, { name: 'Active' });
    assert.equal(otherProject.name, 'Active');
    assert.equal((await second.projects.get(otherTenant, otherProject.id)).name, 'Active');
    await store.put(tenant.tenantId, 'tenant-profile', { id: 'profile', status: 'active' });
    assert.equal((await first.projects.get(tenant, project.id)).name, 'Original');
    assert.equal((await second.projects.get(tenant, project.id)).name, 'Original');
    assert.equal((await second.automation.claim(tenant)).id, job.id);
    assert.equal(await second.worker.relay(tenant), 1);
  } finally {
    await Promise.all([firstPool.end(), secondPool.end()]);
  }
});

test('live PostgreSQL: approvals and indexed Miner queries preserve tenant boundaries', async () => {
  const { createRemoteConfig } = await import('@saplings/uikit/remote-config');
  const { createMiner } = await import('../../packages/sdk/dist/miner/index.js');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const store = new DrizzleStore(drizzle(pool));
  const scope = { projectId: 'integration', environment: 'production', tenantId: randomUUID() };
  const actor = { ...scope, actorId: 'author', permissions: ['config:edit', 'config:review'] };
  try {
    const remote = createRemoteConfig({
      store,
      publicTenantId: 'unused',
      definitions: { workspace: { audience: 'signed-in', validate: () => true } },
    });
    await remote.saveDraft(actor, 'workspace', { message: 'ready' }, 0);
    await remote.submit(actor, 'workspace', 1);
    await remote.approve({ ...actor, actorId: 'reviewer' }, 'workspace', 1);
    assert.deepEqual((await remote.read(scope, 'workspace', 'signed-in')).value, {
      message: 'ready',
    });
    const other = { ...scope, tenantId: randomUUID() };
    assert.equal(await remote.read(other, 'workspace', 'signed-in'), undefined);
    const now = Date.now();
    const miner = createMiner({ store, schemas: { viewed: {} }, now: () => now });
    const analyst = { ...scope, subject: 'u:member', consent: true, permissions: ['miner:read'] };
    const submissions = await Promise.all(
      Array.from({ length: 6 }, () => miner.track(analyst, { id: 'same', name: 'viewed' })),
    );
    assert.equal(submissions.filter(({ duplicate }) => !duplicate).length, 1);
    const range = { from: now - 1000, to: now + 1000 };
    const report = { id: 'daily', type: 'trend', event: 'viewed' };
    assert.equal((await miner.report(analyst, range, report)).total, 1);
    assert.equal((await miner.report({ ...analyst, ...other }, range, report)).total, 0);
  } finally {
    await pool.end();
  }
});

test('live PostgreSQL: scoped reads do not wait for another transaction advisory lock', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 10 });
  const store = new DrizzleStore(drizzle(pool));
  const tenant = randomUUID();
  let unlock;
  let entered;
  const locked = new Promise((resolve) => {
    entered = resolve;
  });
  const release = new Promise((resolve) => {
    unlock = resolve;
  });
  await store.put(tenant, 'projects', { id: 'p', name: 'visible' });
  const transaction = store.transaction(tenant, async () => {
    entered();
    await release;
  });
  try {
    await locked;
    const reads = Promise.all(Array.from({ length: 50 }, () => store.get(tenant, 'projects', 'p')));
    const results = await Promise.race([
      reads,
      new Promise((_, reject) =>
        setTimeout(() => reject(Error('Reads blocked on advisory lock')), 3000),
      ),
    ]);
    assert.equal(results.length, 50);
    assert.ok(results.every((row) => row?.name === 'visible'));
  } finally {
    unlock();
    await transaction;
    await pool.end();
  }
});

test('live PostgreSQL: resource pages preserve tenant scope, filtering and chronological offsets', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const store = new DrizzleStore(drizzle(pool));
  const a = randomUUID();
  const b = randomUUID();
  try {
    for (const [tenant, id, day, kind] of [
      [a, 'z', '01', 'public'],
      [a, 'b', '02', 'private'],
      [a, 'a', '03', 'public'],
      [b, 'x', '01', 'public'],
    ]) {
      const createdAt = `2026-01-${day}T00:00:00.000Z`;
      await store.put(tenant, 'projects', { id, createdAt, updatedAt: createdAt, kind });
    }
    const first = await store.resourcePage(a, 'projects', 1);
    assert.equal(first.items[0].id, 'z');
    assert.equal((await store.resourcePage(a, 'projects', 1, first.next)).items[0].id, 'b');
    const sdk = createSapling({
      app: { id: 'resource-pages', environment: 'test' },
      providers: { store },
    });
    const ctx = { tenantId: a, actorId: 'admin', permissions: ['*'] };
    const result = await sdk.projects.list(ctx, {
      filter: { kind: 'public' },
      offset: 1,
      limit: 1,
    });
    assert.deepEqual(
      result.map((row) => row.id),
      ['a'],
    );
  } finally {
    await pool.end();
  }
});

import { applyGenerationPlan, createCatalog, loadSnapshot } from '../../packages/mcp/dist/index.js';
import { projectManagementPlan } from '../../packages/mcp/dist/generators/project-management.js';

test('live PostgreSQL: generated project runtime persists data across restarts and rejects other tenants', async () => {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw Error('TEST_DATABASE_URL required');
  const tenantId = randomUUID();
  const other = randomUUID();
  const options = {
    databaseUrl,
    authorization: {
      // Real Kingsman JWT verification is covered by the consolidation suite; this test
      // isolates the generated runtime's PostgreSQL and host membership contract.
      identity: {
        async verifyAccessToken(token, { audiences }) {
          assert.deepEqual(audiences, ['projects-api']);
          if (!['owner', 'viewer', 'other', 'rate-test'].includes(token))
            throw Error('Invalid token');
          return {
            sub: token,
            tenantId: token === 'other' ? other : tenantId,
            client_id: 'projects-web',
            sid: 'test-session',
            scope: 'projects:access',
          };
        },
      },
      tenantId,
      audience: 'projects-api',
      clientId: 'projects-web',
      requiredScope: 'projects:access',
      resolvePermissions: async ({ actorId }) =>
        actorId === 'viewer'
          ? ['projects:read', 'notifications:read']
          : ['projects:read', 'projects:write', 'notifications:read', 'notifications:write'],
    },
    planForTenant: async () => undefined,
  };
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-durable-scaffold-')));
  let runtime;
  let replica;
  let openDurableProjectRuntime;
  async function open() {
    runtime = await openDurableProjectRuntime(options);
    await new Promise((resolve) => runtime.server.listen(0, '127.0.0.1', resolve));
    return 'http://127.0.0.1:' + runtime.server.address().port;
  }
  const headers = { authorization: 'Bearer owner', 'content-type': 'application/json' };
  try {
    const target = join(directory, 'app');
    const plan = projectManagementPlan(createCatalog(loadSnapshot()), 'durable-generated-app');
    await applyGenerationPlan(plan, target);
    symlinkSync(join(root, 'node_modules'), join(target, 'node_modules'), 'junction');
    ({ openDurableProjectRuntime } = await import(
      pathToFileURL(join(target, 'backend/durable-runtime.mjs')).href
    ));
    let origin = await open();
    const ready = await fetch(origin + '/ready');
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), { status: 'ready' });
    const missingKey = await fetch(origin + '/api/projects', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Missing key' }),
    });
    assert.equal(missingKey.status, 400);
    replica = await openDurableProjectRuntime(options);
    await new Promise((resolve) => replica.server.listen(0, '127.0.0.1', resolve));
    const second = 'http://127.0.0.1:' + replica.server.address().port;
    const create = (base) =>
      fetch(base + '/api/projects', {
        method: 'POST',
        headers: { ...headers, 'idempotency-key': 'durable-project-create' },
        body: JSON.stringify({ name: 'Durable generated project' }),
      });
    const [created, concurrent] = await Promise.all([create(origin), create(second)]);
    assert.equal(created.status, 201);
    assert.equal(concurrent.status, 201);
    const project = await created.json();
    assert.deepEqual(await concurrent.json(), project);
    const rateHeaders = { authorization: 'Bearer rate-test' };
    for (let offset = 0; offset < 120; offset += 10) {
      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          fetch((i % 2 ? second : origin) + '/api/session', { headers: rateHeaders }),
        ),
      );
      for (const response of responses) {
        assert.equal(response.status, 200);
        await response.arrayBuffer();
      }
    }
    const limited = await fetch(second + '/api/session', { headers: rateHeaders });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    await limited.arrayBuffer();
    await replica.close();
    replica = undefined;
    const notification = await fetch(origin + '/api/notifications/test', {
      method: 'POST',
      headers,
    });
    assert.equal(notification.status, 202);
    const delivered = await notification.json();
    await Promise.all([runtime.close(), runtime.close()]);
    runtime = undefined;
    origin = await open();
    const result = await fetch(origin + '/api/projects/' + project.id, { headers });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).name, 'Durable generated project');
    const replay = await fetch(origin + '/api/projects', {
      method: 'POST',
      headers: { ...headers, 'idempotency-key': 'durable-project-create' },
      body: JSON.stringify({ name: 'Durable generated project' }),
    });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), project);
    assert.equal((await (await fetch(origin + '/api/projects', { headers })).json()).length, 1);
    const inbox = await fetch(origin + '/api/notifications', { headers });
    assert.equal(inbox.status, 200);
    assert.deepEqual(await inbox.json(), [
      { id: delivered.id, body: 'Project workspace notification' },
    ]);
    const viewer = { authorization: 'Bearer viewer', 'content-type': 'application/json' };
    assert.deepEqual(
      await (await fetch(origin + '/api/notifications', { headers: viewer })).json(),
      [],
    );
    assert.equal(
      (await fetch(origin + '/api/projects/' + project.id, { headers: viewer })).status,
      200,
    );
    assert.equal(
      (
        await fetch(origin + '/api/projects', {
          method: 'POST',
          headers: viewer,
          body: JSON.stringify({ name: 'Denied' }),
        })
      ).status,
      403,
    );
    const denied = await fetch(origin + '/api/projects/' + project.id, {
      headers: { authorization: 'Bearer other', 'x-tenant-id': tenantId },
    });
    assert.equal(denied.status, 401);
  } finally {
    try {
      await Promise.all([runtime?.close(), replica?.close()]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

test('live PostgreSQL: Miner replicas share scope data, cache mutation fences and scheduled occurrence fencing', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required; use disposable DB');
  const { createMiner } = await import('../../packages/sdk/dist/miner/index.js');
  const pools = [
    new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }),
    new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }),
  ];
  const day = 86400000;
  const to = Math.floor(Date.now() / day) * day;
  const range = { from: to - day, to };
  const scope = { tenantId: randomUUID(), projectId: 'load', environment: 'staging' };
  const actor = {
    ...scope,
    subject: 'u:admin',
    consent: true,
    permissions: ['miner:read', 'miner:admin'],
  };
  const instances = pools.map((pool) =>
    createMiner({
      store: new DrizzleStore(drizzle(pool)),
      schemas: { open: {} },
      minimumReportSubjects: 1,
    }),
  );
  const report = {
    id: 'activity',
    type: 'multi-trend',
    series: [{ event: 'open', measure: 'subjects' }],
  };
  try {
    await instances[0].saveReport(actor, report);
    for (let i = 0; i < 12; i++)
      await instances[i % 2].track(
        { ...actor, subject: 'u:' + i },
        { id: 'e' + i, name: 'open', at: new Date(range.from + i * 1000).toISOString() },
      );
    for (let wave = 0; wave < 4; wave++) {
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => instances[i % 2].report(actor, range, report)),
      );
      assert.ok(results.every((result) => result.points[0].values[0] === 12));
    }
    await instances[1].track(
      { ...actor, subject: 'u:late' },
      { id: 'late', name: 'open', at: new Date(range.from + 60000).toISOString() },
    );
    assert.equal((await instances[0].report(actor, range, report)).points[0].values[0], 13);
    assert.equal(
      (await instances[1].report({ ...actor, tenantId: randomUUID() }, range, report)).points[0]
        .values[0],
      0,
    );
    await instances[0].workspace.saveRule(
      actor,
      { id: 'sub', reportId: 'activity', kind: 'subscription', days: 1, everyHours: 24 },
      0,
    );
    await Promise.all(instances.map((miner) => miner.workspace.tick(scope, async () => actor)));
    const history = await instances[1].workspace.listSnapshots(actor, 'sub');
    assert.equal(history.length, 1);
    assert.equal(
      (await instances[0].workspace.readSubscription(actor, 'sub')).data.points[0].values[0],
      13,
    );
  } finally {
    await Promise.all(pools.map((pool) => pool.end()));
  }
}, 60000);

test('live PostgreSQL: append-only audit evidence rejects adapter and raw SQL mutation', async () => {
  if (!process.env.TEST_DATABASE_URL) throw Error('TEST_DATABASE_URL required');
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }),
    store = new DrizzleStore(drizzle(pool)),
    tenant = randomUUID();
  try {
    await store.put(tenant, 'audit-evidence', { id: 'evidence' });
    await assert.rejects(() =>
      store.put(tenant, 'audit-evidence', { id: 'evidence', modified: true }),
    );
    await assert.rejects(() => store.delete(tenant, 'audit-evidence', 'evidence'));
    const client = await pool.connect();
    try {
      for (const statement of [
        "UPDATE sapling_records SET body=body || '{\"changed\":true}'::jsonb WHERE collection='audit-evidence'",
        "DELETE FROM sapling_records WHERE collection='audit-evidence'",
      ]) {
        await client.query('BEGIN');
        await client.query("SELECT set_config('sapling.tenant_id',$1,true)", [tenant]);
        try {
          await assert.rejects(() => client.query(statement), /append-only/);
        } finally {
          await client.query('ROLLBACK');
        }
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
});
