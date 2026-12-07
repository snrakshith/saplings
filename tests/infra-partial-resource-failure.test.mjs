import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createDeploymentController,
  createMemoryDeploymentStore,
  createKubernetesDeploymentProvider,
  createWorkloadPlan,
} from '../packages/infra/dist/index.js';

test('partial kubectl apply persists only one resource, remains uncertain and cannot redispatch', async () => {
  const target = {
    project: 'portal',
    environment: 'staging',
    namespace: 'portal-app',
    name: 'api',
  };
  const workload = {
    name: 'api',
    namespace: 'portal-app',
    environment: 'staging',
    image: 'registry.example/api@sha256:' + 'a'.repeat(64),
    port: 3000,
    healthPath: '/health',
    restrictIngress: true,
  };
  const actual = new Map();
  let writes = 0;
  const runner = async (args, stdin) => {
    if (args.includes('get') && args.includes('namespace'))
      return { stdout: 'a1234567-1234-1234-1234-123456789012' };
    if (args.includes('apply')) {
      if (args.includes('--dry-run=server')) return { stdout: '' };
      writes++;
      const first = JSON.parse(stdin).items[0];
      actual.set(first.kind.toLowerCase(), structuredClone(first));
      throw Error('Injected failure after first resource');
    }
    if (args.includes('get')) {
      const kind = args.slice(args.indexOf('get') + 1).find((arg) => !arg.startsWith('--')),
        row = actual.get(kind);
      return { stdout: row ? JSON.stringify(row) : '' };
    }
    throw Error('Unexpected command');
  };
  const provider = createKubernetesDeploymentProvider(runner, [{ target, context: 'fixture' }]);
  const c = createDeploymentController(createMemoryDeploymentStore(), provider, () => true),
    author = { id: 'author' },
    reviewer = { id: 'reviewer' };
  const p = await c.propose(author, target, workload),
    a = await c.approve(reviewer, target, p.revision),
    result = await c.execute(reviewer, target, a.revision);
  assert.equal(result.status, 'uncertain');
  assert.equal(actual.size, 1);
  assert.equal(writes, 1);
  assert.equal(await provider.absent(target), false);
  await assert.rejects(c.reconcile(reviewer, target, result.revision), /Manual recovery/);
  await assert.rejects(c.execute(reviewer, target, a.revision));
  assert.equal(writes, 1);
  // Independent operator restores all expected resources, then observation reconciles without another apply.
  for (const row of JSON.parse(createWorkloadPlan(workload).files[0].content).items) {
    if (row.kind === 'Deployment') {
      row.metadata.generation = 1;
      row.status = {
        observedGeneration: 1,
        readyReplicas: row.spec.replicas,
        updatedReplicas: row.spec.replicas,
      };
    }
    actual.set(row.kind.toLowerCase(), row);
  }
  assert.equal((await c.reconcile(reviewer, target, result.revision)).status, 'deployed');
  assert.equal(writes, 1);
});
