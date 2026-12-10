import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'vitest';
import { createRemoteConfig } from '../packages/uikit/dist/remote-config/index.js';
import {
  createConfigReader,
  createScopedConfigReader,
} from '../packages/uikit/dist/remote-config/browser.js';

const scope = { tenantId: 'alpha', projectId: 'app', environment: 'production' };
const author = { ...scope, actorId: 'author', permissions: ['config:read', 'config:edit'] };
const reviewer = { ...scope, actorId: 'reviewer', permissions: ['config:read', 'config:review'] };
const foreign = { ...author, tenantId: 'beta' };
const schema = (version = 1, fields = { enabled: { type: 'boolean', required: true } }) => ({
  version,
  owner: 'platform',
  namespace: 'private',
  fields,
});
const policy = (percentage = 50, rules = []) => ({
  enabled: true,
  percentage,
  minimumVersion: '1.0.0',
  rules,
});
function sqlite(file) {
  const db = new DatabaseSync(file);
  db.exec(
    'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records(tenant TEXT,collection TEXT,id TEXT,value TEXT,PRIMARY KEY(tenant,collection,id));',
  );
  const tx = {
    async get(tenant, collection, id) {
      const row = db
        .prepare('SELECT value FROM records WHERE tenant=? AND collection=? AND id=?')
        .get(tenant, collection, id);
      return row ? JSON.parse(row.value) : undefined;
    },
    async put(tenant, collection, record) {
      db.prepare(
        'INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(tenant,collection,id) DO UPDATE SET value=excluded.value',
      ).run(tenant, collection, record.id, JSON.stringify(record));
    },
  };
  let queue = Promise.resolve();
  return {
    ...tx,
    transaction(_tenant, run) {
      const task = queue.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const result = await run(tx);
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      });
      queue = task.catch(() => {});
      return task;
    },
    close: () => db.close(),
  };
}
function service(store, s = schema()) {
  return createRemoteConfig({
    store,
    publicTenantId: 'public-app',
    definitions: {
      feature: { audience: 'signed-in', schema: s, validate: () => true },
      welcome: { audience: 'public', schema: { ...s, namespace: 'public' }, validate: () => true },
      rollout: { audience: 'signed-in', validate: () => true },
    },
  });
}
async function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'config-governance-'));
  const file = join(dir, 'store.sqlite');
  const store = sqlite(file);
  try {
    await run(service(store), store, file);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
async function publish(config, key, value, expected = 0) {
  const draft = await config.saveDraft(author, key, value, expected);
  await config.submit(author, key, draft.number);
  return config.approve(reviewer, key, draft.number);
}

test('IDP-08-011 namespace and owner registry is audience scoped', () =>
  fixture(async (c, store) => {
    assert.equal(c.describe(author, 'feature').schema.owner, 'platform');
    assert.equal(c.describe(author, 'feature').schema.namespace, 'private');
    assert.throws(() => c.describe(author, 'welcome'), /project-level/);
    assert.equal(
      c.describe({ ...author, tenantId: 'public-app' }, 'welcome').schema.namespace,
      'public',
    );
    assert.throws(() => service(store, { ...schema(), namespace: 'public' }), /metadata/);
    const descriptor = c.describe(author, 'feature');
    descriptor.schema.fields.enabled.type = 'string';
    await assert.rejects(c.saveDraft(author, 'feature', { enabled: 'yes' }, 0), /Expected boolean/);
  }));
test('IDP-08-012 draft captures schema revision across restart', () =>
  fixture(async (c, _store, file) => {
    const d = await c.saveDraft(author, 'feature', { enabled: true }, 0);
    assert.equal(d.schema.version, 1);
    const reopened = sqlite(file);
    try {
      assert.equal(
        (await service(reopened).history(author, 'feature')).versions[0].schema.version,
        1,
      );
    } finally {
      reopened.close();
    }
  }));
test('IDP-08-013 breaking changes and stale schema blocked before publication', () =>
  fixture(async (c, store) => {
    await publish(c, 'feature', { enabled: true });
    await assert.rejects(
      service(store, schema(2, { enabled: { type: 'string', required: true } })).saveDraft(
        author,
        'feature',
        { enabled: 'yes' },
        1,
      ),
      /Breaking field/,
    );
    const additive = service(
      store,
      schema(2, {
        enabled: { type: 'boolean', required: true },
        label: { type: 'string', required: false },
      }),
    );
    const draft = await additive.saveDraft(author, 'feature', { enabled: false }, 1);
    await additive.submit(author, 'feature', draft.number);
    await assert.rejects(c.approve(reviewer, 'feature', draft.number), /schema changed/);
    await additive.approve(reviewer, 'feature', draft.number);
  }));
test('IDP-08-015 search is authorized and returns only matching key paths', () =>
  fixture(async (c) => {
    const d = await c.saveDraft(
      author,
      'rollout',
      { feature: { enabled: true }, label: 'not a result' },
      0,
    );
    assert.deepEqual(await c.search(author, 'rollout', d.number, 'enable'), [
      ['feature', 'enabled'],
    ]);
    await assert.rejects(c.search(foreign, 'rollout', d.number, 'enable'), /missing/);
    await assert.rejects(
      c.search({ ...author, permissions: [] }, 'rollout', d.number, 'enable'),
      /denied/,
    );
  }));
test('IDP-08-023 deterministic bounded percentage and minimum version', () =>
  fixture(async (c) => {
    for (const p of [0, 100]) {
      const d = await c.saveDraft(author, 'rollout', policy(p), p === 0 ? 0 : 1);
      assert.equal(
        (await c.previewRollout(author, 'rollout', d.number, 'subject', '1.0.0', {})).enabled,
        p === 100,
      );
    }
    assert.equal(
      (await c.previewRollout(author, 'rollout', 2, 'subject', '0.9.0', {})).enabled,
      false,
    );
    const d = await c.saveDraft(author, 'rollout', policy(101), 2);
    await assert.rejects(
      c.previewRollout(author, 'rollout', d.number, 'subject', '1.0.0', {}),
      /Invalid rollout/,
    );
  }));
test('IDP-08-025 preview fixture traits is read-only and rejects invalid rules', () =>
  fixture(async (c) => {
    const d = await c.saveDraft(
      author,
      'rollout',
      policy(0, [{ attribute: 'plan', equals: 'pro', effect: 'allow' }]),
      0,
    );
    assert.equal(
      (await c.previewRollout(author, 'rollout', d.number, 'subject', '1.0.0', { plan: 'pro' }))
        .enabled,
      true,
    );
    assert.equal(
      (await c.previewRollout(author, 'rollout', d.number, 'subject', '1.0.0', { plan: 'free' }))
        .enabled,
      false,
    );
    assert.equal((await c.history(author, 'rollout')).latest, 1);
    assert.equal((await c.history(author, 'rollout')).published, null);
    const invalid = await c.saveDraft(
      author,
      'rollout',
      policy(0, [{ attribute: 'plan', equals: 'pro', effect: 'skip' }]),
      1,
    );
    await assert.rejects(
      c.previewRollout(author, 'rollout', invalid.number, 'subject', '1.0.0', {}),
      /Invalid targeting/,
    );
  }));
test('IDP-08-026 deny wins over allow and 100 percent rollout', () =>
  fixture(async (c) => {
    const d = await c.saveDraft(
      author,
      'rollout',
      policy(100, [
        { attribute: 'plan', equals: 'pro', effect: 'allow' },
        { attribute: 'blocked', equals: true, effect: 'deny' },
      ]),
      0,
    );
    assert.deepEqual(
      await c.previewRollout(author, 'rollout', d.number, 'subject', '1.0.0', {
        plan: 'pro',
        blocked: true,
      }),
      { enabled: false, reason: 'deny-rule' },
    );
  }));
test('IDP-08-035 native and opt-in browser flag readers use safe defaults on offline revalidation', async () => {
  let offline = false;
  const fallback = { enabled: false };
  const load = async () => {
    if (offline) throw Error('offline');
    return { enabled: true };
  };
  const native = createScopedConfigReader({ fallback, load, parse: (v) => v });
  const browser = createConfigReader('/api/config/flag', fallback, {
    failClosed: true,
    fetch: async () => Response.json({ value: await load() }),
  });
  assert.equal((await native.read(true)).enabled, true);
  assert.equal((await browser.read(0, { force: true })).enabled, true);
  offline = true;
  assert.equal((await native.read(true)).enabled, false);
  assert.equal((await browser.read(1, { force: true })).enabled, false);
});
test('IDP-08-036 browser ETag and refresh expiry are deterministic', async () => {
  const calls = [];
  const fallback = { enabled: false };
  const reader = createConfigReader('/api/config/flag', fallback, {
    refreshMs: 10,
    fetch: async (_url, options) => {
      calls.push(options.headers);
      return calls.length === 1
        ? Response.json({ value: { enabled: true } }, { headers: { etag: '"one"' } })
        : new Response(null, { status: 304 });
    },
  });
  assert.equal((await reader.read(100)).enabled, true);
  await reader.read(109);
  assert.equal(calls.length, 1);
  assert.equal((await reader.read(110)).enabled, true);
  assert.deepEqual(calls[1], { 'If-None-Match': '"one"' });
  reader.reset();
  await reader.read(111);
  assert.deepEqual(calls[2], {});
});
test('IDP-08-038 immutable published history traverses bounded pages', () =>
  fixture(async (c) => {
    for (let n = 1; n <= 52; n++) await publish(c, 'feature', { enabled: n % 2 === 0 }, n - 1);
    let page = await c.history(author, 'feature');
    const numbers = [];
    for (;;) {
      assert.ok(page.versions.length <= 25);
      numbers.push(...page.versions.map((x) => x.number));
      if (!page.next) break;
      page = await c.history(author, 'feature', page.next);
    }
    assert.deepEqual(
      numbers,
      Array.from({ length: 52 }, (_, i) => 52 - i),
    );
    assert.equal((await c.history(author, 'feature', 2)).versions[0].value.enabled, false);
    await assert.rejects(c.reject(reviewer, 'feature', 52), /eligible/);
  }));
test('IDP-08-040 export and import review validate exact scope, digest and content without publishing', () =>
  fixture(async (c) => {
    await publish(c, 'feature', { enabled: true });
    const snapshot = await c.exportRevision(author, 'feature', 1);
    assert.equal(c.reviewImport(author, 'feature', snapshot).requiresReview, true);
    assert.throws(() => c.reviewImport(foreign, 'feature', snapshot), /scope or digest/);
    assert.throws(
      () => c.reviewImport(author, 'feature', { ...snapshot, value: { enabled: false } }),
      /scope or digest/,
    );
    assert.throws(() => c.reviewImport(reviewer, 'feature', snapshot), /denied/);
    assert.equal((await c.history(author, 'feature')).latest, 1);
  }));
test('IDP-08-041 sensitive nested field or token denied before persistence', () =>
  fixture(async (c) => {
    await assert.rejects(
      c.saveDraft(author, 'rollout', { nested: { apiKey: 'fake' } }, 0),
      /Sensitive configuration field/,
    );
    await assert.rejects(
      c.saveDraft(author, 'rollout', { message: 'Bearer abcdefghijklmnopqrstuvwxyz' }, 0),
      /Secret-like/,
    );
    assert.equal((await c.history(author, 'rollout')).latest, 0);
  }));
test('IDP-08-042 concurrent publish and restore revision races have one winner', () =>
  fixture(async (c) => {
    await publish(c, 'feature', { enabled: true });
    const draft = await c.saveDraft(author, 'feature', { enabled: false }, 1);
    await c.submit(author, 'feature', draft.number);
    const approvals = await Promise.allSettled([
      c.approve(reviewer, 'feature', 2),
      c.approve({ ...reviewer, actorId: 'other' }, 'feature', 2),
      c.restore(author, 'feature', 1, 2, 1),
    ]);
    assert.equal(approvals.filter((x) => x.status === 'fulfilled').length, 1);
    const restores = await Promise.allSettled([
      c.restore(author, 'feature', 1, 2, 2),
      c.restore(author, 'feature', 1, 2, 2),
    ]);
    assert.equal(restores.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await c.read(scope, 'feature', 'signed-in')).value.enabled, false);
  }));
