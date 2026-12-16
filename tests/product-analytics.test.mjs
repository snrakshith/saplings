import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createEngine } from '../packages/sdk/src/miner/engine.ts';
import {
  cleanProductEvent,
  createProductAnalytics,
  productSchemas,
  registerProductSchemas,
} from '../packages/sdk/src/miner/product-analytics.ts';
import { seedProductAnalytics } from '../platforms/podium/tests/fixtures/product-analytics.mjs';
const day = 86400000,
  anchor = Date.parse('2026-12-05T00:00:00.000Z');
const actor = {
  tenantId: 'fixture-alpha',
  projectId: 'alpha',
  environment: 'development',
  subject: 'u:owner',
  consent: true,
  permissions: ['miner:read', 'miner:admin'],
};
const event = (
  id = 'e1',
  kind = 'active',
  at = anchor - day + 3600000,
  properties = { channel: 'web' },
) => ({ id, name: 'product.' + kind + '.v1', at: new Date(at).toISOString(), properties });
const dashboard = (id = 'dash', widgets = ['dau', 'activation']) => ({
  id,
  name: 'Product KPIs',
  widgets,
});
function sqlite() {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE records(tenant TEXT,collection TEXT,id TEXT,record TEXT,PRIMARY KEY(tenant,collection,id)) STRICT',
  );
  const records = {
    async get(t, c, id) {
      const r = db
        .prepare('SELECT record FROM records WHERE tenant=? AND collection=? AND id=?')
        .get(t, c, id);
      return r ? JSON.parse(r.record) : undefined;
    },
    async put(t, c, r) {
      db.prepare(
        'INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(tenant,collection,id) DO UPDATE SET record=excluded.record',
      ).run(t, c, r.id, JSON.stringify(r));
    },
    async list(t, c) {
      return db
        .prepare('SELECT record FROM records WHERE tenant=? AND collection=?')
        .all(t, c)
        .map((r) => JSON.parse(r.record));
    },
    async delete(t, c, id) {
      return !!db
        .prepare('DELETE FROM records WHERE tenant=? AND collection=? AND id=?')
        .run(t, c, id).changes;
    },
  };
  let queue = Promise.resolve();
  const store = {
    ...records,
    async page(t, c, limit, after = '') {
      const rows = db
        .prepare(
          'SELECT id,record FROM records WHERE tenant=? AND collection=? AND id>? ORDER BY id LIMIT ?',
        )
        .all(t, c, after, limit + 1);
      return {
        items: rows.slice(0, limit).map((r) => JSON.parse(r.record)),
        next: rows.length > limit ? rows[limit - 1].id : undefined,
      };
    },
    transaction(t, run) {
      const p = queue.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const r = await run(records);
          db.exec('COMMIT');
          return r;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      });
      queue = p.catch(() => {});
      return p;
    },
  };
  return { db, store };
}
async function fixture(run) {
  const { db, store } = sqlite();
  try {
    const engine = createEngine(store, registerProductSchemas({}), 90, () => anchor);
    const product = createProductAnalytics(store, engine, () => anchor);
    await run(product, engine, store);
  } finally {
    db.close();
  }
}
test('007 taxonomy is immutable, versioned and channel-only', () => {
  assert.deepEqual(Object.keys(productSchemas), [
    'product.signup.v1',
    'product.active.v1',
    'product.activated.v1',
  ]);
  assert.ok(Object.isFrozen(productSchemas['product.active.v1']));
  assert.throws(() => cleanProductEvent(event('x', 'unknown')), /Unregistered/);
});
test('008 schema registration rejects incompatible overrides and invalid payload', () =>
  fixture(async (p) => {
    assert.throws(
      () => registerProductSchemas({ 'product.active.v1': { channel: 'number' } }),
      /Incompatible/,
    );
    assert.deepEqual(
      await p.ingest(actor, [event('x', 'active', anchor - day, { channel: 'private-text' })]),
      { accepted: 0, duplicates: 0, rejected: [{ index: 0, status: 400, retryable: false }] },
    );
  }));
