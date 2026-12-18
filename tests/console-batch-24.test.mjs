import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { createReferralClaims } from '../packages/sdk/src/growth/index.ts';
import { createMiner } from '../packages/sdk/src/miner/index.ts';
import { createRemoteConfig } from '../packages/uikit/src/remote-config/index.ts';
import { seedCampaignAnalytics } from '../platforms/podium/tests/fixtures/campaign-analytics.mjs';

const day = 86400000,
  now = Date.parse('2026-12-05T00:00:00.000Z');
const actor = {
  tenantId: 'fixture-alpha',
  projectId: 'alpha',
  environment: 'development',
  subject: 'u:owner',
  consent: true,
  permissions: ['miner:read', 'miner:admin'],
};
const range = { from: now - 5 * day, to: now };
const author = {
  tenantId: actor.tenantId,
  projectId: actor.projectId,
  environment: 'development',
  actorId: 'author',
  permissions: ['config:read', 'config:edit', 'config:review'],
};
const reviewer = { ...author, actorId: 'reviewer' };
const target = { ...author, environment: 'production' };
const schema = {
  version: 1,
  namespace: 'private',
  owner: 'platform',
  fields: { enabled: { type: 'boolean', required: true } },
};
function sqlite() {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE records (tenant TEXT,collection TEXT,id TEXT,value TEXT,PRIMARY KEY(tenant,collection,id)) STRICT',
  );
  const records = {
    async get(t, c, id) {
      const row = db
        .prepare('SELECT value FROM records WHERE tenant=? AND collection=? AND id=?')
        .get(t, c, id);
      return row ? JSON.parse(row.value) : undefined;
    },
    async put(t, c, r) {
      db.prepare(
        'INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(tenant,collection,id) DO UPDATE SET value=excluded.value',
      ).run(t, c, r.id, JSON.stringify(r));
    },
    async list(t, c) {
      return db
        .prepare('SELECT value FROM records WHERE tenant=? AND collection=?')
        .all(t, c)
        .map((r) => JSON.parse(r.value));
    },
    async delete(t, c, id) {
      return Boolean(
        db.prepare('DELETE FROM records WHERE tenant=? AND collection=? AND id=?').run(t, c, id)
          .changes,
      );
    },
  };
  let queue = Promise.resolve();
  return {
    db,
    store: {
      ...records,
      async page(t, c, limit, after = '') {
        const rows = db
          .prepare(
            'SELECT id,value FROM records WHERE tenant=? AND collection=? AND id>? ORDER BY id LIMIT ?',
          )
          .all(t, c, after, limit + 1);
        return {
          items: rows.slice(0, limit).map((r) => JSON.parse(r.value)),
          next: rows.length > limit ? rows[limit - 1].id : undefined,
        };
      },
      transaction(_t, run) {
        const next = queue.then(async () => {
          db.exec('BEGIN IMMEDIATE');
          try {
            const result = await run(records);
            db.exec('COMMIT');
            return result;
          } catch (e) {
            db.exec('ROLLBACK');
            throw e;
          }
        });
        queue = next.catch(() => {});
        return next;
      },
    },
  };
}
async function fixture(run) {
  const { db, store } = sqlite();
  try {
    await run(store);
  } finally {
    db.close();
  }
}
function miner(store) {
  return createMiner({ store, schemas: {}, productAnalytics: true, now: () => now });
}
function config(store, s = schema) {
  return createRemoteConfig({
    store,
    publicTenantId: 'public-alpha',
    definitions: { flag: { audience: 'signed-in', schema: s, validate: () => true } },
    now: () => now,
  });
}
async function publish(c, a, value, expected = 0) {
  const d = await c.saveDraft(a, 'flag', value, expected);
  await c.submit(a, 'flag', d.number);
  return c.approve({ ...a, actorId: 'reviewer' }, 'flag', d.number);
}
test('IDP-07-040 transactional canonical referral claims deny self, duplicate and excessive redemption', () =>
  fixture(async (store) => {
    const claim = createReferralClaims(store, 2, () => now);
    const input = { referrer: 'owner', referred: 'first', expiresAt: now + day, consented: true };
    await assert.rejects(claim(actor.tenantId, { ...input, referred: 'owner' }), /eligible/);
    await assert.rejects(claim(actor.tenantId, { ...input, expiresAt: now }), /eligible/);
    const concurrent = await Promise.allSettled([
      claim(actor.tenantId, input),
      claim(actor.tenantId, { ...input, referrer: 'other' }),
    ]);
    assert.equal(concurrent.filter((x) => x.status === 'fulfilled').length, 1);
    await claim(actor.tenantId, { ...input, referred: 'second' });
    await assert.rejects(claim(actor.tenantId, { ...input, referred: 'third' }), /limit/);
    await claim('other-tenant', input);
  }));