test('IDP-08-044 stable subject allocation across restart and many fixture subjects', () =>
  fixture(async (c, _store, file) => {
    await publish(c, 'rollout', policy(37));
    const reopened = sqlite(file);
    try {
      const second = service(reopened);
      const sample = [];
      for (let i = 0; i < 100; i++) {
        const subject = 'fixture-' + i;
        const a = await c.previewRollout(author, 'rollout', 1, subject, '1.0.0', {});
        assert.deepEqual(
          a,
          await second.previewRollout(author, 'rollout', 1, subject, '1.0.0', {}),
        );
        sample.push(a.enabled);
      }
      assert.ok(sample.some(Boolean) && sample.some((x) => !x));
    } finally {
      reopened.close();
    }
  }));
test('IDP-08-045 private rollout evaluation cannot cross tenant, project or environment', () =>
  fixture(async (c) => {
    await publish(c, 'rollout', policy(100));
    for (const actor of [
      foreign,
      { ...author, projectId: 'other' },
      { ...author, environment: 'staging' },
    ])
      await assert.rejects(
        c.previewRollout(actor, 'rollout', 1, 'subject', '1.0.0', {}),
        /missing/,
      );
    await assert.rejects(
      c.previewRollout({ ...author, permissions: [] }, 'rollout', 1, 'subject', '1.0.0', {}),
      /denied/,
    );
  }));
