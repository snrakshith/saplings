import {
  reviewEvidence,
  snapshotEvidence,
} from '../platforms/podium/shared/templates/review-evidence.mjs';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Batch11,
  reviewSummary,
  targetKey,
} from '../platforms/podium/src/server/applications/batch-11.ts';
const admin = { id: 'admin', role: 'admin', projects: [] };
const alice = {
  id: 'alice',
  role: 'editor',
  projects: ['alpha'],
  environments: ['shared', 'production'],
};
const target = { project: 'alpha', environment: 'production', namespace: 'apps', name: 'sample' };
const catalog = [{ name: '@saplings/sdk', version: '1.0.0' }];
const plan = {
  files: [
    {
      path: 'package.json',
      content: JSON.stringify({ dependencies: { '@saplings/sdk': '1.0.0' } }),
    },
  ],
  commands: ['pnpm install'],
  notes: [],
};
const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
const evidence = reviewEvidence(
  plan,
  'node',
  snapshotEvidence({ sourceCommit: 'a'.repeat(40), packages: [] }),
  [],
  { roots: [], nodes: [], edges: [] },
);
const approved = (version) => ({
  id: 'node',
  version,
  state: 'approved',
  digest,
  plan,
  evidence,
  approvedReviewSha256: evidence.reviewSha256,
});
function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'batch11-'));
  const path = join(dir, 'db.sqlite');
  const db = new DatabaseSync(path);
  db.exec(`
PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE projects(id TEXT PRIMARY KEY);INSERT INTO projects VALUES('alpha'),('beta');
CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id));
CREATE TABLE developer_teams(project_id TEXT,id TEXT,owner TEXT,PRIMARY KEY(project_id,id));INSERT INTO developer_teams VALUES('alpha','platform','alice'),('alpha','other','bob');
CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,owner TEXT,status TEXT,profile TEXT,digest TEXT,file_count INTEGER,PRIMARY KEY(project_id,id));
CREATE TABLE software_release_sources(project_id TEXT,release_id TEXT,plan TEXT,PRIMARY KEY(project_id,release_id));
CREATE TABLE infrastructure_deployments(target_key TEXT PRIMARY KEY,record TEXT);
CREATE TABLE sample_imports(project_id TEXT);
CREATE TABLE idp_applications(project_id TEXT,id TEXT,name TEXT,team TEXT,revision INTEGER,state TEXT,release TEXT,PRIMARY KEY(project_id,id));
INSERT INTO idp_applications VALUES('alpha','sample','sample','platform',1,'draft',NULL);
CREATE TABLE idp_operations(project_id TEXT,app TEXT,state TEXT);
`);
  const service = new Batch11(db, () => 100);
  db.prepare('INSERT INTO software_releases VALUES(?,?,?,?,?,?,?,?)').run(
    'alpha',
    'r1',
    'sample',
    'platform',
    'published',
    'node',
    digest,
    1,
  );
  db.prepare('INSERT INTO software_release_sources VALUES(?,?,?)').run(
    'alpha',
    'r1',
    JSON.stringify(plan),
  );
  db.prepare('INSERT INTO batch9_template_versions VALUES(?,?,?,?)').run(
    'node',
    '1.0.0',
    1,
    JSON.stringify(approved('1.0.0')),
  );
  try {
    return fn({ db, service, path });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
const payload = {
  revision: 1,
  release: 'r1',
  version: '1.0.0',
  digest,
  reviewSha256: evidence.reviewSha256,
  packages: ['@saplings/sdk'],
  target: targetKey(target),
};
test('011: dependency preview scoped to project', () =>
  fixture(({ db, service }) => {
    db.prepare('INSERT INTO infrastructure_deployments VALUES(?,?)').run(
      targetKey(target),
      JSON.stringify({ status: 'applying' }),
    );
    db.exec("INSERT INTO tenants VALUES('alpha','t1'),('beta','t2')");
    const p = service.preview('alpha', admin);
    assert.deepEqual(p.tenants, ['t1']);
    assert.equal(p.deployments[0].status, 'applying');
    assert.throws(() => service.preview('beta', alice), /denied/);
  }));
test('012: active deployment independently blocks archive', () =>
  fixture(({ db, service }) => {
    db.prepare('INSERT INTO infrastructure_deployments VALUES(?,?)').run(
      targetKey(target),
      JSON.stringify({ status: 'applying' }),
    );
    assert.throws(
      () => service.change('alpha', admin, { revision: 1, action: 'archive' }),
      /dependencies/,
    );
    assert.equal(service.state('alpha').state, 'active');
  }));
test('012/013: archive CAS, durable fencing, immutable audit and restoration', () =>
  fixture(({ db, service, path }) => {
    assert.equal(
      service.change('alpha', admin, { revision: 1, action: 'archive' }).state,
      'archived',
    );
    const other = new DatabaseSync(path);
    try {
      assert.throws(() => other.exec("INSERT INTO tenants VALUES('alpha','t1')"), /archived/);
      assert.throws(
        () =>
          other
            .prepare('INSERT INTO infrastructure_deployments VALUES(?,?)')
            .run(targetKey(target), JSON.stringify({ status: 'proposed' })),
        /archived/,
      );
      assert.throws(
        () => service.change('alpha', admin, { revision: 1, action: 'restore' }),
        /revision/,
      );
      assert.equal(
        service.change('alpha', admin, { revision: 2, action: 'restore' }).state,
        'active',
      );
      assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get().n, 2);
      assert.equal(db.prepare('SELECT count(*) AS n FROM idp_project_events').get().n, 2);
      assert.throws(() => db.exec('DELETE FROM idp_project_events'), /immutable/);
      other.exec("INSERT INTO tenants VALUES('alpha','t1')");
    } finally {
      other.close();
    }
  }));
