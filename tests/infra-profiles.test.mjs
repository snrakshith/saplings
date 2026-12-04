import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  createExternalSecretPlan,
  createIngressPlan,
  environmentProfile,
  estimateMonthlyCost,
  createDeploymentController,
  createMemoryDeploymentStore,
  createMockDeploymentProvider,
  deploymentKey,
} from '../packages/infra/dist/index.js';

const workload = {
  name: 'api',
  namespace: 'sample-app',
  environment: 'production',
  image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
  port: 3000,
  healthPath: '/health',
  existingSecret: 'runtime',
};
const target = {
  project: 'sample',
  name: workload.name,
  namespace: workload.namespace,
  environment: workload.environment,
};

test('profiles, TLS ingress, secret references and cost arithmetic', () => {
  assert.equal(environmentProfile('production').replicas, 3);
  assert.throws(() => environmentProfile('__proto__'));
  const ingress = { host: 'app.example.invalid', ingressClass: 'nginx', tlsSecret: 'tls' };
  const plan = createIngressPlan(workload, ingress);
  assert.equal(JSON.parse(plan.files[0].content).spec.tls[0].secretName, 'tls');
  assert.throws(() => createIngressPlan({ ...workload, restrictIngress: true }, ingress));
  assert.throws(() => createIngressPlan(workload, { ...ingress, host: '*.example.com' }));
  const secret = createExternalSecretPlan(workload, {
    store: 'runtime-store',
    remoteKey: 'project/runtime',
    property: 'database',
    secretKey: 'DATABASE_URL',
  });
  assert.equal(JSON.parse(secret.files[0].content).spec.target.name, 'runtime');
  assert.equal(
    estimateMonthlyCost([{ resource: 'vm-hours', quantity: 730, unitRate: 0.1 }], 'USD').total,
    73,
  );
  assert.throws(() => estimateMonthlyCost([{ resource: 'vm', quantity: -1, unitRate: 2 }], 'USD'));
});

test('cancel unapplied intent and require a trusted fence before recovering a worker', async () => {
  const store = createMemoryDeploymentStore();
  const mock = createMockDeploymentProvider();
  const actor = { id: 'operator' };
  const reviewer = { id: 'reviewer' };
  const controller = createDeploymentController(store, mock.provider, () => true);
  const proposed = await controller.propose(actor, target, workload);
  await assert.rejects(controller.cancel(reviewer, target, proposed.revision));
  assert.equal((await controller.cancel(actor, target, proposed.revision)).status, 'cancelled');
  const next = await controller.propose(actor, target, workload);
  const approved = await controller.approve(reviewer, target, next.revision);
  const applying = {
    ...approved,
    status: 'applying',
    operationId: 'interrupted-operation',
    revision: approved.revision + 1,
  };
  await store.compareAndSwap(deploymentKey(target), approved.revision, applying);
  await assert.rejects(controller.recoverInterrupted(actor, target, applying.revision), /fencing/);
  const recovery = createDeploymentController(
    store,
    mock.provider,
    () => true,
    async () => true,
  );
  const result = await recovery.recoverInterrupted(actor, target, applying.revision);
  assert.equal(result.status, 'uncertain');
  assert.equal(result.recoveredBy, actor.id);
  await assert.rejects(recovery.execute(actor, target, result.revision));
});