test('reader reset fences old response and invalid intervals', async () => {
  let resolve;
  const reader = createConfigReader(
    '/api/config/flag',
    { enabled: false },
    {
      fetch: () =>
        new Promise((r) => {
          resolve = r;
        }),
    },
  );
  const pending = reader.read(0);
  reader.reset();
  resolve(Response.json({ value: { enabled: true } }));
  assert.deepEqual(await pending, { enabled: false });
  assert.throws(() => createConfigReader('/api/config/flag', {}, { refreshMs: -1 }), /Invalid/);
});

function scheduledService(store, clock, allowed = async () => true) {
  return createRemoteConfig({
    store,
    publicTenantId: 'public-app',
    now: () => clock.time,
    releaseAuthorization: allowed,
    definitions: {
      rollout: {
        audience: 'signed-in',
        validate: (value) =>
          typeof value.enabled === 'boolean' &&
          Number.isInteger(value.percentage) &&
          value.percentage >= 0 &&
          value.percentage <= 100,
      },
    },
  });
}
async function submitted(c, value = policy(10), expected = 0) {
  const d = await c.saveDraft(author, 'rollout', value, expected);
  await c.submit(author, 'rollout', d.number);
  return d.number;
}
test('IDP-08-020 schedule persists across restart; IDP-08-037 durable publication event', () =>
  fixture(async (_c, store, file) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const revision = await submitted(c);
    const job = await c.schedule(reviewer, 'rollout', revision, 2000);
    assert.equal(await c.claimRelease(scope, 'rollout', job.requestId), null);
    const reopened = sqlite(file);
    try {
      const next = scheduledService(reopened, clock);
      assert.equal((await next.releaseStatus(author, 'rollout')).requestId, job.requestId);
      clock.time = 2000;
      const lease = await next.claimRelease(scope, 'rollout', job.requestId);
      assert.ok(lease);
      assert.equal(
        (await next.executeRelease(scope, 'rollout', job.requestId, lease.token)).state,
        'completed',
      );
      await assert.rejects(
        next.executeRelease(scope, 'rollout', job.requestId, lease.token),
        /lease/,
      );
      assert.equal((await next.read(scope, 'rollout', 'signed-in')).revision, 1);
      const history = await next.history(author, 'rollout');
      assert.equal(history.releaseEvents.length, 1);
      assert.equal(history.releaseEvents[0].actorId, reviewer.actorId);
      assert.deepEqual(history.releaseEvents[0].scope, scope);
      assert.match(history.releaseEvents[0].digest, /^[a-f0-9]{64}$/);
    } finally {
      reopened.close();
    }
  }));
