import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApplicationLifecycle } from '../platforms/podium/src/server/applications/application-lifecycle.ts';
import { SoftwareReleaseStore } from '../platforms/podium/src/server/software-releases.ts';
import { createGoldenPathMockDriver } from '../platforms/podium/src/server/applications/application-golden-path-mock.ts';
import {
  runtimeObservation,
  healthView,
  handoff,
  stageMetric,
} from '../platforms/podium/src/server/applications/application-journey.ts';
import {
  journeyLink,
  readJourneyLink,
} from '../platforms/podium/src/web/catalog/golden-path-links.ts';

const owner = {
  id: 'alice',
  role: 'editor',
  projects: ['alpha'],
  environments: ['shared', 'development'],
};
const input = { id: 'sample', name: 'sample', team: 'platform', description: 'Demo', tags: [] };
const scope = {
  project: 'alpha',
  application: 'sample',
  tenant: 'north',
  release: 'r1',
  environment: 'development',
};
const observation = {
  ...scope,
  authenticated: true,
  status: 'healthy',
  mode: 'mock',
  observedAt: 1000,
  receipt: 'receipt',
};
const plan = {
  files: [
    { path: 'package.json', content: '{"dependencies":{"@saplings/sdk":"1.0.0"}}' },
    {
      path: 'api/package.json',
      content: '{"dependencies":{"@saplings/sdk":"1.0.0","express":"5.0.0"}}',
    },
    { path: 'README.md', content: '# Demo' },
  ],
  commands: ['pnpm install', 'pnpm dev'],
  notes: [],
};
const ok = async (ctx) => ({ state: 'complete', evidence: ctx.stage + '-receipt' });

