import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AdapterGovernance } from '../platforms/podium/src/server/adapters/adapter-governance.ts';
import { createAdapterProbeFixture } from '../platforms/podium/src/server/adapters/adapter-probe-fixture.ts';
const scope = { project: 'alpha', tenant: 'acme', environment: 'development' };
const editor = { id: 'alice', role: 'editor', projects: ['alpha'], environments: ['development'] };
const operator = { ...editor, id: 'bob', role: 'operator' };
const viewer = { ...editor, id: 'eve', role: 'viewer' };
const catalog = [
  {
    id: 'resend',
    category: 'notifications',
    package: '@saplings/adapters',
    entry: './notifications/resend',
    status: 'implemented',
    liveVerified: false,
    scope: 'Email acceptance; live validation pending',
    setup: { symbol: 'createResendAdapter', requiredBindings: ['apiKey', 'from', 'authorize'] },
  },
  {
    id: 'sqlite',
    category: 'database',
    package: '@saplings/adapters',
    entry: './database/sqlite',
    status: 'implemented',
    liveVerified: true,
    scope: 'Single-host store',
    setup: { symbol: 'SQLiteStore', requiredBindings: ['filename'] },
  },
  { id: 'future', category: 'notifications', status: 'planned' },
];
const bindings = { apiKey: 'host:resend-key', from: 'host:sender', authorize: 'host:policy' };
const config = { version: '0.3.4', runtime: 'node', bindings };
function setup(options = {}) {
  const db = new DatabaseSync(options.file ?? ':memory:');
  db.exec(
    "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT OR IGNORE INTO tenants VALUES('alpha','acme'),('alpha','other'),('beta','acme');",
  );
  const clock = { time: 10000 };
  const host =
    options.host ??
    createAdapterProbeFixture([
      { ...scope, adapter: 'resend', bindings, status: options.status ?? 'healthy' },
    ]);
  const service = new AdapterGovernance(
    db,
    catalog,
    '0.3.4',
    options.noHost ? undefined : host,
    () => clock.time,
    options.timeout ?? 30,
    100,
  );
  return { db, service, clock };
}
function draft(s, expected = 0, c = config) {
  return s.draft(editor, scope, 'resend', { expected, config: c });
}
function activate(s) {
  const r = draft(s);
  return s.approve(operator, scope, 'resend', { revision: r.revision, digest: r.digest });
}
const code = (n) => (e) => e.status === n;
test('005: trusted version catalog excludes planned and unregistered providers', () => {
  const { db, service: s } = setup();
  try {
    const a = s.catalog(viewer, scope);
    assert.deepEqual(
      a.map((x) => x.id),
      ['resend', 'sqlite'],
    );
    assert.equal(a[0].version, '0.3.4');
    assert.equal(a[0].package, '@saplings/adapters');
    assert.throws(() => s.detail(viewer, scope, 'future'), code(404));
    a[0].requiredBindings.length = 0;
    assert.equal(s.catalog(viewer, scope)[0].requiredBindings.length, 3);
  } finally {
    db.close();
  }
});
test('006: unsupported version and browser runtime rejected', () => {
  const { db, service: s } = setup();
  try {
    for (const c of [
      { ...config, version: '0.3.3' },
      { ...config, runtime: 'browser' },
    ])
      assert.throws(() => draft(s, 0, c), code(400));
    assert.equal(s.detail(viewer, scope, 'resend').latest, 0);
  } finally {
    db.close();
  }
});
test('007: required bindings exact; raw credentials, URL and extra key denied', () => {
  const { db, service: s } = setup();
  try {
    for (const b of [
      { apiKey: 'host:key' },
      { ...bindings, other: 'host:x' },
      { ...bindings, apiKey: 'sk-secret-raw' },
      { ...bindings, apiKey: 'https://example.org' },
    ])
      assert.throws(() => draft(s, 0, { ...config, bindings: b }), code(400));
    assert.deepEqual(draft(s).config.bindings, bindings);
    const nested = new AdapterGovernance(
      db,
      [{ ...catalog[0], setup: { ...catalog[0].setup, requiredBindings: ['config.credentials'] } }],
      '0.3.4',
    );
    assert.deepEqual(
      nested.draft(editor, { ...scope, tenant: 'other' }, 'resend', {
        expected: 0,
        config: { ...config, bindings: { 'config.credentials': 'host:credentials' } },
      }).config.bindings,
      { 'config.credentials': 'host:credentials' },
    );
  } finally {
    db.close();
  }
});
test('008: durable drafts use exact revision and survive reopen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'adapter-'));
  try {
    const file = join(dir, 'state.sqlite');
    const a = setup({ file });
    const first = draft(a.service);
    a.db.close();
    const b = setup({ file });
    try {
      assert.equal(b.service.detail(viewer, scope, 'resend').draft.digest, first.digest);
      assert.throws(() => draft(b.service), code(409));
      assert.equal(draft(b.service, 1).revision, 2);
    } finally {
      b.db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('009: independent reviewer and exact digest, prior active preserved while editing', () => {
  const { db, service: s } = setup();
  try {
    const r = draft(s);
    assert.throws(
      () =>
        s.approve({ ...operator, id: editor.id }, scope, 'resend', {
          revision: 1,
          digest: r.digest,
        }),
      code(403),
    );
    assert.throws(
      () => s.approve(operator, scope, 'resend', { revision: 1, digest: 'wrong' }),
      code(409),
    );
    s.approve(operator, scope, 'resend', { revision: 1, digest: r.digest });
    draft(s, 1);
    assert.equal(s.activeConfiguration(scope, 'resend').revision, 1);
  } finally {
    db.close();
  }
});
test('010: resolver gets exact scope and reference metadata; refusal skips probe', async () => {
  let calls = 0;
  const { db, service: s } = setup({
    host: {
      mode: 'fixture',
      async resolve(a, id, b) {
        assert.deepEqual(a, scope);
        assert.equal(id, 'resend');
        assert.deepEqual(b, bindings);
        return false;
      },
      async probe() {
        calls++;
        return 'healthy';
      },
    },
  });
  try {
    activate(s);
    const r = await s.probe(operator, scope, 'resend', { revision: 1 });
    assert.equal(r.health, 'unauthorized');
    assert.equal(calls, 0);
  } finally {
    db.close();
  }
});
test('011: host-injected bounded probes; absent host and unauthorized actor rejected', async () => {
  const { db, service: s } = setup({ noHost: true });
  try {
    activate(s);
    await assert.rejects(s.probe(operator, scope, 'resend', { revision: 1 }), code(503));
    await assert.rejects(s.probe(viewer, scope, 'resend', { revision: 1 }), code(403));
  } finally {
    db.close();
  }
});
test('012: deterministic healthy, unavailable, unauthorized and real timeout fixtures', async () => {
  for (const status of ['healthy', 'unavailable', 'unauthorized', 'timeout']) {
    const { db, service: s } = setup({ status });
    try {
      activate(s);
      const r = await s.probe(operator, scope, 'resend', { revision: 1 });
      assert.equal(r.health, status);
      assert.equal(r.observation.mode, 'fixture');
    } finally {
      db.close();
    }
  }
});
test('013: history retention is 200, pages 50, ordering and request correlation stable', async () => {
  const { db, service: s, clock } = setup();
  try {
    activate(s);
    for (let i = 0; i < 202; i++) {
      clock.time++;
      await s.probe(operator, scope, 'resend', { revision: 1 });
    }
    const rows = [];
    let before;
    do {
      const p = s.history(viewer, scope, 'resend', before);
      rows.push(...p.items);
      before = p.next;
    } while (before);
    assert.equal(rows.length, 200);
    assert.equal(new Set(rows.map((r) => r.requestId)).size, 200);
    assert.ok(rows.every((r, i) => !i || r.sequence < rows[i - 1].sequence));
  } finally {
    db.close();
  }
});
test('014: freshness boundary expires and prior-revision evidence is not current', async () => {
  const { db, service: s, clock } = setup();
  try {
    activate(s);
    await s.probe(operator, scope, 'resend', { revision: 1 });
    clock.time += 100;
    assert.equal(s.detail(viewer, scope, 'resend').health, 'unknown');
    const r = draft(s, 1);
    s.approve(operator, scope, 'resend', { revision: 2, digest: r.digest });
    assert.equal(s.detail(viewer, scope, 'resend').observation, null);
  } finally {
    db.close();
  }
});
test('015: capability matrix reports actual factory and verification state; no live claim', () => {
  const { db, service: s } = setup();
  try {
    const r = s.catalog(viewer, scope)[0];
    assert.deepEqual(r.capabilityIds, ['resend:createResendAdapter']);
    assert.equal(r.liveVerified, false);
    assert.match(r.scope, /pending/);
    assert.equal(r.status, 'implemented');
  } finally {
    db.close();
  }
});
test('016: state progression configured, active, degraded, revoked', async () => {
  const {
    db,
    service: s,
    clock,
  } = setup({
    host: {
      mode: 'fixture',
      async resolve() {
        return true;
      },
      async probe() {
        return clock.time === 10000 ? 'healthy' : 'unavailable';
      },
    },
  });
  try {
    assert.equal(s.detail(viewer, scope, 'resend').state, 'unconfigured');
    draft(s);
    assert.equal(s.detail(viewer, scope, 'resend').state, 'configured');
    const r = s.detail(viewer, scope, 'resend').draft;
    s.approve(operator, scope, 'resend', { revision: 1, digest: r.digest });
    assert.equal((await s.probe(operator, scope, 'resend', { revision: 1 })).state, 'active');
    clock.time++;
    assert.equal((await s.probe(operator, scope, 'resend', { revision: 1 })).state, 'degraded');
    assert.equal(s.revoke(operator, scope, 'resend', { revision: 1, active: 1 }).state, 'revoked');
    assert.throws(() => s.activeConfiguration(scope, 'resend'), code(409));
  } finally {
    db.close();
  }
});
test('027: paginated audit exposes revision, actor, scope and decision without bindings', () => {
  const { db, service: s } = setup();
  try {
    activate(s);
    s.revoke(operator, scope, 'resend', { revision: 1, active: 1 });
    const a = s.audit(viewer, scope, 'resend');
    assert.deepEqual(a.scope, scope);
    assert.deepEqual(
      a.items.map((x) => x.action),
      ['revoke', 'approve', 'draft'],
    );
    assert.equal(a.items[0].actor, 'bob');
    assert.ok(!JSON.stringify(a).includes('resend-key'));
    assert.throws(() => db.exec('DELETE FROM adapter_events'));
  } finally {
    db.close();
  }
});
test('028: search, category, and verification filters work together', () => {
  const { db, service: s } = setup();
  try {
    assert.deepEqual(
      s.catalog(viewer, scope, 'email', 'notifications', 'unverified').map((x) => x.id),
      ['resend'],
    );
    assert.deepEqual(
      s.catalog(viewer, scope, '', 'database', 'verified').map((x) => x.id),
      ['sqlite'],
    );
    assert.deepEqual(s.catalog(viewer, scope, 'future'), []);
    assert.deepEqual(
      s.catalog(viewer, scope, 'future', '', 'unverified', 'planned').map((x) => x.id),
      ['future'],
    );
  } finally {
    db.close();
  }
});
test('045: resolver exception and probe exception cannot expose raw secret errors', async () => {
  for (const failResolve of [true, false]) {
    const { db, service: s } = setup({
      host: {
        mode: 'fixture',
        async resolve() {
          if (failResolve) throw Error('SECRET_VALUE');
          return true;
        },
        async probe() {
          throw Error('SECRET_VALUE');
        },
      },
    });
    try {
      activate(s);
      const r = await s.probe(operator, scope, 'resend', { revision: 1 });
      assert.equal(r.health, 'unavailable');
      assert.ok(
        !JSON.stringify([
          r,
          s.history(viewer, scope, 'resend'),
          s.audit(viewer, scope, 'resend'),
        ]).includes('SECRET_VALUE'),
      );
    } finally {
      db.close();
    }
  }
});
test('extra: scope isolation, in-flight revocation and expired probe recovery', async () => {
  let finish, entered;
  const start = new Promise((r) => (entered = r));
  const { db, service: s } = setup({
    host: {
      mode: 'fixture',
      async resolve() {
        return true;
      },
      async probe() {
        entered();
        return new Promise((r) => (finish = r));
      },
    },
  });
  try {
    activate(s);
    assert.throws(() => s.detail(viewer, { ...scope, project: 'beta' }, 'resend'), code(403));
    assert.equal(s.detail(viewer, { ...scope, tenant: 'other' }, 'resend').latest, 0);
    const p = s.probe(operator, scope, 'resend', { revision: 1 });
    await start;
    await assert.rejects(s.probe(operator, scope, 'resend', { revision: 1 }), code(409));
    s.revoke(operator, scope, 'resend', { revision: 1, active: 1 });
    finish('healthy');
    await assert.rejects(p, code(409));
    assert.equal(s.history(viewer, scope, 'resend').items.length, 0);
  } finally {
    db.close();
  }
});

test('batch29: rollback creates a new immutable independently reviewed revision and preserves revocation fence', () => {
  const { db, service: s } = setup();
  try {
    activate(s);
    const second = draft(s, 1, { ...config, bindings: { ...bindings, from: 'host:new-sender' } });
    s.approve(operator, scope, 'resend', { revision: 2, digest: second.digest });
    s.revoke(operator, scope, 'resend', { revision: 2, active: 2 });
    assert.throws(() => s.activeConfiguration(scope, 'resend'), code(409));
    assert.throws(() => s.rollback(viewer, scope, 'resend', { expected: 2, target: 1 }), code(403));
    const restored = s.rollback(editor, scope, 'resend', { expected: 2, target: 1 });
    assert.equal(restored.revision, 3);
    assert.deepEqual(restored.config, config);
    assert.throws(() => s.activeConfiguration(scope, 'resend'), code(409));
    assert.throws(() => s.rollback(editor, scope, 'resend', { expected: 2, target: 1 }), code(409));
    s.approve(operator, scope, 'resend', { revision: 3, digest: restored.digest });
    assert.equal(s.activeConfiguration(scope, 'resend').revision, 3);
    assert.ok(s.audit(viewer, scope, 'resend').items.some((e) => e.action === 'rollback-draft'));
    assert.throws(() => s.replacementPreview(viewer, scope, 'resend', 'sqlite'), code(409));
  } finally {
    db.close();
  }
});
test('batch29: replacement preview exposes binding and capability differences without claiming complete integration impact', () => {
  const { db } = setup();
  try {
    const alternative = {
      ...catalog[0],
      id: 'mail-alt',
      setup: { symbol: 'createAlternative', requiredBindings: ['apiKey', 'region'] },
    };
    const s = new AdapterGovernance(db, [...catalog, alternative], '0.3.4');
    const result = s.replacementPreview(viewer, scope, 'resend', 'mail-alt');
    assert.deepEqual(result.dependencies.sharedBindings, ['apiKey']);
    assert.deepEqual(result.dependencies.newBindings, ['region']);
    assert.equal(result.integrationImpact, 'unverified');
    assert.equal(result.automaticReplacement, false);
    assert.throws(
      () => s.replacementPreview(viewer, { ...scope, project: 'beta' }, 'resend', 'mail-alt'),
      code(403),
    );
  } finally {
    db.close();
  }
});

test('batch29 preflight validates exact draft scope and revision without activating provider', async () => {
  const { db, service: s } = setup();
  try {
    const d = draft(s);
    const result = await s.preflight(editor, scope, 'resend', {
      revision: d.revision,
      digest: d.digest,
    });
    assert.equal(result.status, 'bindings-resolved');
    assert.equal(result.mode, 'fixture');
    assert.equal(result.liveConnectivityVerified, false);
    assert.equal(s.detail(viewer, scope, 'resend').active, null);
    await assert.rejects(
      s.preflight(viewer, scope, 'resend', { revision: d.revision, digest: d.digest }),
      code(403),
    );
    await assert.rejects(
      s.preflight(editor, scope, 'resend', { revision: d.revision, digest: 'f'.repeat(64) }),
      code(409),
    );
    const next = draft(s, 1, { ...config, bindings: { ...bindings, from: 'host:wrong' } });
    assert.equal(
      (await s.preflight(editor, scope, 'resend', { revision: next.revision, digest: next.digest }))
        .status,
      'unavailable',
    );
  } finally {
    db.close();
  }
});