test('IDP-07-041–043 deterministic campaign and coupon summaries with explicit last touch', () =>
  fixture(async (store) => {
    const m = miner(store);
    await seedCampaignAnalytics(m, actor, now);
    const result = await m.product.campaigns(actor, range, 7);
    assert.deepEqual(result.campaigns, [
      { source: 'email', medium: 'email', touches: 1, conversions: 1 },
      { source: 'search', medium: 'organic', touches: 1, conversions: 0 },
    ]);
    assert.deepEqual(result.coupons, [
      { code: 'FIXTURE', redemptions: 1, uniqueRedeemers: 1, conversions: 1, conversionRate: 1 },
    ]);
    assert.equal(result.unattributed, 1);
    await seedCampaignAnalytics(m, actor, now);
    assert.deepEqual(await m.product.campaigns(actor, range, 7), result);
    await assert.rejects(m.product.campaigns(actor, range, 31), /Attribution window/);
    assert.throws(
      () =>
        m.track(actor, {
          id: 'invalid',
          name: 'campaign.touch.v1',
          properties: { source: 'private-text', medium: 'email' },
        }),
      /source or medium/,
    );
    await assert.rejects(
      seedCampaignAnalytics(m, { ...actor, environment: 'production' }, now),
      /Fixture/,
    );
  }));
test('IDP-07-044 viewer read, operator action, foreign scope and unauthorized read', () =>
  fixture(async (store) => {
    const m = miner(store);
    await seedCampaignAnalytics(m, actor, now);
    const viewer = { ...actor, permissions: ['miner:read'] };
    assert.equal((await m.product.campaigns(viewer, range, 7)).coupons.length, 1);
    await assert.rejects(
      m.product.createDashboard(viewer, { id: 'd', name: 'dashboard', widgets: ['dau'] }),
      (e) => e.status === 403,
    );
    await m.product.createDashboard(actor, { id: 'd', name: 'dashboard', widgets: ['dau'] });
    for (const foreign of [
      { tenantId: 'fixture-beta' },
      { environment: 'staging' },
      { projectId: 'other' },
    ]) {
      assert.deepEqual(
        (await m.product.campaigns({ ...viewer, ...foreign }, range, 7)).coupons,
        [],
      );
      await assert.rejects(
        m.product.getDashboard({ ...viewer, ...foreign }, 'd'),
        (e) => e.status === 404,
      );
    }
    await assert.rejects(
      m.product.campaigns({ ...actor, permissions: [] }, range, 7),
      (e) => e.status === 403,
    );
  }));
test('IDP-07-045 offset timestamps and empty UTC buckets', () =>
  fixture(async (store) => {
    const m = miner(store);
    await m.track(actor, {
      id: 'before',
      name: 'campaign.touch.v1',
      at: '2026-12-03T23:59:59.999Z',
      properties: { source: 'email', medium: 'email' },
    });
    await m.track(actor, {
      id: 'at',
      name: 'campaign.conversion.v1',
      at: '2026-12-04T05:30:00.000+05:30',
      properties: {},
    });
    const midnight = Date.parse('2026-12-04T00:00:00.000Z');
    assert.equal(
      (await m.product.campaigns(actor, { from: midnight, to: now }, 7)).unattributed,
      1,
    );
    const empty = await m.product.metrics(actor, { from: midnight, to: now });
    assert.deepEqual(empty.daily, [{ date: '2026-12-04', volume: 0, active: 0 }]);
    assert.equal(empty.activation.rate, null);
  }));
test('IDP-07-046 bounded storage query and explicit refusal instead of partial report', () =>
  fixture(async (store) => {
    const seen = [];
    const large = {
      ...store,
      minerEvents: async (_scope, _collection, _from, _to, limit) => {
        seen.push(limit);
        return Array.from({ length: limit }, () => ({}));
      },
    };
    await assert.rejects(miner(large).product.campaigns(actor, range, 7), (e) => e.status === 413);
    assert.deepEqual(seen, [50001]);
  }));
