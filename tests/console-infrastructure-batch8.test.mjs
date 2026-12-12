import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createDeploymentController,
  createMemoryDeploymentStore,
  createMockDeploymentProvider,
  deploymentKey,
} from '../packages/infra/dist/index.js';
import {
  createAwsInventoryReader,
  resourceDependencyGraph,
  workloadHealth,
  createKubernetesDiagnostics,
  deploymentHistory,
  remediationPreview,
  rollbackVerification,
  readinessRunner,
} from '../platforms/podium/src/server/infrastructure/infrastructure-batch8.ts';
import {
  createBatch8AwsFixture,
  createBatch8DeploymentFixture,
} from '../platforms/podium/tests/fixtures/infrastructure-batch8.mjs';

const target = {
  project: 'portal',
  environment: 'development',
  namespace: 'portal-app',
  name: 'api',
};
const workload = {
  name: target.name,
  namespace: target.namespace,
  environment: target.environment,
  image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
  port: 3000,
  healthPath: '/health',
};
const author = { id: 'author' },
  reviewer = { id: 'reviewer' };
function setup() {
  const fixture = createBatch8DeploymentFixture(createMockDeploymentProvider),
    store = createMemoryDeploymentStore();
  const authorize = (actor, action, t) =>
    t.project === target.project &&
    t.environment === target.environment &&
    (action === 'approve' ? actor.id === reviewer.id : [author.id, reviewer.id].includes(actor.id));
  return {
    fixture,
    store,
    authorize,
    controller: createDeploymentController(store, fixture.provider, authorize),
  };
}
async function approved(c, w = workload) {
  const p = await c.propose(author, target, w);
  return c.approve(reviewer, target, p.revision);
}
async function deploy(c, w = workload) {
  const a = await approved(c, w);
  return c.execute(reviewer, target, a.revision);
}
test('IDP-09-017 five AWS services', async () => {
  const f = createBatch8AwsFixture(),
    read = createAwsInventoryReader([f.scope], f.read);
  for (const s of ['vpc', 'subnet', 'ec2', 'eks', 'rds'])
    assert.ok((await read(f.scope, s)).items.length);
});
test('IDP-09-018 bounded service pagination', async () => {
  const f = createBatch8AwsFixture(),
    read = createAwsInventoryReader([f.scope], f.read);
  const a = await read(f.scope, 'subnet', 1),
    b = await read(f.scope, 'subnet', 1, a.next);
  assert.notEqual(a.items[0].id, b.items[0].id);
  assert.equal(b.next, null);
  await assert.rejects(read(f.scope, 'ec2', 1, a.next));
  await assert.rejects(read(f.scope, 'vpc', 101));
  const [payload, signature] = JSON.parse(a.next);
  const changed = JSON.parse(payload);
  changed[2] = '999';
  await assert.rejects(
    read(f.scope, 'subnet', 1, JSON.stringify([JSON.stringify(changed), signature])),
    /signature/,
  );
  const stableKey = Buffer.alloc(32, 4),
    first = createAwsInventoryReader([f.scope], f.read, stableKey),
    second = createAwsInventoryReader([f.scope], f.read, stableKey);
  const stable = await first(f.scope, 'subnet', 1);
  assert.equal((await second(f.scope, 'subnet', 1, stable.next)).next, null);
});
test('IDP-09-019 account region and response isolation', async () => {
  const f = createBatch8AwsFixture(),
    read = createAwsInventoryReader([f.scope], f.read);
  await assert.rejects(read({ ...f.scope, account: '222222222222' }, 'vpc'));
  await assert.rejects(read({ ...f.scope, region: 'us-east-1' }, 'vpc'));
  assert.equal(f.calls.length, 0);
  await assert.rejects(
    createAwsInventoryReader([f.scope], async () => ({
      items: [{ ...f.records[0], region: 'us-east-1' }],
      next: null,
    }))(f.scope, 'vpc'),
  );
});
test('IDP-09-020 dependency relationships and cycle detection', () => {
  const f = createBatch8AwsFixture(),
    g = resourceDependencyGraph([
      ...f.records.map((r) => ({ ...r, kind: r.service })),
      { id: 'deployment/api', kind: 'workload', dependencies: ['eks-01'] },
    ]);
  assert.ok(g.edges.some((e) => e.from === 'deployment/api' && e.to === 'eks-01' && e.resolved));
  assert.ok(g.edges.some((e) => e.from === 'subnet-01' && e.to === 'vpc-01' && e.resolved));
  assert.throws(() => resourceDependencyGraph([{ id: 'a', kind: 'vpc', dependencies: ['a'] }]));
});
test('IDP-09-021 health requires current generation and replicas', () => {
  const raw = {
    kind: 'Deployment',
    metadata: { name: target.name, namespace: target.namespace, generation: 2 },
    spec: { replicas: 2 },
    status: { observedGeneration: 2, readyReplicas: 2, updatedReplicas: 2 },
  };
  assert.equal(workloadHealth(raw, target).status, 'healthy');
  assert.equal(
    workloadHealth({ ...raw, status: { ...raw.status, observedGeneration: 1 } }, target).status,
    'unknown',
  );
  assert.equal(
    workloadHealth(
      {
        ...raw,
        status: {
          ...raw.status,
          conditions: [
            { type: 'Progressing', status: 'False', reason: 'ProgressDeadlineExceeded' },
          ],
        },
      },
      target,
    ).status,
    'failed',
  );
  assert.throws(() => workloadHealth(raw, { ...target, name: 'other' }));
});
test('IDP-09-022 only configured namespaces', async () => {
  const calls = [];
  const d = createKubernetesDiagnostics(
    async (args) => {
      calls.push(args);
      return {
        stdout: JSON.stringify({
          kind: 'Namespace',
          metadata: { name: args[4] },
          status: { phase: 'Active' },
        }),
      };
    },
    [
      { target, context: 'dev' },
      { target: { ...target, namespace: 'second' }, context: 'dev' },
      { target: { ...target, environment: 'production' }, context: 'prod' },
    ],
  );
  assert.equal((await d.namespaces(target)).length, 2);
  assert.ok(calls.every((a) => a[1] === 'dev'));
  await assert.rejects(d.namespaces({ ...target, project: 'other' }));
});
test('IDP-09-023 rollout deadline and uncertain state', async () => {
  const calls = [],
    r = readinessRunner(async (args) => {
      calls.push(args);
      throw Error('deadline');
    }, 5);
  await assert.rejects(r(['rollout', 'status', 'deployment/api', '--timeout=300s']));
  assert.ok(calls[0].includes('--timeout=5s'));
  await assert.rejects(r(['rollout', 'status', 'deployment/api']));
  assert.ok(calls[1].includes('--timeout=5s'));
  assert.throws(
    () => r(['rollout', 'status', 'deployment/api', '--timeout=300s', '--timeout=1s']),
    /timeout arguments/,
  );
  const { fixture, controller } = setup();
  fixture.fail('timeout');
  const state = await deploy(controller);
  assert.equal(state.status, 'uncertain');
  await assert.rejects(controller.reconcile(reviewer, target, state.revision));
});
test('IDP-09-024 independently approved rollback verifies restored digest and match', async () => {
  const { controller, fixture } = setup();
  await deploy(controller);
  const b = await deploy(controller, {
    ...workload,
    image: workload.image.replace(/a{64}$/, 'b'.repeat(64)),
  });
  const p = await controller.proposeRollback(author, target, b.revision);
  await assert.rejects(controller.execute(reviewer, target, p.revision));
  const a = await controller.approve(reviewer, target, p.revision);
  await controller.execute(reviewer, target, a.revision);
  assert.equal(
    (await rollbackVerification(controller, author, target, workload.image)).verified,
    true,
  );
  const health = async () =>
    workloadHealth(
      {
        kind: 'Deployment',
        metadata: { name: target.name, namespace: target.namespace, generation: 3 },
        spec: {
          replicas: 1,
          template: { spec: { containers: [{ name: target.name, image: workload.image }] } },
        },
        status: { observedGeneration: 3, readyReplicas: 1, updatedReplicas: 1 },
      },
      target,
    );
  assert.equal(
    (await rollbackVerification(controller, author, target, workload.image, health)).verified,
    true,
  );
  assert.equal(
    (
      await rollbackVerification(controller, author, target, workload.image, async () => ({
        ...(await health()),
        status: 'failed',
      }))
    ).verified,
    false,
  );
  assert.equal(
    (
      await rollbackVerification(controller, author, target, workload.image, async () => ({
        ...(await health()),
        observedImage: 'other',
      }))
    ).verified,
    false,
  );
  fixture.mock.drift(target);
  assert.equal(
    (await rollbackVerification(controller, author, target, workload.image)).verified,
    false,
  );
});
test('IDP-09-025 remediation preview is current and read only', async () => {
  const { controller, fixture } = setup(),
    r = await deploy(controller);
  await assert.rejects(remediationPreview(controller, author, target, r.revision));
  fixture.mock.drift(target);
  const p = await remediationPreview(controller, author, target, r.revision);
  assert.ok(p.requiresApproval && p.diff.length);
  assert.equal((await controller.inspect(author, target)).record.revision, r.revision);
  assert.equal(fixture.mock.applyCount, 1);
  await assert.rejects(remediationPreview(controller, author, target, r.revision - 1));
});
test('IDP-09-026 keyset history bounded and scoped', () => {
  const rows = [1, 2, 3].map((revision) => ({
    target,
    revision,
    status: 'deployed',
    requestedBy: 'author',
    workload,
  }));
  const read = (key, after, limit) => rows.filter((r) => r.revision > after).slice(0, limit);
  const a = deploymentHistory(read, target, 2),
    b = deploymentHistory(read, target, 2, a.next);
  assert.deepEqual(
    a.items.map((r) => r.revision),
    [1, 2],
  );
  assert.deepEqual(
    b.items.map((r) => r.revision),
    [3],
  );
  assert.equal(b.next, null);
  assert.throws(() => deploymentHistory(read, { ...target, name: 'other' }, 2, a.next));
});
test('IDP-09-027 partial timeout before-apply and drift faults', async () => {
  for (const mode of ['partial', 'timeout', 'before']) {
    const { fixture, controller } = setup();
    fixture.fail(mode);
    assert.equal((await deploy(controller)).status, 'uncertain');
    assert.equal(fixture.mock.applyCount, mode === 'before' ? 0 : 1);
  }
  const { fixture, controller } = setup();
  await deploy(controller);
  fixture.mock.drift(target);
  assert.equal((await controller.inspect(author, target)).drifted, true);
});
test('IDP-09-028 retry same operation does not duplicate mutation', async () => {
  const { fixture } = setup();
  fixture.fail('partial');
  await assert.rejects(fixture.provider.apply(target, workload, 'op'));
  fixture.fail('normal');
  await fixture.provider.apply(target, workload, 'op');
  assert.equal(fixture.mock.applyCount, 1);
  await assert.rejects(fixture.provider.apply(target, { ...workload, port: 8080 }, 'op'));
});
test('IDP-09-029 interrupted deployment observed recovery without new write', async () => {
  const { fixture, store, authorize } = setup();
  const fault = {
    ...store,
    async compareAndSwap(key, expected, next) {
      if (next.status === 'deployed') throw Error('interrupted');
      return store.compareAndSwap(key, expected, next);
    },
  };
  const c = createDeploymentController(fault, fixture.provider, authorize),
    a = await approved(c);
  await assert.rejects(c.execute(reviewer, target, a.revision, 'old'));
  const state = await store.get(deploymentKey(target));
  assert.equal(state.status, 'applying');
  const r = createDeploymentController(
    store,
    fixture.provider,
    authorize,
    async (_t, _op, worker) => worker === 'old',
  );
  const u = await r.recoverInterrupted(reviewer, target, state.revision);
  assert.equal((await r.reconcile(reviewer, target, u.revision)).status, 'deployed');
  assert.equal(fixture.mock.applyCount, 1);
});
test('IDP-09-044 development-only actor cannot deploy production', async () => {
  const { controller, fixture } = setup(),
    prod = { ...target, environment: 'production' };
  await assert.rejects(
    controller.propose(author, prod, { ...workload, environment: 'production' }),
  );
  await assert.rejects(controller.inspect(author, prod));
  await assert.rejects(controller.execute(reviewer, prod, 1));
  assert.equal(fixture.mock.applyCount, 0);
});
test('IDP-09-046 concurrent worker CAS and active fencing guard', async () => {
  const { fixture, store, authorize, controller } = setup(),
    a = await approved(controller);
  let release, entered;
  const gate = new Promise((r) => {
      release = r;
    }),
    started = new Promise((r) => {
      entered = r;
    });
  const provider = {
    ...fixture.provider,
    async apply(...args) {
      entered();
      await gate;
      return fixture.provider.apply(...args);
    },
  };
  const first = createDeploymentController(store, provider, authorize, async () => false),
    second = createDeploymentController(store, provider, authorize, async () => false);
  const pending = first.execute(reviewer, target, a.revision, 'worker-a');
  await started;
  try {
    await assert.rejects(second.execute(reviewer, target, a.revision, 'worker-b'));
    const current = await store.get(deploymentKey(target));
    await assert.rejects(second.recoverInterrupted(reviewer, target, current.revision));
  } finally {
    release();
  }
  assert.equal((await pending).status, 'deployed');
  assert.equal(fixture.mock.applyCount, 1);
});

test('AWS host graph validates cluster links and includes only bound workloads', async () => {
  const { hostAwsInventory } = await import(
    '../platforms/podium/src/server/infrastructure/host-providers.ts'
  );
  const fixture = createBatch8AwsFixture();
  const send = async (_url, options) => {
    const { scope, service, limit, cursor } = JSON.parse(options.body);
    return Response.json(await fixture.read(scope, service, limit, cursor));
  };
  const host = hostAwsInventory(
    {
      endpoint: 'https://fixture.invalid/inventory',
      bindings: [fixture.scope],
      workloads: [{ scope: fixture.scope, target, clusterId: 'eks-01' }],
    },
    'a'.repeat(32),
    send,
  );
  const graph = await host.graph(fixture.scope);
  assert.equal(graph.complete, true);
  assert.ok(
    graph.edges.some(
      (e) =>
        e.from === 'workload/portal/development/portal-app/api' && e.to === 'eks-01' && e.resolved,
    ),
  );
  assert.ok(graph.edges.some((e) => e.from === 'eks-01' && e.to === 'subnet-01' && e.resolved));
  await assert.rejects(host.graph({ ...fixture.scope, account: '222222222222' }));
});
