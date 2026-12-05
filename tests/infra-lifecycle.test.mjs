import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  createDeploymentController,
  createMemoryDeploymentStore,
  createMockDeploymentProvider,
  createKubernetesDeploymentProvider,
  createPostgresDeploymentStore,
  createAwsStatePlan,
  createWorkloadPlan,
  deploymentKey,
  inspectDeploymentInventory,
} from '../packages/infra/dist/index.js';

const target = {
  project: 'sample',
  environment: 'production',
  namespace: 'sample-app',
  name: 'api',
};
const workload = {
  name: target.name,
  namespace: target.namespace,
  environment: target.environment,
  image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
  healthPath: '/health',
  port: 3000,
};
const author = { id: 'author' };
const reviewer = { id: 'reviewer' };

function setup() {
  const store = createMemoryDeploymentStore();
  const mock = createMockDeploymentProvider();
  const controller = createDeploymentController(
    store,
    mock.provider,
    (actor, action, scope) =>
      scope.project === target.project &&
      (action === 'approve' ? actor.id === reviewer.id : actor.id === author.id),
  );
  return { controller, mock };
}

async function deploy(controller, input) {
  const proposed = await controller.propose(author, target, input);
  const approved = await controller.approve(reviewer, target, proposed.revision);
  return controller.execute(author, target, approved.revision);
}

test('approval, scoped access, concurrent execution and rollback', async () => {
  const { controller, mock } = setup();
  const proposal = await controller.propose(author, target, workload);
  await assert.rejects(controller.approve(author, target, proposal.revision), /denied/);
  await assert.rejects(controller.execute(author, target, proposal.revision), /approval/);
  await assert.rejects(controller.inspect(author, { ...target, project: 'other' }), /denied/);
  const approved = await controller.approve(reviewer, target, proposal.revision);
  const outcomes = await Promise.allSettled([
    controller.execute(author, target, approved.revision),
    controller.execute(author, target, approved.revision),
  ]);
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(mock.applyCount, 1);
  const second = await deploy(controller, { ...workload, replicas: 3 });
  const rollback = await controller.proposeRollback(author, target, second.revision);
  assert.equal(rollback.workload.replicas, 2);
  assert.equal(rollback.status, 'proposed');
  const approvedRollback = await controller.approve(reviewer, target, rollback.revision);
  await controller.execute(author, target, approvedRollback.revision);
  assert.equal((await controller.inspect(author, target)).drifted, false);
  mock.drift(target);
  assert.equal((await controller.inspect(author, target)).drifted, true);
});

test('ambiguous provider response requires observation, not a second write', async () => {
  const { controller, mock } = setup();
  mock.failAfterApply(true);
  const uncertain = await deploy(controller, workload);
  assert.equal(uncertain.status, 'uncertain');
  await assert.rejects(controller.execute(author, target, uncertain.revision));
  await assert.rejects(controller.propose(author, target, workload));
  const recovered = await controller.reconcile(author, target, uncertain.revision);
  assert.equal(recovered.status, 'deployed');
  assert.equal(mock.applyCount, 1);
});

test('Kubernetes commands use trusted scope and server dry run', async () => {
  const calls = [];
  const provider = createKubernetesDeploymentProvider(
    async (args, stdin) => {
      calls.push({ args, stdin });
      return { stdout: '{}' };
    },
    [{ target, context: 'test-cluster' }],
  );
  await provider.validate(target, workload);
  assert.ok(calls[0].args.includes('--dry-run=server'));
  assert.equal(JSON.parse(calls[0].stdin).items[0].metadata.namespace, target.namespace);
  await assert.rejects(provider.validate({ ...target, project: 'other' }, workload), /Unbound/);
  await assert.rejects(provider.validate(target, { ...workload, namespace: 'other' }), /mismatch/);
  assert.equal(await provider.matches(target, workload), false);
});

test('PostgreSQL state uses parameterized CAS and checks revision', async () => {
  const calls = [];
  const store = createPostgresDeploymentStore({
    async query(sql, parameters) {
      calls.push({ sql, parameters });
      return { rows: [], rowCount: 1 };
    },
  });
  assert.equal(await store.compareAndSwap('target', undefined, { revision: 1 }), true);
  assert.equal(await store.compareAndSwap('target', 1, { revision: 2 }), true);
  assert.match(calls[0].sql, /ON CONFLICT/);
  assert.match(calls[1].sql, /revision = \$4/);
  assert.equal(calls[1].parameters[3], 1);
  await assert.rejects(store.compareAndSwap('target', 1, { revision: 4 }));
});