async function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'batch12-')),
    path = join(dir, 'console.sqlite');
  const db = new DatabaseSync(path);
  let now = 1000;
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
  CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('alpha'),('beta');
  CREATE TABLE developer_teams(project_id TEXT,id TEXT,owner TEXT,PRIMARY KEY(project_id,id)); INSERT INTO developer_teams VALUES('alpha','platform','alice'),('beta','platform','bob');
  CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','north'),('beta','foreign');
  CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,owner TEXT,status TEXT,PRIMARY KEY(project_id,id)); INSERT INTO software_releases VALUES('alpha','r1','sample','platform','published'),('alpha','r2','sample','platform','published');
  CREATE TABLE mock_receipts(key TEXT PRIMARY KEY, evidence TEXT NOT NULL);`);
  const store = new ApplicationLifecycle(db, () => now);
  const open = () => {
    const connection = new DatabaseSync(path);
    connection.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
    return { connection, service: new ApplicationLifecycle(connection, () => now) };
  };
  const ready = () => {
    store.create('alpha', owner, input);
    store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'north', release: 'r1' });
    return store.transition('alpha', 'sample', owner, { revision: 2, state: 'ready' });
  };
  const start = () => {
    ready();
    return store.start('alpha', 'sample', owner, {
      revision: 3,
      key: 'request-1',
      environment: 'development',
    });
  };
  try {
    await fn({
      db,
      store,
      open,
      ready,
      start,
      now: () => now,
      advanceClock: (ms) => {
        now += ms;
      },
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
test('IDP-01-033 commands derive from exact reviewed plan', () => {
  assert.deepEqual(handoff(plan).commands, plan.commands);
  assert.deepEqual(handoff(plan).readmes, ['README.md']);
});
test('IDP-01-034 connection evidence requires authenticated exact scope', () => {
  assert.deepEqual(runtimeObservation(observation, scope, 1000), observation);
  for (const patch of [
    { authenticated: false },
    { tenant: 'south' },
    { release: 'r2' },
    { environment: 'production' },
    { observedAt: 1001 },
  ])
    assert.throws(() => runtimeObservation({ ...observation, ...patch }, scope, 1000));
});
test('IDP-01-035 stale and future health becomes unknown', () => {
  assert.equal(healthView(observation, scope, 1000).status, 'healthy');
  assert.equal(healthView(observation, scope, 301000).status, 'unknown');
  assert.equal(healthView(observation, scope, 999).status, 'unknown');
  assert.equal(healthView(observation, { ...scope, release: 'r2' }, 1000).status, 'unknown');
  assert.equal(healthView(null, scope, 1000).status, 'unknown');
});
test('IDP-01-038 deep link round trip retains all scope and rejects ambiguous input', () => {
  const link = {
    project: 'alpha',
    app: 'sample',
    tenant: 'north',
    release: 'r1',
    environment: 'development',
    view: 'environment',
  };
  assert.deepEqual(readJourneyLink(journeyLink(link)), link);
  assert.equal(readJourneyLink(journeyLink(link) + '&project=beta'), null);
  assert.equal(readJourneyLink(journeyLink({ ...link, environment: 'invalid' })), null);
});
test('IDP-01-039 direct dependency summary merges manifest paths only', () => {
  const deps = handoff(plan).dependencies;
  assert.equal(deps.length, 2);
  assert.deepEqual(deps[0].manifests, ['package.json', 'api/package.json']);
});
test('IDP-01-040 metrics contain only stage, outcome, attempt and duration', () => {
  assert.deepEqual(stageMetric('deploy', 'complete', 100, 155, 2), {
    stage: 'deploy',
    outcome: 'complete',
    durationMs: 55,
    attempt: 2,
  });
  assert.throws(() => stageMetric('secret', 'complete', 1, 2, 1));
});
test('IDP-01-034/035/040 scoped connect evidence and metrics persist across reopen and expire', () =>
  fixture(async ({ store, start, open, now, advanceClock }) => {
    const op = start();
    const driver = createGoldenPathMockDriver(now);
    for (let i = 0; i < 4; i++) {
      advanceClock(5);
      await store.advance('alpha', op.id, owner, driver);
    }
    const { connection, service } = open();
    try {
      const view = service.journey('alpha', 'sample', owner);
      assert.equal(view.operation.state, 'complete');
      assert.equal(view.health.status, 'healthy');
      assert.equal(view.health.mode, 'mock');
      assert.equal(view.environment, 'development');
      assert.equal(view.metrics.length, 4);
      assert.ok(
        view.metrics.every(
          (m) => Object.keys(m).sort().join(',') === 'attempt,durationMs,outcome,stage',
        ),
      );
      advanceClock(300000);
      assert.equal(service.journey('alpha', 'sample', owner).health.status, 'unknown');
    } finally {
      connection.close();
    }
  }));
test('IDP-01-044 two independent connections contend for one app and one operation', () =>
  fixture(async ({ store, db, open }) => {
    const { connection, service } = open();
    try {
      const results = await Promise.allSettled([
        Promise.resolve().then(() => store.create('alpha', owner, input)),
        Promise.resolve().then(() => service.create('alpha', owner, input)),
      ]);
      assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1);
      assert.equal(
        results.filter((x) => x.status === 'rejected' && x.reason.status === 409).length,
        1,
      );
      store.bind('alpha', 'sample', owner, { revision: 1, tenant: 'north', release: 'r1' });
      store.transition('alpha', 'sample', owner, { revision: 2, state: 'ready' });
      const args = { revision: 3, key: 'same-key', environment: 'development' };
      const [a, b] = await Promise.all([
        Promise.resolve().then(() => store.start('alpha', 'sample', owner, args)),
        Promise.resolve().then(() => service.start('alpha', 'sample', owner, args)),
      ]);
      assert.equal(a.id, b.id);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM idp_applications').get().n, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM idp_operations').get().n, 1);
    } finally {
      connection.close();
    }
  }));
test('IDP-01-045 provider receipt survives a lost response and new connection without duplicate side effect', () =>
  fixture(async ({ store, start, db, open }) => {
    const op = start();
    let execute = 0;
    const driver = {
      execute: async (ctx) => {
        execute++;
        db.prepare('INSERT INTO mock_receipts VALUES(?,?)').run(
          ctx.idempotencyKey,
          'durable-receipt',
        );
        throw Error('response lost after provider commit');
      },
      reconcile: async () => {
        throw Error('unused');
      },
    };
    assert.equal((await store.advance('alpha', op.id, owner, driver)).steps[0].state, 'unknown');
    const { connection, service } = open();
    try {
      const recovered = await service.advance('alpha', op.id, owner, {
        execute: async () => {
          execute++;
          throw Error('duplicate side effect');
        },
        reconcile: async (ctx) => {
          const row = connection
            .prepare('SELECT evidence FROM mock_receipts WHERE key=?')
            .get(ctx.idempotencyKey);
          return row ? { state: 'complete', evidence: row.evidence } : { state: 'absent' };
        },
      });
      assert.equal(recovered.steps[0].evidence, 'durable-receipt');
      assert.equal(execute, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mock_receipts').get().n, 1);
    } finally {
      connection.close();
    }
  }));
test('IDP-01-046 failed stage resumes and completed stage is not repeated', () =>
  fixture(async ({ store, start, open }) => {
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
      reconcile: async () => ({ state: 'absent' }),
    };
    await store.advance('alpha', op.id, owner, d);
    await store.advance('alpha', op.id, owner, d);
    const { connection, service } = open();
    try {
      await service.advance('alpha', op.id, owner, d);
      await service.advance('alpha', op.id, owner, d);
      await service.advance('alpha', op.id, owner, d);
      assert.deepEqual(calls, ['review', 'provision', 'provision', 'deploy', 'connect']);
      assert.equal(keys[0], keys[1]);
      assert.equal(service.operation('alpha', op.id, owner).state, 'complete');
    } finally {
      connection.close();
    }
  }));
test('IDP-01-048 viewer, foreign project, and environment denial', () =>
  fixture(async ({ store, start, db }) => {
    const op = start();
    for (const actor of [
      { ...owner, role: 'viewer' },
      { ...owner, projects: ['beta'] },
      { ...owner, environments: ['shared', 'production'] },
    ]) {
      assert.throws(
        () =>
          store.start('alpha', 'sample', actor, {
            revision: 3,
            key: 'another',
            environment: 'development',
          }),
        (e) => e.status === 403,
      );
      await assert.rejects(
        store.advance('alpha', op.id, actor, {
          execute: ok,
          reconcile: async () => ({ state: 'absent' }),
        }),
        (e) => e.status === 403,
      );
    }
    assert.throws(
      () => store.journey('alpha', 'sample', { ...owner, projects: ['beta'] }),
      (e) => e.status === 403,
    );
    assert.throws(
      () => store.journey('alpha', 'sample', { ...owner, environments: ['shared'] }),
      (e) => e.status === 403,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM idp_journey_metrics').get().n, 0);
  }));
test('IDP-02-008 draft, exact source and event are atomic under source and event write failures', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE developer_teams(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id));
INSERT INTO developer_teams(project_id,id) VALUES ('alpha','platform');
CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,version TEXT,owner TEXT,profile TEXT,digest TEXT,file_count INTEGER,revision INTEGER DEFAULT 1,status TEXT,created_by TEXT,created_at TEXT,decided_by TEXT,decided_at TEXT,PRIMARY KEY(project_id,id),UNIQUE(project_id,name,version));
CREATE TABLE software_release_sources(project_id TEXT,release_id TEXT,plan TEXT,PRIMARY KEY(project_id,release_id),FOREIGN KEY(project_id,release_id) REFERENCES software_releases(project_id,id));
CREATE TABLE software_release_events(project_id TEXT,release_id TEXT,revision INTEGER,action TEXT,actor TEXT,at TEXT,PRIMARY KEY(project_id,release_id,revision),FOREIGN KEY(project_id,release_id) REFERENCES software_releases(project_id,id));`);
    const store = new SoftwareReleaseStore(db);
    const draft = {
      name: 'sample',
      version: '1.0.0',
      owner: 'platform',
      profile: 'node',
      digest: createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
      fileCount: plan.files.length,
    };
    const counts = () =>
      ['software_releases', 'software_release_sources', 'software_release_events'].map(
        (t) => db.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n,
      );
    for (const table of ['software_release_sources', 'software_release_events']) {
      db.exec(
        'CREATE TRIGGER fail_insert BEFORE INSERT ON ' +
          table +
          " BEGIN SELECT RAISE(ABORT,'forced rollback'); END;",
      );
      assert.throws(() => store.create('alpha', 'alice', draft, plan), /forced rollback/);
      assert.deepEqual(counts(), [0, 0, 0]);
      db.exec('DROP TRIGGER fail_insert');
    }
    const created = store.create('alpha', 'alice', draft, plan);
    assert.deepEqual(counts(), [1, 1, 1]);
    assert.deepEqual(store.source('alpha', created.id).plan, plan);
    assert.equal(store.source('alpha', created.id).release.digest, draft.digest);
  } finally {
    db.close();
  }
});
