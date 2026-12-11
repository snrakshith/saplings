import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  nativeDeploymentPreflight,
  conservativeQuota,
  quotaQuantity,
} from '../platforms/podium/src/server/infrastructure/native-deployment-preflight.ts';
const target = { project: 'app', environment: 'production', namespace: 'app-prod', name: 'api' };
const workload = {
  name: target.name,
  namespace: target.namespace,
  environment: target.environment,
  image: 'registry.example/app@sha256:' + 'a'.repeat(64),
  port: 3000,
  healthPath: '/health',
  replicas: 2,
  existingSecret: 'app-config',
};
const q = (used = '1') => ({
  kind: 'ResourceQuotaList',
  items: [
    {
      kind: 'ResourceQuota',
      spec: { hard: { pods: '10', 'requests.cpu': '2' } },
      status: {
        hard: { pods: '10', 'requests.cpu': '2' },
        used: { pods: '2', 'requests.cpu': used },
      },
    },
  ],
});
test('native quota is exact and conservatively includes surge', () => {
  assert.equal(quotaQuantity('1Gi'), 1024n * quotaQuantity('1Mi'));
  assert.equal(conservativeQuota(q(), 2, [{ kind: 'Deployment' }]), true);
  assert.throws(() => conservativeQuota(q('1800m'), 2, [{ kind: 'Deployment' }]), /insufficient/);
});
test('read-only Kubernetes preflight uses exact namespace, verifies dependencies and dry-runs child pod', async () => {
  const calls = [];
  let ready = 1,
    uid = 'fixture-ns';
  const check = nativeDeploymentPreflight(
    async (args, stdin) => {
      calls.push({ args, stdin });
      const out = (v) => ({ stdout: JSON.stringify(v), stderr: '' });
      if (args.includes('namespace'))
        return out({
          kind: 'Namespace',
          metadata: { name: target.namespace, uid },
          status: { phase: 'Active' },
        });
      if (args.includes('secret')) return { stdout: 'secret/app-config', stderr: '' };
      if (args.includes('resourcequota')) return out(q());
      if (args.includes('deployment'))
        return out({
          kind: 'Deployment',
          metadata: { name: 'db', namespace: target.namespace, generation: 2 },
          spec: { replicas: 1 },
          status: { observedGeneration: 2, readyReplicas: ready, updatedReplicas: ready },
        });
      assert.ok(args.includes('--dry-run=server'));
      if (args.includes('create')) return out(JSON.parse(stdin));
      return { stdout: 'fixture', stderr: '' };
    },
    [{ target, context: 'fixture' }],
    [{ target, dependencies: ['db'] }],
  );
  assert.deepEqual(await check(target, workload), {
    resources: true,
    configuration: true,
    quota: true,
    dependencies: true,
  });
  assert.equal(calls.filter((c) => c.args.includes('--dry-run=server')).length, 2);
  assert.ok(calls.some((c) => c.stdin && JSON.parse(c.stdin).kind === 'Pod'));
  ready = 0;
  await assert.rejects(check(target, workload), /not ready/);
  await assert.rejects(check({ ...target, name: 'foreign' }, workload), /not registered/);
});