test('014: ownership request captures exact owners', () =>
  fixture(({ service }) => {
    service.transfer('alpha', admin, { revision: 1, owner: 'alice' });
    const r = service.transfer('alpha', alice, { revision: 2, owner: 'bob' });
    assert.equal(service.pending('alpha', admin)[0].old_owner, 'alice');
    assert.equal(service.pending('alpha', admin)[0].new_owner, 'bob');
    assert.ok(r.request);
  }));
test('015: independent approval, replay denied', () =>
  fixture(({ service }) => {
    service.transfer('alpha', admin, { revision: 1, owner: 'alice' });
    const r = service.transfer('alpha', alice, { revision: 2, owner: 'bob' });
    assert.throws(
      () => service.approve('alpha', { ...admin, id: 'alice' }, { request: r.request }),
      /Independent/,
    );
    assert.equal(service.approve('alpha', admin, { request: r.request }).owner, 'bob');
    assert.throws(() => service.approve('alpha', admin, { request: r.request }));
  }));
test('006: partial wizard persists across SQLite connections', () =>
  fixture(({ service, path }) => {
    const s = service.save('alpha', 'sample', alice, { ...payload, target: null }, catalog, [
      target,
    ]);
    assert.deepEqual(s.pin.completed, ['template', 'capabilities', 'review']);
    const db = new DatabaseSync(path);
    try {
      assert.deepEqual(new Batch11(db).wizard('alpha', 'sample', alice), s);
    } finally {
      db.close();
    }
  }));
test('016: immutable version and artifact, even if another version is approved', () =>
  fixture(({ db, service }) => {
    service.save('alpha', 'sample', alice, payload, catalog, [target]);
    db.prepare('INSERT INTO batch9_template_versions VALUES(?,?,?,?)').run(
      'node',
      '2.0.0',
      1,
      JSON.stringify(approved('2.0.0')),
    );
    assert.throws(
      () =>
        service.save(
          'alpha',
          'sample',
          alice,
          { ...payload, revision: 2, version: '2.0.0' },
          catalog,
          [target],
        ),
      /immutable/,
    );
  }));
