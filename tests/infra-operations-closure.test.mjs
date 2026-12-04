import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  createInfisicalPlan,
  createWorkloadPlan,
  createManagedIngressPlan,
  createBackupSchedulePlan,
  createDeploymentController,
  createMemoryDeploymentStore,
  createMockDeploymentProvider,
  inspectDeploymentInventory,
} from '../packages/infra/dist/index.js';

const target = { project: 'portal', environment: 'production', namespace: 'portal', name: 'api' };
const image = 'example.invalid/api@sha256:' + 'a'.repeat(64);
const workload = {
  name: target.name,
  environment: target.environment,
  namespace: target.namespace,
  image,
  port: 3000,
  healthPath: '/health',
  existingSecret: 'runtime',
  infisicalReload: true,
  restrictIngress: true,
};

test('Infisical v2 uses same-namespace identity references and mapped environments', () => {
  const binding = {
    name: 'api-runtime',
    namespace: 'portal',
    environment: 'production',
    address: 'https://app.infisical.com',
    projectSlug: 'portal',
    serviceAccount: 'secret-sync',
    identityReference: 'machine-id',
    secretPath: '/api/runtime',
    targetSecret: 'runtime',
  };
  const items = JSON.parse(createInfisicalPlan(binding).files[0].content).items;
  assert.deepEqual(
    items.map((item) => item.kind),
    ['InfisicalConnection', 'InfisicalAuth', 'InfisicalStaticSecret'],
  );
  assert.equal(items[1].spec.kubernetes.serviceAccountRef.namespace, 'portal');
  assert.equal(items[2].spec.sources[0].environmentSlug, 'prod');
  assert.equal(items[2].spec.targets[0].name, 'runtime');
  assert.equal(items[2].spec.syncOptions.refreshInterval, '60s');
  for (const patch of [
    { address: 'http://app.infisical.com' },
    { namespace: 'default' },
    { secretPath: '/' },
    { refreshSeconds: 1 },
    { identityReference: 'runtime' },
    { clientSecret: 'unexpected' },
  ])
    assert.throws(() => createInfisicalPlan({ ...binding, ...patch }));
  const deployment = JSON.parse(createWorkloadPlan(workload).files[0].content).items[0];
  assert.equal(deployment.metadata.annotations['secrets.infisical.com/auto-reload'], 'true');
  assert.throws(() => createWorkloadPlan({ ...workload, existingSecret: undefined }));
});

test('managed ingress and backup schedule preserve trust and explicit opt-in', () => {
  const plan = createManagedIngressPlan(workload, {
    host: 'portal.example.invalid',
    ingressClass: 'nginx',
    tlsSecret: 'tls',
    clusterIssuer: 'dns-issuer',
    ingressNamespace: 'ingress-system',
    ingressControllerLabel: 'nginx',
  });
  assert.equal(plan.files.length, 3);
  assert.equal(JSON.parse(plan.files[1].content).spec.issuerRef.kind, 'ClusterIssuer');
  assert.equal(
    JSON.parse(plan.files[2].content).spec.ingress[0].from[0].namespaceSelector.matchLabels[
      'kubernetes.io/metadata.name'
    ],
    'ingress-system',
  );
  const backup = {
    namespace: 'portal',
    name: 'database-backup',
    image,
    connectionSecret: 'backup-auth',
    backupVolumeClaim: 'backup-storage',
    schedule: 'daily',
  };
  const job = JSON.parse(createBackupSchedulePlan(backup).files[0].content);
  assert.equal(job.spec.suspend, true);
  assert.equal(job.spec.concurrencyPolicy, 'Forbid');
  assert.equal(job.spec.jobTemplate.spec.template.spec.automountServiceAccountToken, false);
  assert.throws(() => createBackupSchedulePlan({ ...backup, image: 'postgres:latest' }));
  assert.throws(() => createBackupSchedulePlan({ ...backup, schedule: '* * * * *' }));
});

test('drift remediation requires a new independent approval, and recovery is observation-only', async () => {
  const mock = createMockDeploymentProvider();
  const controller = createDeploymentController(
    createMemoryDeploymentStore(),
    mock.provider,
    () => true,
  );
  const editor = { id: 'editor' };
  const reviewer = { id: 'reviewer' };
  const proposed = await controller.propose(editor, target, workload);
  const approved = await controller.approve(reviewer, target, proposed.revision);
  const deployed = await controller.execute(reviewer, target, approved.revision);
  assert.equal(
    (await inspectDeploymentInventory(controller, editor, [target]))[0].status,
    'in-sync',
  );
  mock.drift(target);
  assert.equal(
    (await inspectDeploymentInventory(controller, editor, [target]))[0].status,
    'drifted',
  );
  const remediation = await controller.proposeRemediation(editor, target, deployed.revision);
  assert.equal(remediation.status, 'proposed');
  assert.equal(mock.applyCount, 1);
  await assert.rejects(controller.approve(editor, target, remediation.revision));
  const review = await controller.approve(reviewer, target, remediation.revision);
  await controller.execute(reviewer, target, review.revision);
  assert.equal(mock.applyCount, 2);
  await assert.rejects(inspectDeploymentInventory(controller, editor, [target, target]));
});