test('IDP-08-021 cancellation is authorized, scoped and fences a claimed release', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const job = await c.schedule(reviewer, 'rollout', await submitted(c), 2000);
    await assert.rejects(c.stopRelease(author, 'rollout', job.requestId, 'cancelled'), /denied/);
    await assert.rejects(
      c.stopRelease({ ...reviewer, tenantId: 'beta' }, 'rollout', job.requestId, 'cancelled'),
      /eligible/,
    );
    clock.time = 2000;
    const lease = await c.claimRelease(scope, 'rollout', job.requestId);
    await c.stopRelease(reviewer, 'rollout', job.requestId, 'cancelled');
    await assert.rejects(c.executeRelease(scope, 'rollout', job.requestId, lease.token), /lease/);
    assert.equal(await c.read(scope, 'rollout', 'signed-in'), undefined);
  }));
test('IDP-08-022/043 current reviewer authorization and approval revocation fence scheduled publication', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    let allowed = true;
    const c = scheduledService(store, clock, async () => allowed);
    const rev = await submitted(c);
    await assert.rejects(
      c.schedule({ ...author, permissions: ['config:review'] }, 'rollout', rev, 2000),
      /distinct/,
    );
    const job = await c.schedule(reviewer, 'rollout', rev, 2000);
    await assert.rejects(c.approve(reviewer, 'rollout', rev), /scheduled/);
    allowed = false;
    clock.time = 2000;
    const lease = await c.claimRelease(scope, 'rollout', job.requestId);
    assert.equal(
      (await c.executeRelease(scope, 'rollout', job.requestId, lease.token)).state,
      'blocked',
    );
    assert.equal(await c.read(scope, 'rollout', 'signed-in'), undefined);
    allowed = true;
    const second = await c.schedule(reviewer, 'rollout', rev, 3000);
    await c.reject(reviewer, 'rollout', rev);
    clock.time = 3000;
    assert.equal(await c.claimRelease(scope, 'rollout', second.requestId), null);
  }));
