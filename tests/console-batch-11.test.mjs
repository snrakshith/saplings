import {
  reviewEvidence,
  snapshotEvidence,
} from '../platforms/podium/shared/templates/review-evidence.mjs';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import {
  Batch11,
  reviewSummary,
  targetKey,
} from '../platforms/podium/src/server/applications/batch-11.ts';
import { ApplicationLifecycle } from '../platforms/podium/src/server/applications/application-lifecycle.ts';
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
async function fixture(fn) {
  const db = new DatabaseSync(':memory:');
  db.exec(`
PRAGMA foreign_keys=ON;
CREATE TABLE projects(id TEXT PRIMARY KEY);INSERT INTO projects VALUES('alpha'),('beta');
CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id));
CREATE TABLE developer_teams(project_id TEXT,id TEXT,owner TEXT,PRIMARY KEY(project_id,id));INSERT INTO developer_teams VALUES('alpha','platform','alice'),('alpha','other','bob');
CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,owner TEXT,status TEXT,profile TEXT,digest TEXT,file_count INTEGER,PRIMARY KEY(project_id,id));
CREATE TABLE software_release_sources(project_id TEXT,release_id TEXT,plan TEXT,PRIMARY KEY(project_id,release_id));
CREATE TABLE infrastructure_deployments(target_key TEXT PRIMARY KEY,record TEXT);
CREATE TABLE sample_imports(project_id TEXT);
`);
  const lifecycle = new ApplicationLifecycle(db);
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
  lifecycle.create('alpha', alice, {
    id: 'sample',
    name: 'sample',
    team: 'platform',
    description: 'sample',
    tags: [],
  });
  try {
    return await fn({ db, service, lifecycle });
  } finally {
    db.close();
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
test('IDP-01-011 preview lists dependencies and IDP-01-012 blocks active deployments', () =>
  fixture(({ db, service }) => {
    db.prepare('INSERT INTO infrastructure_deployments VALUES(?,?)').run(
      targetKey(target),
      JSON.stringify({ status: 'applying' }),
    );
    db.exec("INSERT INTO tenants VALUES('alpha','t1')");
    const p = service.preview('alpha', admin);
    assert.deepEqual(p.tenants, ['t1']);
    assert.equal(p.deployments[0].status, 'applying');
    assert.throws(
      () => service.change('alpha', admin, { revision: 1, action: 'archive' }),
      /dependencies/,
    );
  }));
test('IDP-01-012 archive CAS, audit and IDP-01-013 restoration without ID reuse', () =>
  fixture(({ db, service }) => {
    assert.equal(
      service.change('alpha', admin, { revision: 1, action: 'archive' }).state,
      'archived',
    );
    assert.throws(() => db.exec("INSERT INTO tenants VALUES('alpha','t1')"), /archived/);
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
  }));
test('IDP-01-014 captures owners and IDP-01-015 independent approval', () =>
  fixture(({ service }) => {
    service.transfer('alpha', admin, { revision: 1, owner: 'alice' });
    const r = service.transfer('alpha', alice, { revision: 2, owner: 'bob' });
    assert.equal(service.pending('alpha', admin)[0].old_owner, 'alice');
    assert.equal(service.pending('alpha', admin)[0].new_owner, 'bob');
    assert.throws(
      () => service.approve('alpha', { ...admin, id: 'alice' }, { request: r.request }),
      /Independent/,
    );
    assert.equal(service.approve('alpha', admin, { request: r.request }).owner, 'bob');
    assert.throws(() => service.approve('alpha', admin, { request: r.request }));
  }));
test('IDP-01-006 persists wizard; IDP-01-016/017/020 exact version, packages and digest', () =>
  fixture(({ db, service, lifecycle }) => {
    const s = service.save('alpha', 'sample', alice, payload, catalog, [target]);
    assert.deepEqual(s.pin.completed, ['template', 'capabilities', 'review', 'target']);
    const reopened = new Batch11(db);
    assert.deepEqual(reopened.wizard('alpha', 'sample', alice), s);
    assert.throws(
      () =>
        service.save(
          'alpha',
          'sample',
          alice,
          { ...payload, revision: 2, digest: 'bad' },
          catalog,
          [target],
        ),
      /digest/,
    );
    assert.throws(
      () => lifecycle.bind('alpha', 'sample', alice, { revision: 2, tenant: null, release: null }),
      /immutable/,
    );
  }));
test('IDP-01-017/018 rejects unknown capability and mismatched installed version', () =>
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
test('IDP-01-019 review summary and IDP-01-022 host target scope', () =>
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
    assert.equal(
      reviewSummary(plan, []).packages[0].reason,
      'Package is not in the installed catalog.',
    );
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
  }));

test('IDP-01-006 restores partially completed wizard and IDP-01-022 rejects missing current target', () =>
  fixture(({ service }) => {
    const draft = service.save('alpha', 'sample', alice, { ...payload, target: null }, catalog, [
      target,
    ]);
    assert.equal(draft.pin.target, null);
    assert.deepEqual(service.wizard('alpha', 'sample', alice).pin.completed, [
      'template',
      'capabilities',
      'review',
    ]);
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
test('IDP-01-030/031/032 stage failure persists safe compensation and next action', () =>
  fixture(async ({ db, service, lifecycle }) => {
    db.exec("INSERT INTO tenants VALUES('alpha','t1')");
    service.save('alpha', 'sample', alice, payload, catalog, [target]);
    lifecycle.bind('alpha', 'sample', alice, { revision: 2, tenant: 't1', release: 'r1' });
    lifecycle.transition('alpha', 'sample', alice, { revision: 3, state: 'ready' });
    const op = lifecycle.start('alpha', 'sample', alice, { revision: 4, key: 'operation-1' });
    let ctx;
    const driver = {
      execute: async (c) => {
        ctx = c;
        return c.stage === 'review'
          ? { state: 'complete', evidence: 'review-receipt' }
          : { state: 'retryable', recovery: 'reconcile-provision' };
      },
      reconcile: async () => ({ state: 'absent' }),
    };
    await lifecycle.advance('alpha', op.id, alice, driver);
    const failed = await lifecycle.advance('alpha', op.id, alice, driver);
    assert.equal(ctx.reviewedWizard.digest, digest);
    assert.deepEqual(
      failed.steps.map((s) => s.progress.status),
      ['complete', 'failed', 'pending', 'pending'],
    );
    assert.match(failed.steps[1].progress.nextAction, /Reconcile/);
    assert.equal(failed.steps[1].progress.compensation.length, 3);
    const raw = JSON.parse(
      db.prepare('SELECT steps FROM idp_operations WHERE id=?').get(op.id).steps,
    );
    assert.equal(raw[1].progress.status, 'failed');
    assert.deepEqual(lifecycle.operation('alpha', op.id, alice), failed);
  }));