test('010 seed deterministic, fixture scoped, repeatable', () =>
  fixture(async (p, e) => {
    await assert.rejects(
      seedProductAnalytics(p, { ...actor, tenantId: 'real' }, anchor),
      /Fixture/,
    );
    const a = await seedProductAnalytics(p, actor, anchor),
      b = await seedProductAnalytics(p, actor, anchor);
    assert.equal(
      a.reduce((n, x) => n + x.accepted, 0),
      8,
    );
    assert.equal(
      b.reduce((n, x) => n + x.duplicates, 0),
      8,
    );
    assert.equal((await e.events(actor, { from: anchor - 5 * day, to: anchor })).length, 8);
  }));
test('011 canonical Miner deduplication and conflict: concurrent ingest counts once', () =>
  fixture(async (p, e) => {
    const [a, b] = await Promise.all([p.ingest(actor, [event()]), p.ingest(actor, [event()])]);
    assert.equal(a.accepted + b.accepted, 1);
    assert.equal(a.duplicates + b.duplicates, 1);
    assert.equal((await p.ingest(actor, [event('e1', 'signup')])).rejected[0].status, 409);
    assert.equal((await e.events(actor, { from: anchor - 2 * day, to: anchor })).length, 1);
  }));
test('012 size budgets reject excessive batch and property bytes', () =>
  fixture(async (p) => {
    await assert.rejects(p.ingest(actor, Array(101).fill(event())), (e) => e.status === 413);
    await assert.rejects(
      p.ingest(
        actor,
        Array(20).fill(event('x', 'active', anchor - day, { text: 'x'.repeat(4000) })),
      ),
      (e) => e.status === 413,
    );
    const result = await p.ingest(actor, [
      event('a', 'active', anchor - day, { email: 'x'.repeat(5000) }),
    ]);
    assert.equal(result.rejected[0].status, 413);
  }));
test('013 disallowed PII properties removed before persistence, no consent denied', () =>
  fixture(async (p, e) => {
    await assert.rejects(
      p.ingest({ ...actor, consent: false }, [event()]),
      (x) => x.status === 403,
    );
    await p.ingest(actor, [
      event('a', 'active', anchor - day, {
        channel: 'web',
        email: 'private@example.org',
        password: 'secret',
      }),
    ]);
    assert.deepEqual(
      (await e.events(actor, { from: anchor - 2 * day, to: anchor }))[0].properties,
      { channel: 'web' },
    );
  }));
test('014 failure diagnostics are sanitized and distinguish retryable failures', () =>
  fixture(async (p, e, s) => {
    const unavailable = createProductAnalytics(
      s,
      {
        ...e,
        track: async () => {
          throw Error('secret-provider-token');
        },
      },
      () => anchor,
    );
    const r = await unavailable.ingest(actor, [event(), event('x', 'unknown')]);
    assert.deepEqual(r.rejected, [
      { index: 0, status: 503, retryable: true },
      { index: 1, status: 400, retryable: false },
    ]);
    assert.ok(!JSON.stringify(r).includes('secret'));
  }));
test('016 owner/project/environment/tenant dashboard CRUD and page scope', () =>
  fixture(async (p) => {
    await p.createDashboard(actor, dashboard());
    assert.equal((await p.getDashboard(actor, 'dash')).owner, actor.subject);
    for (const foreign of [
      { subject: 'u:other' },
      { projectId: 'beta' },
      { tenantId: 'fixture-beta' },
      { environment: 'staging' },
    ]) {
      assert.equal((await p.listDashboards({ ...actor, ...foreign })).items.length, 0);
      await assert.rejects(
        p.getDashboard({ ...actor, ...foreign }, 'dash'),
        (e) => e.status === 404,
      );
    }
    await p.updateDashboard(actor, { ...dashboard(), name: 'Updated' }, 1);
    assert.equal((await p.getDashboard(actor, 'dash')).name, 'Updated');
    await p.deleteDashboard(actor, 'dash', 2);
    assert.equal((await p.listDashboards(actor)).items.length, 0);
  }));
test('017 dashboard revision fences all mutations', () =>
  fixture(async (p) => {
    const r = await p.createDashboard(actor, dashboard());
    assert.equal(r.revision, 1);
    assert.equal((await p.updateDashboard(actor, dashboard(), 1)).revision, 2);
    await assert.rejects(p.deleteDashboard(actor, 'dash', 1), (e) => e.status === 409);
    await assert.rejects(p.updateDashboard(actor, dashboard(), 1), (e) => e.status === 409);
  }));