test('IDP-08-028/029/030 staged rollout uses fenced leases, immutable revisions and halt', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const rev = await submitted(c);
    await assert.rejects(
      c.schedule(reviewer, 'rollout', rev, 2000, [{ at: 3000, percentage: 5 }]),
      /increasing/,
    );
    const job = await c.schedule(reviewer, 'rollout', rev, 2000, [
      { at: 3000, percentage: 50 },
      { at: 4000, percentage: 100 },
    ]);
    clock.time = 2000;
    const first = await c.claimRelease(scope, 'rollout', job.requestId);
    assert.equal(await c.claimRelease(scope, 'rollout', job.requestId), null);
    await c.executeRelease(scope, 'rollout', job.requestId, first.token);
    clock.time = 3000;
    const second = await c.claimRelease(scope, 'rollout', job.requestId);
    await c.executeRelease(scope, 'rollout', job.requestId, second.token);
    assert.equal((await c.read(scope, 'rollout', 'signed-in')).value.percentage, 50);
    await c.stopRelease(reviewer, 'rollout', job.requestId, 'halted');
    clock.time = 4000;
    assert.equal(await c.claimRelease(scope, 'rollout', job.requestId), null);
    assert.deepEqual(
      (await c.history(author, 'rollout')).versions.map((v) => v.value.percentage),
      [50, 10],
    );
  }));
test('IDP-08-031/032/033 emergency disable and rollback require current scoped revisions and dual permissions', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const operator = { ...reviewer, permissions: ['config:read', 'config:review', 'config:edit'] };
    await publish(c, 'rollout', policy(10));
    await publish(c, 'rollout', policy(50), 1);
    await assert.rejects(c.emergencyDisable(reviewer, 'rollout', 2, 2), /denied/);
    await assert.rejects(c.emergencyDisable(operator, 'rollout', 1, 1), /current revision/);
    const disabled = await c.emergencyDisable(operator, 'rollout', 2, 2);
    assert.equal(disabled.value.enabled, false);
    const safe = (await c.history(author, 'rollout')).safety.find((item) => item.revision === 1);
    await c.certifySafe(reviewer, 'rollout', 1, safe.digest);
    const restored = await c.emergencyRollback(operator, 'rollout', 3, 3, 1);
    assert.equal(restored.value.percentage, 10);
    assert.equal(restored.number, 4);
    assert.equal((await c.history(author, 'rollout')).releaseEvents.length, 4);
  }));
test('Expired lease cannot publish and can be reclaimed by a new worker', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const job = await c.schedule(reviewer, 'rollout', await submitted(c), 2000);
    clock.time = 2000;
    const old = await c.claimRelease(scope, 'rollout', job.requestId);
    clock.time = 32001;
    const fresh = await c.claimRelease(scope, 'rollout', job.requestId);
    assert.notEqual(old.token, fresh.token);
    await assert.rejects(c.executeRelease(scope, 'rollout', job.requestId, old.token), /lease/);
    assert.equal(
      (await c.executeRelease(scope, 'rollout', job.requestId, fresh.token)).state,
      'completed',
    );
  }));

