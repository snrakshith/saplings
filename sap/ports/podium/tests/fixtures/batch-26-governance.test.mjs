import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import {
  deploymentBindings,
  artifactInput,
  preflightProjection,
  planSummary,
  InfrastructureGovernanceStore,
  hostInfrastructureGovernance,
} from '../../dist/server/infrastructure/infrastructure-governance.js';
import { summarizeTofuJson, localOpenTofu } from '../../dist/server/infrastructure/opentofu-host.js';
import { createInfisicalStatusReader } from '@saplings/infra';
const target = { project: 'app', environment: 'production', namespace: 'app-prod', name: 'api' };
const digest = 'a'.repeat(64),
  image = 'registry.example/app@sha256:' + digest;
test('binding exactness, immutable digest, preflight and redaction', () => {
  const lookup = deploymentBindings([{ target, workspace: 'prod' }]);
  assert.equal(lookup(target).workspace, 'prod');
  assert.throws(() => lookup({ ...target, name: 'other' }));
  assert.throws(() =>
    deploymentBindings([
      { target, workspace: 'prod' },
      { target: { ...target, name: 'other' }, workspace: 'prod' },
    ]),
  );
  assert.throws(() => artifactInput({ releaseId: 'r', sourceDigest: digest, image: 'app:latest' }));
  assert.deepEqual(artifactInput({ releaseId: 'r', sourceDigest: digest, image }), {
    releaseId: 'r',
    sourceDigest: digest,
    image,
  });
  assert.deepEqual(
    preflightProjection({
      resources: true,
      configuration: true,
      quota: false,
      dependencies: true,
      secret: 'hidden',
    }).map((c) => c.passed),
    [true, true, false, true],
  );
  assert.deepEqual(planSummary({ add: 1, change: 2, destroy: 0, replace: 1, secret: 'hidden' }), {
    add: 1,
    change: 2,
    destroy: 0,
    replace: 1,
  });
  assert.deepEqual(
    summarizeTofuJson({
      resource_changes: [
        { change: { actions: ['delete', 'create'], before: { password: 'never expose' } } },
      ],
    }),
    { add: 0, change: 0, destroy: 0, replace: 1 },
  );
});
test('approval, target, expiry and uncertain execution fences', () => {
  const db = new DatabaseSync(':memory:');
  let now = 1000;
  try {
    const store = new InfrastructureGovernanceStore(db, () => now),
      preview = { digest, summary: { add: 1, change: 0, destroy: 0, replace: 0 } };
    const p = store.createPlan(target, 'author', 'prod', preview);
    assert.throws(() => store.createPlan(target, 'other', 'prod', preview));
    assert.throws(() => store.transitionPlan(target, p.id, 1, digest, 'author', 'prod', 'approve'));
    assert.throws(() =>
      store.transitionPlan(
        { ...target, name: 'other' },
        p.id,
        1,
        digest,
        'reviewer',
        'prod',
        'approve',
      ),
    );
    assert.throws(() =>
      store.transitionPlan(target, p.id, 1, digest, 'reviewer', 'wrong', 'approve'),
    );
    const a = store.transitionPlan(target, p.id, 1, digest, 'reviewer', 'prod', 'approve');
    assert.throws(() => store.transitionPlan(target, p.id, 1, digest, 'reviewer', 'prod', 'claim'));
    now = a.expiresAt;
    assert.throws(() => store.transitionPlan(target, p.id, 2, digest, 'reviewer', 'prod', 'claim'));
    const q = store.createPlan(target, 'author', 'prod', preview);
    store.transitionPlan(target, q.id, 1, digest, 'reviewer', 'prod', 'approve');
    store.transitionPlan(target, q.id, 2, digest, 'reviewer', 'prod', 'claim');
    store.transitionPlan(target, q.id, 3, digest, 'reviewer', 'prod', 'uncertain');
    assert.throws(() => store.createPlan(target, 'author', 'prod', preview));
  } finally {
    db.close();
  }
});
test('reference revisions and exact scope never persist secret values', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = new InfrastructureGovernanceStore(db);
    assert.throws(() =>
      store.proposeReference(target, 'author', {
        name: 'database',
        path: '/prod/db',
        revision: 0,
        value: 'secret',
      }),
    );
    const p = store.proposeReference(target, 'author', {
      name: 'database',
      path: '/prod/db',
      revision: 0,
    });
    assert.throws(() =>
      store.approveReference(target, 'author', { name: p.name, path: p.path, revision: 1 }),
    );
    assert.throws(() =>
      store.approveReference(target, 'reviewer', { name: p.name, path: '/other', revision: 1 }),
    );
    assert.throws(() =>
      store.approveReference({ ...target, name: 'other' }, 'reviewer', {
        name: p.name,
        path: p.path,
        revision: 1,
      }),
    );
    assert.equal(
      store.approveReference(target, 'reviewer', { name: p.name, path: p.path, revision: 1 }).state,
      'approved',
    );
    assert.throws(() =>
      store.proposeReference(target, 'author', { name: p.name, path: '/new', revision: 1 }),
    );
  } finally {
    db.close();
  }
});
test('host preflight fails closed and only sends allowlisted operations', async () => {
  const sent = [];
  const host = hostInfrastructureGovernance(
    { endpoint: 'https://broker.example', bindings: [{ target, workspace: 'prod' }] },
    'x'.repeat(32),
    async (_url, opts) => {
      sent.push(JSON.parse(opts.body));
      return Response.json({
        resources: true,
        configuration: true,
        quota: false,
        dependencies: true,
      });
    },
  );
  await assert.rejects(
    host.preflight(
      target,
      {
        name: 'api',
        namespace: 'app-prod',
        environment: 'production',
        image,
        port: 3000,
        healthPath: '/health',
      },
      { releaseId: 'r', sourceDigest: digest, image },
    ),
    /preflight/,
  );
  assert.equal(sent[0].command, 'preflight');
  assert.throws(() =>
    localOpenTofu({ binary: 'tofu', cwd: '/tmp', planDirectory: '/tmp/plan', timeoutMs: 1000 }),
  );
});
test('Infisical redacted status distinguishes stale/current/unavailable', async () => {
  const binding = { target, context: 'cluster', syncName: 'sync' };
  let generation = 1,
    fail = false;
  const reader = createInfisicalStatusReader(
    async (args) => {
      assert.ok(!args.includes('secrets'));
      if (fail) throw Error('sensitive provider error');
      return {
        stdout: JSON.stringify({
          kind: 'InfisicalStaticSecret',
          metadata: { namespace: target.namespace, name: 'sync', generation: 2 },
          status: {
            observedGeneration: generation,
            conditions: [{ type: 'Ready', status: 'True', message: 'secret-value' }],
          },
        }),
        stderr: '',
      };
    },
    [binding],
  );
  const stale = await reader(target);
  assert.equal(stale.observation, 'stale');
  assert.ok(!JSON.stringify(stale).includes('secret-value'));
  generation = 2;
  assert.equal((await reader(target)).observation, 'current');
  fail = true;
  const unavailable = await reader(target);
  assert.equal(unavailable.available, false);
  assert.ok(!JSON.stringify(unavailable).includes('sensitive provider error'));
});