test('018 approved widgets only and strict dashboard metadata', () =>
  fixture(async (p) => {
    for (const w of [[], ['raw-subjects'], ['dau', 'dau']])
      await assert.rejects(p.createDashboard(actor, dashboard('bad', w)), /metadata/);
    assert.equal(
      (
        await p.createDashboard(
          actor,
          dashboard('ok', ['dau', 'wau', 'mau', 'activation', 'volume']),
        )
      ).widgets.length,
      5,
    );
  }));
test('020 daily active unique subject count and half-open UTC window', () =>
  fixture(async (p) => {
    await seedProductAnalytics(p, actor, anchor);
    await p.ingest({ ...actor, subject: 'u:fixture-0' }, [event('repeat')]);
    await p.ingest({ ...actor, subject: 'u:outside' }, [event('outside', 'active', anchor)]);
    const m = await p.metrics(actor, { from: anchor - 30 * day, to: anchor });
    assert.equal(m.dau, 3);
    assert.equal(m.daily.at(-1).active, 3);
    assert.equal(m.completeWindows.dau, true);
  }));
test('021 WAU/MAU distinct subjects including dedup across days', () =>
  fixture(async (p) => {
    await seedProductAnalytics(p, actor, anchor);
    await p.ingest({ ...actor, subject: 'u:week' }, [event('week', 'active', anchor - 5 * day)]);
    await p.ingest({ ...actor, subject: 'u:month' }, [event('month', 'active', anchor - 20 * day)]);
    await p.ingest({ ...actor, subject: 'u:week' }, [event('week2', 'active', anchor - 2 * day)]);
    const m = await p.metrics(actor, { from: anchor - 30 * day, to: anchor });
    assert.deepEqual([m.dau, m.wau, m.mau], [3, 4, 5]);
    assert.equal(
      (await p.metrics(actor, { from: anchor - day, to: anchor })).completeWindows.mau,
      false,
    );
  }));
test('022 activation requires signup before first value; denominator explicit', () =>
  fixture(async (p) => {
    await seedProductAnalytics(p, actor, anchor);
    await p.ingest({ ...actor, subject: 'u:before' }, [
      event('before1', 'activated', anchor - 4 * day),
      event('before2', 'signup', anchor - 3 * day),
    ]);
    const m = await p.metrics(actor, { from: anchor - 5 * day, to: anchor });
    assert.deepEqual(m.activation, { signups: 4, activated: 2, rate: 0.5 });
    assert.equal(
      (await p.metrics(actor, { from: anchor - 30 * day, to: anchor - 20 * day })).activation.rate,
      null,
    );
  }));
test('026 volume fills missing UTC days and excludes unknown event types', () =>
  fixture(async (p) => {
    await seedProductAnalytics(p, actor, anchor);
    const m = await p.metrics(actor, { from: anchor - 5 * day, to: anchor });
    assert.deepEqual(
      m.daily.map((x) => x.volume),
      [0, 0, 3, 2, 3],
    );
    assert.deepEqual(
      m.daily.map((x) => x.date),
      ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
    );
  }));
test('047 concurrent stale dashboard updates have exactly one winner', () =>
  fixture(async (p) => {
    await p.createDashboard(actor, dashboard());
    const result = await Promise.allSettled([
      p.updateDashboard(actor, { ...dashboard(), name: 'A' }, 1),
      p.updateDashboard(actor, { ...dashboard(), name: 'B' }, 1),
    ]);
    assert.equal(result.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(result.find((x) => x.status === 'rejected').reason.status, 409);
    assert.equal((await p.getDashboard(actor, 'dash')).revision, 2);
  }));
test('extra: aggregate permission and tenant/environment fences', () =>
  fixture(async (p) => {
    await seedProductAnalytics(p, actor, anchor);
    const range = { from: anchor - day, to: anchor };
    await assert.rejects(p.metrics({ ...actor, permissions: [] }, range), (e) => e.status === 403);
    await assert.rejects(
      p.createDashboard({ ...actor, permissions: ['miner:read'] }, dashboard()),
      (e) => e.status === 403,
    );
    for (const foreign of [
      { tenantId: 'fixture-beta' },
      { projectId: 'beta' },
      { environment: 'production' },
    ])
      assert.equal((await p.metrics({ ...actor, ...foreign }, range)).dau, 0);
    await assert.rejects(p.metrics(actor, { from: anchor - day, to: anchor + day }), /retained/);
  }));