test('Scheduled rollout rechecks authorization before each stage and emergency halt fences a claimed worker', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    let allowed = true;
    const c = scheduledService(store, clock, async () => allowed);
    const operator = { ...reviewer, permissions: ['config:read', 'config:review', 'config:edit'] };
    const job = await c.schedule(reviewer, 'rollout', await submitted(c), 2000, [
      { at: 3000, percentage: 100 },
    ]);
    clock.time = 2000;
    await c.runDueRelease(scope, 'rollout');
    clock.time = 3000;
    const lease = await c.claimRelease(scope, 'rollout', job.requestId);
    await c.emergencyDisable(operator, 'rollout', 1, 1);
    await assert.rejects(c.executeRelease(scope, 'rollout', job.requestId, lease.token), /lease/);
    assert.equal((await c.read(scope, 'rollout', 'signed-in')).value.enabled, false);
    const next = await c.schedule(reviewer, 'rollout', await submitted(c, policy(30), 2), 4000, [
      { at: 5000, percentage: 100 },
    ]);
    clock.time = 4000;
    await c.runDueRelease(scope, 'rollout');
    allowed = false;
    clock.time = 5000;
    assert.equal((await c.runDueRelease(scope, 'rollout')).state, 'blocked');
    assert.equal((await c.read(scope, 'rollout', 'signed-in')).value.percentage, 30);
    assert.equal((await c.releaseStatus(author, 'rollout')).requestId, next.requestId);
  }));
test('Scheduled schema drift fails preflight before publication', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const make = (version) =>
      createRemoteConfig({
        store,
        publicTenantId: 'public-app',
        now: () => clock.time,
        releaseAuthorization: async () => true,
        definitions: {
          feature: { audience: 'signed-in', schema: schema(version), validate: () => true },
        },
      });
    const c = make(1);
    const d = await c.saveDraft(author, 'feature', { enabled: true }, 0);
    await c.submit(author, 'feature', d.number);
    await c.schedule(reviewer, 'feature', d.number, 2000);
    clock.time = 2000;
    assert.equal((await make(2).runDueRelease(scope, 'feature')).state, 'blocked');
    assert.equal(await c.read(scope, 'feature', 'signed-in'), undefined);
  }));

test('IDP-08-027 canonical cohort validation and fail-closed member projection', () =>
  fixture(async (_c, store) => {
    const c = createRemoteConfig({
      store,
      publicTenantId: 'public-app',
      cohortReference: async (scope, id) => scope.tenantId === 'alpha' && id === 'canonical',
      cohortMembership: async (_scope, id, subject) => id === 'canonical' && subject === 'u:member',
      definitions: { rollout: { audience: 'signed-in', flag: true, validate: () => true } },
    });
    await assert.rejects(
      c.saveDraft(author, 'rollout', { ...policy(100), cohort: 'missing' }, 0),
      /cohort reference/,
    );
    await assert.rejects(
      c.saveDraft(foreign, 'rollout', { ...policy(100), cohort: 'canonical' }, 0),
      /cohort reference/,
    );
    await publish(c, 'rollout', { ...policy(100), cohort: 'canonical' });
    assert.equal((await c.read(scope, 'rollout', 'signed-in')).value.enabled, false);
    assert.equal((await c.read(scope, 'rollout', 'signed-in', 'u:other')).value.enabled, false);
    assert.equal((await c.read(scope, 'rollout', 'signed-in', 'u:member')).value.enabled, true);
    assert.notEqual(
      (await c.read(scope, 'rollout', 'signed-in', 'u:member')).etag,
      (await c.read(scope, 'rollout', 'signed-in')).etag,
    );
    assert.equal(
      (await c.previewRollout(author, 'rollout', 1, 'fixture', '1.0.0', {})).reason,
      'cohort-membership-unverified',
    );
  }));
test('IDP-08-034 archive denies references and missing inventory; disabled document remains readable', () =>
  fixture(async (_c, store) => {
    let refs = ['dependent-app'];
    const options = {
      store,
      publicTenantId: 'public-app',
      definitions: { rollout: { audience: 'signed-in', flag: true, validate: () => true } },
    };
    const c = createRemoteConfig({ ...options, flagReferences: async () => refs });
    const operator = { ...reviewer, permissions: ['config:read', 'config:review', 'config:edit'] };
    await publish(c, 'rollout', { ...policy(0), enabled: false });
    await assert.rejects(c.archiveFlag(operator, 'rollout', 1), /referenced/);
    await assert.rejects(
      createRemoteConfig(options).archiveFlag(operator, 'rollout', 1),
      /inventory/,
    );
    refs = [];
    await assert.rejects(c.archiveFlag(author, 'rollout', 1), /denied/);
    assert.equal((await c.archiveFlag(operator, 'rollout', 1)).archived, true);
    assert.equal((await c.read(scope, 'rollout', 'signed-in')).value.enabled, false);
    assert.equal((await c.history(author, 'rollout')).archived, true);
    await assert.rejects(c.saveDraft(author, 'rollout', policy(100), 1), /Archived/);
  }));

