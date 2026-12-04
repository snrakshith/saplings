import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  createWorkloadPlan,
  createReferencePlan,
  listInfrastructureCapabilities,
} from '../packages/infra/dist/index.js';

const input = {
  name: 'sample-api',
  namespace: 'sample-app',
  environment: 'production',
  image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
  port: 3000,
  healthPath: '/health',
  existingSecret: 'runtime-secret',
};

test('workload rendering is deterministic, private and uses secret references', () => {
  const plan = createWorkloadPlan(input);
  assert.deepEqual(plan, createWorkloadPlan(input));
  const { items } = JSON.parse(plan.files[0].content);
  const [deployment, service, disruption] = items;
  assert.equal(deployment.spec.replicas, 2);
  assert.equal(service.spec.type, 'ClusterIP');
  assert.equal(disruption.spec.minAvailable, 1);
  const pod = deployment.spec.template.spec;
  assert.equal(pod.automountServiceAccountToken, false);
  assert.equal(pod.securityContext.runAsNonRoot, true);
  assert.deepEqual(pod.containers[0].envFrom, [{ secretRef: { name: 'runtime-secret' } }]);
  assert.ok(plan.commands.every((command) => command.includes('--dry-run=client')));
  const staging = createWorkloadPlan({
    ...input,
    environment: 'staging',
    existingSecret: undefined,
  });
  assert.equal(JSON.parse(staging.files[0].content).items.length, 2);
});

test('invalid images, reserved namespaces and unsafe settings fail closed', () => {
  for (const patch of [
    { image: 'api:latest' },
    { namespace: 'kube-system' },
    { environment: 'production', replicas: 1 },
    { port: 80 },
    { name: '../escape' },
    { healthPath: '/health?token=secret' },
    { existingSecret: 'bad/name' },
    { replicas: null },
    { unknown: true },
  ])
    assert.throws(() => createWorkloadPlan({ ...input, ...patch }));
});

test('reference capabilities use caller-scoped assets and reject duplicate paths', () => {
  assert.ok(listInfrastructureCapabilities().some(({ id }) => id === 'infisical'));
  const files = [{ path: 'infra/network.tf', content: 'fixture' }];
  const plan = createReferencePlan('aws', () => files);
  assert.deepEqual(plan.files, files);
  assert.notEqual(plan.files[0], files[0]);
  assert.throws(() => createReferencePlan('aws', () => []));
  assert.throws(() => createReferencePlan('aws', () => [{ path: '../escape', content: '' }]));
  assert.throws(() => createReferencePlan('aws', () => [...files, ...files]));
  assert.throws(() => createReferencePlan('unknown', () => files));
});