test('017: selected packages must match canonical manifest', () =>
  fixture(({ service }) => {
    assert.throws(
      () =>
        service.save(
          'alpha',
          'sample',
          alice,
          { ...payload, packages: ['@saplings/unknown'] },
          catalog,
          [target],
        ),
      /Selected packages/,
    );
    assert.deepEqual(
      service.save('alpha', 'sample', alice, payload, catalog, [target]).pin.packages,
      ['@saplings/sdk'],
    );
  }));
test('018: missing and incompatible catalog versions fail closed', () =>
  fixture(({ service }) => {
    assert.throws(
      () => service.save('alpha', 'sample', alice, payload, [], [target]),
      /compatibility/,
    );
    assert.throws(
      () =>
        service.save(
          'alpha',
          'sample',
          alice,
          payload,
          [{ name: '@saplings/sdk', version: '2.0.0' }],
          [target],
        ),
      /compatibility/,
    );
  }));
test('019: summary returns reviewed file count, commands, packages', () =>
  fixture(({ service }) => {
    const r = service.review(
      'alpha',
      'sample',
      alice,
      { release: 'r1', version: '1.0.0' },
      catalog,
    );
    assert.equal(r.fileCount, 1);
    assert.deepEqual(r.commands, ['pnpm install']);
    assert.equal(r.packages[0].reason, null);
    assert.equal(
      reviewSummary(plan, []).packages[0].reason,
      'Package is not in the installed catalog.',
    );
  }));
test('020: tampered source and wrong digest rejected', () =>
  fixture(({ db, service }) => {
    assert.throws(
      () =>
        service.save('alpha', 'sample', alice, { ...payload, digest: 'bad' }, catalog, [target]),
      /digest/,
    );
    service.save('alpha', 'sample', alice, payload, catalog, [target]);
    db.prepare('UPDATE software_release_sources SET plan=?').run(
      JSON.stringify({ ...plan, commands: ['changed'] }),
    );
    assert.throws(() => service.assertExecution('alpha', 'sample', alice, [target]), /source/);
  }));
test('022: arbitrary target rejected, host configuration revalidated', () =>
  fixture(({ service }) => {
    assert.throws(
      () =>
        service.save(
          'alpha',
          'sample',
          alice,
          { ...payload, target: 'https://untrusted' },
          catalog,
          [target],
        ),
      /host-configured/,
    );
    assert.throws(
      () =>
        service.save('alpha', 'sample', alice, payload, catalog, [{ ...target, project: 'beta' }]),
      /host-configured/,
    );
    service.save('alpha', 'sample', alice, { ...payload, target: null }, catalog, [target]);
    assert.throws(
      () => service.assertExecution('alpha', 'sample', alice, [target]),
      /not currently configured/,
    );
    service.save('alpha', 'sample', alice, { ...payload, revision: 2 }, catalog, [target]);
    assert.throws(
      () => service.assertExecution('alpha', 'sample', alice, []),
      /not currently configured/,
    );
    assert.doesNotThrow(() => service.assertExecution('alpha', 'sample', alice, [target]));
  }));

test('reviewed candidates reject legacy evidence and execution rechecks current approval', () =>
  fixture(({ db, service }) => {
    db.prepare('INSERT INTO batch9_template_versions VALUES(?,?,?,?)').run(
      'node',
      '2.0.0',
      1,
      JSON.stringify({ state: 'approved', digest, plan }),
    );
    assert.deepEqual(
      service.reviewedCandidates('alpha', 'sample', alice, 'r1').map((v) => v.version),
      ['1.0.0'],
    );
    assert.throws(
      () =>
        service.save(
          'alpha',
          'sample',
          alice,
          { ...payload, reviewSha256: '0'.repeat(64) },
          catalog,
          [target],
        ),
      /Review digest/,
    );
    service.save('alpha', 'sample', alice, payload, catalog, [target]);
    db.prepare('UPDATE batch9_template_versions SET data=? WHERE id=? AND version=?').run(
      JSON.stringify({ ...approved('1.0.0'), state: 'deprecated' }),
      'node',
      '1.0.0',
    );
    assert.throws(() => service.assertExecution('alpha', 'sample', alice, [target]), /approval/);
  }));