test('IDP-08-024 host attribute registry rejects unknown and mistyped attributes', () =>
  fixture(async (_c, store) => {
    const c = createRemoteConfig({
      store,
      publicTenantId: 'public-app',
      definitions: {
        rollout: {
          audience: 'signed-in',
          flag: true,
          targetAttributes: { plan: 'string', blocked: 'boolean' },
          validate: () => true,
        },
      },
    });
    await assert.rejects(
      c.saveDraft(
        author,
        'rollout',
        policy(10, [{ attribute: 'unknown', equals: 'pro', effect: 'allow' }]),
        0,
      ),
      /Unsupported targeting/,
    );
    await assert.rejects(
      c.saveDraft(
        author,
        'rollout',
        policy(10, [{ attribute: 'blocked', equals: 'true', effect: 'deny' }]),
        0,
      ),
      /Unsupported targeting/,
    );
    await c.saveDraft(
      author,
      'rollout',
      policy(10, [{ attribute: 'blocked', equals: true, effect: 'deny' }]),
      0,
    );
    assert.deepEqual(c.describe(author, 'rollout').targetAttributes, {
      plan: 'string',
      blocked: 'boolean',
    });
  }));
test('IDP-08-032 safety certification is independent, digest fenced and revocable', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const operator = { ...reviewer, permissions: ['config:read', 'config:review', 'config:edit'] };
    await publish(c, 'rollout', policy(10));
    await publish(c, 'rollout', policy(30), 1);
    const safe = (await c.history(author, 'rollout')).safety.find((item) => item.revision === 1);
    await assert.rejects(c.emergencyRollback(operator, 'rollout', 2, 2, 1), /certified safe/);
    await assert.rejects(
      c.certifySafe({ ...author, permissions: ['config:review'] }, 'rollout', 1, safe.digest),
      /Independent/,
    );
    await assert.rejects(c.certifySafe(reviewer, 'rollout', 1, '0'.repeat(64)), /digest changed/);
    await c.certifySafe(reviewer, 'rollout', 1, safe.digest);
    await c.certifySafe(reviewer, 'rollout', 1, safe.digest, true);
    await assert.rejects(c.emergencyRollback(operator, 'rollout', 2, 2, 1), /certified safe/);
    await c.certifySafe(reviewer, 'rollout', 1, safe.digest);
    assert.equal((await c.emergencyRollback(operator, 'rollout', 2, 2, 1)).value.percentage, 10);
  }));
test('IDP-08-034 managed references block archive and cannot be added after archive', () =>
  fixture(async (_c, store) => {
    const c = createRemoteConfig({
      store,
      publicTenantId: 'public-app',
      flagReferences: async () => [],
      definitions: { rollout: { audience: 'signed-in', flag: true, validate: () => true } },
    });
    const operator = { ...reviewer, permissions: ['config:read', 'config:review', 'config:edit'] };
    await publish(c, 'rollout', { ...policy(0), enabled: false });
    await c.setFlagReference(operator, 'rollout', 'consumer-a', true);
    await assert.rejects(c.archiveFlag(operator, 'rollout', 1), /referenced/);
    await c.setFlagReference(operator, 'rollout', 'consumer-a', false);
    await c.archiveFlag(operator, 'rollout', 1);
    await assert.rejects(c.setFlagReference(operator, 'rollout', 'consumer-b', true), /Archived/);
  }));
test('IDP-08-037 canonical outbox event is revision-scoped and emitted exactly once', () =>
  fixture(async (_c, store) => {
    const c = createRemoteConfig({
      store,
      publicTenantId: 'public-app',
      canonicalOutbox: true,
      definitions: { rollout: { audience: 'signed-in', validate: () => true } },
    });
    await publish(c, 'rollout', policy(10));
    await assert.rejects(c.approve(reviewer, 'rollout', 1), /eligible/);
    const history = await c.history(author, 'rollout');
    assert.equal(history.releaseEvents.length, 1);
    const event = history.releaseEvents[0];
    const id =
      'config-published:' +
      createHash('sha256')
        .update(JSON.stringify([scope.tenantId, event.id]))
        .digest('hex');
    const outbox = await store.get(scope.tenantId, 'outbox', id);
    assert.equal(outbox.status, 'pending');
    assert.equal(outbox.payload.recipientId, author.actorId);
    assert.deepEqual(outbox.payload, event);
  }));
