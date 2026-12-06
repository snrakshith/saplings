import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const moduleUrl =
  process.env.SAPLINGS_BATCH12_LIFECYCLE_MODULE ??
  new URL('../dist/server/application-lifecycle.js', import.meta.url).href;
const { ApplicationLifecycle } = await import(moduleUrl);
const owner = {
  id: 'alice',
  role: 'editor',
  projects: ['alpha'],
  environments: ['shared', 'development'],
};
const app = { id: 'sample', name: 'sample', team: 'platform', description: 'Demo', tags: [] };
const request = { revision: 3, key: 'same-request', environment: 'development' };
function open(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
  return db;
}
function spawnWorker(mode, path, opId = '') {
  const child = fork(fileURLToPath(import.meta.url), ['worker', mode, path, opId], {
    execArgv: process.execArgv.filter((x) => x.startsWith('--experimental-')),
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  const result = once(child, 'message');
  const exit = once(child, 'exit');
  return { child, result, exit };
}
async function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-b12-process-')),
    path = join(dir, 'console.db'),
    db = open(path);
  db.exec(`CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('alpha');
CREATE TABLE developer_teams(project_id TEXT,id TEXT,owner TEXT,PRIMARY KEY(project_id,id)); INSERT INTO developer_teams VALUES('alpha','platform','alice');
CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','north');
CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,owner TEXT,status TEXT,PRIMARY KEY(project_id,id)); INSERT INTO software_releases VALUES('alpha','r1','sample','platform','published');
CREATE TABLE mock_receipts(key TEXT PRIMARY KEY,evidence TEXT NOT NULL);`);
  const service = new ApplicationLifecycle(db, () => 1000);
  const bind = () => {
    service.bind('alpha', 'sample', owner, { revision: 1, tenant: 'north', release: 'r1' });
    service.transition('alpha', 'sample', owner, { revision: 2, state: 'ready' });
  };
  try {
    await fn({ db, path, service, bind });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
if (process.argv[2] === 'worker') {
  const [, , , mode, path, opId] = process.argv,
    db = open(path),
    service = new ApplicationLifecycle(db, () => 1000);
  if (mode === 'crash') {
    await service.advance('alpha', opId, owner, {
      execute: async (ctx) => {
        db.prepare('INSERT INTO mock_receipts VALUES(?,?)').run(
          ctx.idempotencyKey,
          'provider-committed',
        );
        process.exit(73);
      },
      reconcile: async () => {
        throw Error('unexpected reconciliation');
      },
    });
    process.exit(74);
  }
  process.send({ ready: true });
  await once(process, 'message');
  let answer;
  try {
    const value =
      mode === 'create'
        ? service.create('alpha', owner, app)
        : service.start('alpha', 'sample', owner, request);
    answer = { id: value.id };
  } catch (e) {
    answer = { status: e.status ?? 500 };
  }
  db.close();
  process.send(answer, () => process.disconnect());
} else {
  test(
    'IDP-01-044 independent processes race for the same application and operation',
    { timeout: 15000 },
    () =>
      fixture(async ({ db, path, bind }) => {
        async function race(mode) {
          const workers = [spawnWorker(mode, path), spawnWorker(mode, path)];
          try {
            await Promise.all(workers.map((w) => w.result));
            const results = workers.map((w) => once(w.child, 'message'));
            workers.forEach((w) => w.child.send('go'));
            const values = (await Promise.all(results)).map(([v]) => v);
            assert.deepEqual(
              (await Promise.all(workers.map((w) => w.exit))).map(([code]) => code),
              [0, 0],
            );
            return values;
          } finally {
            workers.forEach((w) => {
              if (w.child.exitCode === null) w.child.kill();
            });
          }
        }
        const created = await race('create');
        assert.equal(created.filter((v) => v.id === 'sample').length, 1);
        assert.equal(created.filter((v) => v.status === 409).length, 1);
        bind();
        const ops = await race('start');
        assert.ok(ops[0].id);
        assert.equal(ops[0].id, ops[1].id);
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM idp_applications').get().n, 1);
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM idp_operations').get().n, 1);
      }),
  );
  test(
    'IDP-01-045 process exits after provider commit; expired lease reconciles without duplicate execution',
    { timeout: 15000 },
    () =>
      fixture(async ({ db, path, service, bind }) => {
        service.create('alpha', owner, app);
        bind();
        const op = service.start('alpha', 'sample', owner, request);
        const worker = spawnWorker('crash', path, op.id);
        try {
          const [code] = await worker.exit;
          assert.equal(code, 73);
        } finally {
          if (worker.child.exitCode === null) worker.child.kill();
        }
        assert.equal(service.operation('alpha', op.id, owner).steps[0].state, 'running');
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mock_receipts').get().n, 1);
        const recovered = new ApplicationLifecycle(db, () => 10000);
        let execution = 0;
        const result = await recovered.advance('alpha', op.id, owner, {
          execute: async () => {
            execution++;
            throw Error('duplicate side effect');
          },
          reconcile: async (ctx) => {
            const row = db
              .prepare('SELECT evidence FROM mock_receipts WHERE key=?')
              .get(ctx.idempotencyKey);
            return row ? { state: 'complete', evidence: row.evidence } : { state: 'absent' };
          },
        });
        assert.equal(result.steps[0].evidence, 'provider-committed');
        assert.equal(result.steps[0].attempt, 2);
        assert.equal(execution, 0);
        assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mock_receipts').get().n, 1);
      }),
  );
}
