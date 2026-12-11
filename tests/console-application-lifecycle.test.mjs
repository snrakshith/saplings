import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ApplicationLifecycle } from '../platforms/podium/src/server/applications/application-lifecycle.ts';
const owner = { id: 'alice', role: 'editor', projects: ['alpha'], environments: ['shared'] };
const viewer = { ...owner, role: 'viewer' };
const other = { ...owner, id: 'bob' };
const foreign = { ...owner, projects: ['beta'] };
const input = (id = 'sample', extra = {}) => ({
  id,
  name: id,
  team: 'platform',
  description: 'Sample app',
  tags: ['node', 'internal'],
  ...extra,
});
const ok = async (ctx) => ({ state: 'complete', evidence: ctx.stage + '-receipt' });
const driver = { execute: ok, reconcile: async () => ({ state: 'absent' }) };
async function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'app-lifecycle-')),
    path = join(dir, 'console.db'),
    db = new DatabaseSync(path);
  let now = 10000;
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('alpha'),('beta');
 CREATE TABLE developer_teams(project_id TEXT,id TEXT,owner TEXT,PRIMARY KEY(project_id,id)); INSERT INTO developer_teams VALUES('alpha','platform','alice'),('alpha','other','bob'),('beta','platform','alice');
 CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','tenant'),('beta','foreign');
 CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,owner TEXT,status TEXT,PRIMARY KEY(project_id,id)); INSERT INTO software_releases VALUES('alpha','r1','sample','platform','published'),('alpha','r2','sample','platform','published'),('alpha','draft','sample','platform','draft'),('alpha','wrong','other-app','platform','published'),('alpha','wrong-owner','sample','other','published'),('beta','foreign','sample','platform','published');`);
  const store = new ApplicationLifecycle(db, () => now);
  const create = (id = 'sample', extra = {}) => store.create('alpha', owner, input(id, extra));
  const ready = () => {
    create();
    store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'tenant', release: 'r1' });
    return store.transition('alpha', 'sample', owner, { revision: 2, state: 'ready' });
  };
  const start = () => {
    ready();
    return store.start('alpha', 'sample', owner, { revision: 3, key: 'operation-1' });
  };
  const open = () => {
    const connection = new DatabaseSync(path);
    connection.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
    return { connection, service: new ApplicationLifecycle(connection, () => now) };
  };
  try {
    await run({
      store,
      db,
      create,
      ready,
      start,
      open,
      advanceClock: (n) => {
        now += n;
      },
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
test('IDP-01-007 state transitions and revision fencing', () =>
  fixture(({ store, create }) => {
    create();
    assert.throws(
      () => store.transition('alpha', 'sample', owner, { revision: 1, state: 'ready' }),
      /Invalid/,
    );
    store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'tenant', release: 'r1' });
    assert.throws(
      () => store.transition('alpha', 'sample', owner, { revision: 1, state: 'ready' }),
      /changed/,
    );
    assert.equal(
      store.transition('alpha', 'sample', owner, { revision: 2, state: 'ready' }).state,
      'ready',
    );
    assert.equal(
      store.transition('alpha', 'sample', owner, { revision: 3, state: 'archived' }).state,
      'archived',
    );
    assert.equal(
      store.transition('alpha', 'sample', owner, { revision: 4, state: 'draft' }).state,
      'draft',
    );
  }));
test('IDP-01-008 durable application identity survives release changes and reopen', () =>
  fixture(({ store, ready, open }) => {
    ready();
    const updated = store.bind('alpha', 'sample', owner, {
      revision: 3,
      tenant: 'tenant',
      release: 'r2',
    });
    assert.equal(updated.id, 'sample');
    const { connection, service } = open();
    try {
      assert.equal(service.read('alpha', 'sample', owner).release, 'r2');
      assert.equal(service.read('alpha', 'sample', owner).id, 'sample');
    } finally {
      connection.close();
    }
  }));
test('IDP-01-009 authorized existing team ownership', () =>
  fixture(({ store, create }) => {
    assert.throws(
      () => store.create('alpha', other, input()),
      (e) => e.status === 403,
    );
    assert.throws(
      () => store.create('alpha', owner, input('sample', { team: 'missing' })),
      (e) => e.status === 404,
    );
    assert.equal(create().team, 'platform');
    assert.throws(
      () => store.bind('alpha', 'sample', other, { revision: 1, tenant: 'tenant', release: 'r1' }),
      (e) => e.status === 403,
    );
  }));
test('IDP-01-010 validated descriptions and searchable tags', () =>
  fixture(({ store, create }) => {
    assert.throws(() => create('bad', { tags: ['a', 'a'] }), /Duplicate/);
    assert.throws(() => create('bad', { description: 'x'.repeat(501) }), /Invalid/);
    assert.throws(() => create('bad', { tags: ['bad tag'] }), /Invalid/);
    assert.equal(create().description, 'Sample app');
    assert.equal(store.list('alpha', owner, { tag: 'node' }).items.length, 1);
  }));
test('IDP-01-021 project-local tenant and published release binding', () =>
  fixture(({ store, create }) => {
    create();
    for (const release of ['foreign', 'draft', 'wrong', 'wrong-owner'])
      assert.throws(
        () => store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'tenant', release }),
        (e) => e.status === 404,
      );
    assert.throws(
      () => store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'foreign', release: 'r1' }),
      (e) => e.status === 404,
    );
    assert.equal(
      store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'tenant', release: 'r1' }).tenant,
      'tenant',
    );
  }));
test('IDP-01-023 exact idempotency key returns the existing operation', () =>
  fixture(({ store, start }) => {
    const first = start();
    assert.equal(
      store.start('alpha', 'sample', owner, { revision: 3, key: 'operation-1' }).id,
      first.id,
    );
    assert.throws(
      () => store.start('alpha', 'sample', owner, { revision: 4, key: 'operation-1' }),
      /key conflict/,
    );
    assert.throws(
      () => store.start('alpha', 'sample', owner, { revision: 3, key: 'different' }),
      /active/,
    );
  }));
test('IDP-01-024 every stage persists state and evidence across independent connections', () =>
  fixture(async ({ store, start, open }) => {
    const op = start();
    const { connection, service } = open();
    try {
      for (const stage of ['review', 'provision', 'deploy', 'connect']) {
        const updated = await service.advance('alpha', op.id, owner, driver);
        assert.equal(updated.steps.find((x) => x.stage === stage).evidence, stage + '-receipt');
      }
      const done = store.operation('alpha', op.id, owner);
      assert.equal(done.state, 'complete');
      assert.ok(done.steps.every((x) => x.state === 'complete' && !('lease' in x)));
    } finally {
      connection.close();
    }
  }));
test('IDP-01-025 overlapping workers cannot acquire the same active lease', () =>
  fixture(async ({ store, start, open }) => {
    const op = start(),
      { connection, service } = open();
    let release;
    let calls = 0;
    const wait = {
      execute: () => {
        calls++;
        return new Promise((resolve) => {
          release = resolve;
        });
      },
      reconcile: driver.reconcile,
    };
    try {
      const first = store.advance('alpha', op.id, owner, wait);
      await assert.rejects(service.advance('alpha', op.id, owner, wait), /leased/);
      assert.equal(calls, 1);
      release({ state: 'complete', evidence: 'receipt' });
      await first;
    } finally {
      connection.close();
    }
  }));
test('IDP-01-026 timeout retains unknown outcome; no late result overwrites it', () =>
  fixture(async ({ store, start }) => {
    const op = start();
    let release, signal;
    const out = await store.advance(
      'alpha',
      op.id,
      owner,
      {
        execute: (ctx) => {
          signal = ctx.signal;
          return new Promise((resolve) => {
            release = resolve;
          });
        },
        reconcile: driver.reconcile,
      },
      15,
    );
    assert.equal(out.steps[0].state, 'unknown');
    assert.equal(signal.aborted, true);
    release({ state: 'complete', evidence: 'late' });
    await Promise.resolve();
    assert.equal(store.operation('alpha', op.id, owner).steps[0].state, 'unknown');
  }));
test('IDP-01-027 permanent failures cannot be retried', () =>
  fixture(async ({ store, start }) => {
    const op = start();
    let calls = 0;
    const broken = {
      execute: async () => {
        calls++;
        return { state: 'permanent', recovery: 'invalid-input' };
      },
      reconcile: driver.reconcile,
    };
    assert.equal((await store.advance('alpha', op.id, owner, broken)).steps[0].state, 'permanent');
    await assert.rejects(store.advance('alpha', op.id, owner, broken), /recoverable/);
    assert.equal(calls, 1);
  }));
test('IDP-01-028 resume failed stage without replaying completed steps', () =>
  fixture(async ({ store, start }) => {
    const op = start(),
      calls = [],
      keys = [];
    const d = {
      execute: async (ctx) => {
        calls.push(ctx.stage);
        if (ctx.stage === 'provision') {
          keys.push(ctx.idempotencyKey);
          if (keys.length === 1) return { state: 'retryable', recovery: 'retry-provider' };
        }
        return ok(ctx);
      },
      reconcile: driver.reconcile,
    };
    await store.advance('alpha', op.id, owner, d);
    await store.advance('alpha', op.id, owner, d);
    await store.advance('alpha', op.id, owner, d);
    assert.deepEqual(calls, ['review', 'provision', 'provision']);
    assert.equal(keys[0], keys[1]);
    assert.equal(store.operation('alpha', op.id, owner).steps[1].state, 'complete');
  }));
test('IDP-01-029 cancellation before irreversible stage blocks new work', () =>
  fixture(async ({ store, start }) => {
    const op = start();
    await store.advance('alpha', op.id, owner, driver);
    assert.equal(store.cancel('alpha', op.id, owner).state, 'cancelled');
    await assert.rejects(store.advance('alpha', op.id, owner, driver), /inactive/);
    const next = store.start('alpha', 'sample', owner, { revision: 3, key: 'next' });
    await store.advance('alpha', next.id, owner, driver);
    await store.advance('alpha', next.id, owner, driver);
    assert.throws(() => store.cancel('alpha', next.id, owner), /safely/);
  }));
test('IDP-01-036 project filtered bounded cursor listing', () =>
  fixture(({ store, create }) => {
    for (let i = 0; i < 103; i++) create('app-' + String(i).padStart(3, '0'));
    store.create('beta', foreign, input('foreign'));
    const a = store.list('alpha', owner),
      b = store.list('alpha', owner, { after: a.next }),
      c = store.list('alpha', owner, { after: b.next });
    assert.deepEqual([a.items.length, b.items.length, c.items.length], [50, 50, 3]);
    assert.equal(c.next, null);
    assert.equal(new Set([...a.items, ...b.items, ...c.items].map((x) => x.id)).size, 103);
    assert.equal(store.list('beta', foreign).items[0].id, 'foreign');
  }));
test('IDP-01-037 name/tag filters remain project scoped', () =>
  fixture(({ store, create }) => {
    create('one', { tags: ['node'] });
    create('two', { tags: ['react'] });
    store.create('beta', foreign, input('foreign'));
    assert.deepEqual(
      store.list('alpha', owner, { name: 'on', tag: 'node' }).items.map((x) => x.id),
      ['one'],
    );
    assert.throws(
      () => store.list('alpha', foreign),
      (e) => e.status === 403,
    );
    assert.throws(() => store.list('alpha', owner, { tag: ['node'] }), /Invalid/);
  }));
test('IDP-01-043 independent invalid transition and stale revision regression', () =>
  fixture(({ store, ready }) => {
    ready();
    for (const state of ['ready', 'draft', 'unknown'])
      assert.throws(
        () => store.transition('alpha', 'sample', owner, { revision: 3, state }),
        (e) => e.status === 409,
      );
    assert.throws(
      () => store.transition('alpha', 'sample', owner, { revision: 2, state: 'archived' }),
      (e) => e.status === 409,
    );
    assert.equal(store.read('alpha', 'sample', owner).revision, 3);
  }));
test('foreign and viewer mutation denial; no archived binding may start', () =>
  fixture(({ store, ready, db }) => {
    ready();
    for (const actor of [viewer, foreign, other])
      assert.throws(
        () => store.start('alpha', 'sample', actor, { revision: 3, key: 'operation-1' }),
        (e) => e.status === 403,
      );
    db.prepare("UPDATE software_releases SET status='archived' WHERE id='r1'").run();
    assert.throws(
      () => store.start('alpha', 'sample', owner, { revision: 3, key: 'operation-1' }),
      /eligible/,
    );
  }));
test('ambiguous side effect reconciles using same stable key before re-execution', () =>
  fixture(async ({ store, start }) => {
    const op = start();
    let key,
      calls = 0;
    const d = {
      execute: async (ctx) => {
        calls++;
        key = ctx.idempotencyKey;
        throw Error('response lost');
      },
      reconcile: async (ctx) => {
        assert.equal(ctx.idempotencyKey, key);
        return { state: 'complete', evidence: 'recovered-receipt' };
      },
    };
    assert.equal((await store.advance('alpha', op.id, owner, d)).steps[0].state, 'unknown');
    assert.equal(
      (await store.advance('alpha', op.id, owner, d)).steps[0].evidence,
      'recovered-receipt',
    );
    assert.equal(calls, 1);
  }));
test('expired lease is fenced against a late worker commit', () =>
  fixture(async ({ store, start, open, advanceClock }) => {
    const op = start(),
      { connection, service } = open();
    let release;
    try {
      const first = store.advance('alpha', op.id, owner, {
        execute: () =>
          new Promise((resolve) => {
            release = resolve;
          }),
        reconcile: driver.reconcile,
      });
      advanceClock(9000);
      const second = await service.advance('alpha', op.id, owner, {
        execute: async () => {
          throw Error('must reconcile');
        },
        reconcile: async () => ({ state: 'complete', evidence: 'observed' }),
      });
      assert.equal(second.steps[0].evidence, 'observed');
      release({ state: 'complete', evidence: 'late' });
      await assert.rejects(first, /lease expired/);
      assert.equal(store.operation('alpha', op.id, owner).steps[0].evidence, 'observed');
    } finally {
      connection.close();
    }
  }));

test('application directory search excludes archived and foreign rows, and bounds pages', () =>
  fixture(({ store, create, ready }) => {
    for (let i = 0; i < 51; i++) create('api-' + String(i).padStart(2, '0'));
    ready();
    store.transition('alpha', 'sample', owner, { revision: 3, state: 'archived' });
    assert.deepEqual(store.search('alpha', viewer, 'sample'), { items: [], next: null });
    store.create('beta', { ...owner, projects: ['beta'] }, input('foreign-api'));
    const first = store.search('alpha', viewer, 'API');
    assert.equal(first.items.length, 50);
    assert.equal(first.next, 'api-49');
    assert.deepEqual(store.search('alpha', viewer, 'api', first.next), {
      items: [{ id: 'api-50', name: 'api-50', state: 'draft' }],
      next: null,
    });
    assert.equal(store.search('alpha', viewer, 'node').items.length, 50);
    assert.throws(
      () => store.search('alpha', foreign, 'api'),
      (e) => e.status === 403,
    );
    assert.throws(
      () => store.search('alpha', { ...viewer, environments: ['production'] }, 'api'),
      (e) => e.status === 403,
    );
    assert.throws(() => store.search('alpha', viewer, ' '), /Invalid/);
  }));