test('IDP-08-039 lifecycle timeline is paginated and includes non-publication actions', () =>
  fixture(async (_c, store) => {
    const clock = { time: 1000 };
    const c = scheduledService(store, clock);
    const rev = await submitted(c);
    for (let i = 0; i < 26; i++) {
      const job = await c.schedule(reviewer, 'rollout', rev, 2000);
      await c.stopRelease(reviewer, 'rollout', job.requestId, 'cancelled');
    }
    const page = await c.timeline(author, 'rollout');
    assert.equal(page.events.length, 50);
    assert.equal(page.events[0].action, 'release.cancelled');
    assert.ok(
      page.events.every(
        (e) => e.scope.tenantId === scope.tenantId && /^[a-f0-9]{64}$/.test(e.digest),
      ),
    );
    const older = await c.timeline(author, 'rollout', page.next);
    assert.equal(older.events.length, 4);
    assert.equal(older.events.at(-1).action, 'drafted');
    assert.equal((await c.timeline(foreign, 'rollout')).events.length, 0);
  }));

test('draft validation checks current schema and compatibility without writing revisions', () =>
  fixture(async (c, store) => {
    assert.deepEqual(await c.validateDraft(author, 'feature', { enabled: true }, 0), {
      valid: true,
      revision: 0,
      schemaVersion: 1,
      requiresReview: true,
    });
    assert.equal((await c.history(author, 'feature')).latest, 0);
    await assert.rejects(
      c.validateDraft(author, 'feature', { enabled: 'invalid' }, 0),
      /Expected boolean/,
    );
    await assert.rejects(c.validateDraft(reviewer, 'feature', { enabled: true }, 0), /denied/);
    await publish(c, 'feature', { enabled: true });
    await assert.rejects(c.validateDraft(author, 'feature', { enabled: false }, 0), /changed/);
    await assert.rejects(
      service(store, schema(2, { enabled: { type: 'string', required: true } })).validateDraft(
        author,
        'feature',
        { enabled: 'yes' },
        1,
      ),
      /Breaking field/,
    );
    assert.equal((await c.history(author, 'feature')).latest, 1);
  }));

test('IDP-08-046 kill switch reader returns disabled fallback on provider failure and retries safely', async () => {
  let mode = 'ok',
    calls = 0;
  const reader = createConfigReader(
    'https://example.invalid/config',
    { enabled: false, percentage: 0 },
    {
      failClosed: true,
      refreshMs: 0,
      fetch: async () => {
        calls++;
        if (mode === 'throw') throw Error('provider unavailable');
        if (mode === '503') return new Response('{}', { status: 503 });
        return Response.json({ value: { enabled: true, percentage: 100 } });
      },
    },
  );
  assert.equal((await reader.read()).enabled, true);
  mode = 'throw';
  assert.deepEqual(await reader.read(Date.now(), { force: true }), {
    enabled: false,
    percentage: 0,
  });
  mode = '503';
  assert.deepEqual(await reader.read(Date.now(), { force: true }), {
    enabled: false,
    percentage: 0,
  });
  mode = 'ok';
  assert.equal((await reader.read(Date.now(), { force: true })).enabled, true);
  assert.equal(calls, 4);
});

test('IDP-08-046 failed provider transaction does not claim emergency publication or change authoritative state', () =>
  fixture(async (_c, store) => {
    let fail = false;
    const guarded = {
      ...store,
      transaction(tenant, run) {
        return fail
          ? Promise.reject(Error('provider unavailable'))
          : store.transaction(tenant, run);
      },
    };
    const c = scheduledService(guarded, { time: 1000 });
    const operator = { ...reviewer, permissions: ['config:read', 'config:review', 'config:edit'] };
    await publish(c, 'rollout', policy(10));
    fail = true;
    await assert.rejects(c.emergencyDisable(operator, 'rollout', 1, 1), /provider unavailable/);
    fail = false;
    const history = await c.history(author, 'rollout');
    assert.equal(history.published, 1);
    assert.equal(history.versions[0].value.enabled, true);
    const disabled = await c.emergencyDisable(operator, 'rollout', 1, 1);
    assert.equal(disabled.value.enabled, false);
  }));