test('AWS remote state and opt-in network policy render without secrets', () => {
  const input = {
    project: 'sample',
    environment: 'production',
    region: 'ap-south-1',
    bucket: 'sample-state',
    lockTable: 'sample-lock',
    kmsKeyArn: 'arn:aws:kms:ap-south-1:123456789012:key/example',
  };
  const plan = createAwsStatePlan(input);
  assert.match(plan.files[0].content, /sample\/production\/terraform.tfstate/);
  assert.match(plan.files[0].content, /encrypt = true/);
  assert.throws(() => createAwsStatePlan({ ...input, project: '../bad' }));
  const objects = JSON.parse(
    createWorkloadPlan({ ...workload, restrictIngress: true }).files[0].content,
  ).items;
  const policy = objects.find(({ kind }) => kind === 'NetworkPolicy');
  assert.deepEqual(policy.spec.policyTypes, ['Ingress']);
});

test('an unapplied change keeps the active workload under drift observation', async () => {
  const { controller, mock } = setup();
  await deploy(controller, workload);
  const update = await controller.propose(author, target, { ...workload, port: 8080 });
  const inventory = async () =>
    (await inspectDeploymentInventory(controller, author, [target]))[0].status;
  assert.equal(await inventory(), 'in-sync');
  const approved = await controller.approve(reviewer, target, update.revision);
  assert.equal(await inventory(), 'in-sync');
  await controller.cancel(author, target, approved.revision);
  mock.drift(target);
  assert.equal(await inventory(), 'drifted');
});

test('approvals fail closed on changed or legacy Kubernetes bindings', async () => {
  const store = createMemoryDeploymentStore();
  let uid = '11111111-1111-4111-8111-111111111111';
  let writes = 0;
  const runner = async (args) => {
    if (args.includes('apply') && !args.includes('--dry-run=server')) writes++;
    return { stdout: args.includes('namespace') ? uid : '' };
  };
  const host = (version) =>
    createDeploymentController(
      store,
      createKubernetesDeploymentProvider(runner, [{ target, context: 'staging', version }]),
      () => true,
    );
  const c = host('a');
  const proposed = await c.propose(author, target, workload);
  const approved = await c.approve(reviewer, target, proposed.revision);
  await assert.rejects(host('b').execute(reviewer, target, approved.revision), /Binding changed/);
  uid = '22222222-2222-4222-8222-222222222222';
  await assert.rejects(c.execute(reviewer, target, approved.revision), /Binding changed/);
  await store.compareAndSwap(deploymentKey(target), approved.revision, {
    ...approved,
    revision: approved.revision + 1,
    bindingIdentity: undefined,
  });
  await assert.rejects(c.execute(reviewer, target, approved.revision + 1), /Binding changed/);
  await c.cancel(author, target, approved.revision + 1);
  const fresh = await c.propose(author, target, workload);
  assert.notEqual(fresh.bindingIdentity, proposed.bindingIdentity);
  assert.equal(writes, 0);
});

for (const interruptedAt of ['applying', 'deployed']) {
  test(
    'interrupted first deployment at ' + interruptedAt + ' reconciles without another write',
    async () => {
      const store = createMemoryDeploymentStore();
      const mock = createMockDeploymentProvider();
      const provider = { ...mock.provider, absent: async () => mock.applyCount === 0 };
      const stopOnce = {
        ...store,
        async compareAndSwap(key, expected, record) {
          if (record.status === interruptedAt) {
            if (record.status === 'applying') await store.compareAndSwap(key, expected, record);
            throw Error('simulated process exit');
          }
          return store.compareAndSwap(key, expected, record);
        },
      };
      const c = createDeploymentController(stopOnce, provider, () => true);
      const proposal = await c.propose(author, target, workload);
      const approval = await c.approve(reviewer, target, proposal.revision);
      await assert.rejects(
        c.execute(reviewer, target, approval.revision, 'old-worker'),
        /process exit/,
      );
      const record = await store.get(deploymentKey(target));
      assert.equal(record.status, 'applying');
      const restarted = createDeploymentController(
        store,
        provider,
        () => true,
        async (_t, _op, worker) => worker === 'old-worker',
      );
      const fenced = await restarted.recoverInterrupted(reviewer, target, record.revision);
      const result = await restarted.reconcile(reviewer, target, fenced.revision);
      assert.equal(result.status, interruptedAt === 'applying' ? 'cancelled' : 'deployed');
      assert.equal(mock.applyCount, interruptedAt === 'applying' ? 0 : 1);
    },
  );
}