test('IDP-08-010 schema validation does not mutate and checks compatibility', () =>
  fixture(async (store) => {
    const c = config(store);
    assert.deepEqual(await c.validateDraft(author, 'flag', { enabled: true }, 0), {
      valid: true,
      revision: 0,
      schemaVersion: 1,
      requiresReview: true,
    });
    await assert.rejects(
      c.validateDraft(author, 'flag', { enabled: 'true' }, 0),
      /Expected boolean for field: enabled/,
    );
    assert.equal((await c.history(author, 'flag')).latest, 0);
    await publish(c, author, { enabled: true });
    await assert.rejects(
      config(store, {
        ...schema,
        version: 2,
        fields: { enabled: { type: 'string', required: true } },
      }).validateDraft(author, 'flag', { enabled: 'yes' }, 1),
      /Breaking field/,
    );
  }));
test('IDP-08-016–018 scoped comparison, independent target approval and stale source/target conflicts', () =>
  fixture(async (store) => {
    const c = config(store);
    await publish(c, author, { enabled: true });
    await publish(c, target, { enabled: false });
    assert.deepEqual((await c.compareEnvironments(author, target, 'flag')).fields, [
      { key: 'enabled', state: 'changed' },
    ]);
    await assert.rejects(
      c.compareEnvironments(author, { ...target, tenantId: 'other' }, 'flag'),
      (e) => e.status === 403,
    );
    await assert.rejects(
      c.promoteEnvironment(author, target, 'flag', 2, 1, 1),
      (e) => e.status === 409,
    );
    await assert.rejects(
      c.promoteEnvironment(author, target, 'flag', 1, 0, 1),
      (e) => e.status === 409,
    );
    const promotions = await Promise.allSettled([
      c.promoteEnvironment(author, target, 'flag', 1, 1, 1),
      c.promoteEnvironment(author, target, 'flag', 1, 1, 1),
    ]);
    assert.equal(promotions.filter((x) => x.status === 'fulfilled').length, 1);
    const draft = promotions.find((x) => x.status === 'fulfilled').value;
    assert.equal(draft.promotion.revision, 1);
    assert.equal((await c.read(target, 'flag', 'signed-in')).value.enabled, false);
    await c.submit(target, 'flag', draft.number);
    await assert.rejects(c.approve(target, 'flag', draft.number), (e) => e.status === 403);
    await c.approve({ ...target, actorId: 'reviewer' }, 'flag', draft.number);
    assert.equal((await c.read(target, 'flag', 'signed-in')).value.enabled, true);
  }));
test('IDP-08-019 scheduled request fences exact digest, time, reviewer and revision; no immediate publication', () =>
  fixture(async (store) => {
    const c = config(store),
      draft = await c.saveDraft(author, 'flag', { enabled: true }, 0);
    await c.submit(author, 'flag', draft.number);
    const snapshot = await c.exportRevision(reviewer, 'flag', 1),
      due = new Date(now + day).toISOString();
    await assert.rejects(
      c.requestScheduledPublish(author, 'flag', 1, due, snapshot.digest),
      (e) => e.status === 403,
    );
    await assert.rejects(
      c.requestScheduledPublish(reviewer, 'flag', 1, due, '0'.repeat(64)),
      (e) => e.status === 409,
    );
    await assert.rejects(
      c.requestScheduledPublish(reviewer, 'flag', 1, '2026-12-06T05:30:00+05:30', snapshot.digest),
      /Canonical UTC/,
    );
    const result = await c.requestScheduledPublish(reviewer, 'flag', 1, due, snapshot.digest);
    assert.equal(result.state, 'requested');
    assert.deepEqual(
      await c.requestScheduledPublish(reviewer, 'flag', 1, due, snapshot.digest),
      result,
    );
    assert.equal(await c.read(author, 'flag', 'signed-in'), undefined);
    assert.equal((await c.history(author, 'flag')).versions[0].state, 'submitted');
  }));

test('list-only report adapters refuse without calling unbounded list; bounded fallback stops before decoding more pages', () =>
  fixture(async (store) => {
    let lists = 0,
      pages = 0;
    const unbounded = {
      ...store,
      page: undefined,
      list: async () => {
        lists++;
        throw Error('unbounded list must not be used');
      },
    };
    await assert.rejects(miner(unbounded).product.metrics(actor, range), (e) => e.status === 503);
    assert.equal(lists, 0);
    const full = {
      ...store,
      page: async () => {
        pages++;
        return { items: Array.from({ length: 500 }, () => ({ time: 0 })), next: String(pages) };
      },
    };
    await assert.rejects(miner(full).product.metrics(actor, range), (e) => e.status === 413);
    assert.equal(pages, 100);
  }));
