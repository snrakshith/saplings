import { createMockDeploymentProvider, createInfisicalStatusReader } from '@saplings/infra';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { githubEvidence } from '../../src/server/github-evidence.ts';
import { createMockTenantRuntime } from '../../src/server/runtime-tenant.ts';
import { createFaultPlan } from './faults.mjs';

export function createPlatformFixture() {
  const faults = createFaultPlan();
  const deployment = createMockDeploymentProvider();
  const tenant = createMockTenantRuntime();
  const target = {
    project: 'fixture-portal',
    environment: 'development',
    namespace: 'fixture-app',
    name: 'api',
  };
  let generation = 1;
  let ready = true;
  const infisical = createInfisicalStatusReader(async () => {
    faults.checkpoint('secrets.observe', 'before');
    return {
      stdout: JSON.stringify({
        kind: 'InfisicalStaticSecret',
        metadata: { name: 'fixture-sync', namespace: target.namespace, generation },
        status: {
          observedGeneration: ready ? generation : generation - 1,
          conditions: [
            {
              type: 'Ready',
              status: ready ? 'True' : 'False',
              message: 'fixture-only-private-field',
            },
          ],
        },
      }),
    };
  }, [{ target, context: 'fixture', syncName: 'fixture-sync' }]);
  const repository = 'fixture/portal';
  const commit = 'a'.repeat(40);
  const artifactDigest = 'sha256:' + createHash('sha256').update('fixture-artifact').digest('hex');
  const evidence = githubEvidence(repository, 'fixture-only-credential', async (url) => {
    faults.checkpoint('github.read', 'before');
    const base = 'https://api.github.com/repos/' + repository + '/actions/runs/123';
    if (url === base + '/attempts/1')
      return Response.json({
        id: 123,
        head_sha: commit,
        repository: { full_name: repository },
        status: 'completed',
        conclusion: 'success',
        run_attempt: 1,
      });
    if (url === base + '/attempts/1/jobs?per_page=100')
      return Response.json({
        total_count: 1,
        jobs: [
          {
            run_id: 123,
            run_attempt: 1,
            head_sha: commit,
            name: 'fixture-build',
            status: 'completed',
            conclusion: 'success',
            steps: [],
            started_at: '2026-01-01T00:00:00Z',
            completed_at: '2026-01-01T00:00:01Z',
          },
        ],
      });
    if (url === base + '/artifacts?per_page=100')
      return Response.json({
        total_count: 1,
        artifacts: [
          {
            id: 1,
            name: 'vitest-coverage',
            digest: artifactDigest,
            size_in_bytes: 16,
            expired: false,
          },
        ],
      });
    throw Error('Unregistered fixture request');
  });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    mode: 'mock',
    faults,
    deployment,
    tenant,
    target,
    infisical,
    rotateFixture() {
      generation++;
      ready = false;
    },
    reconcileFixture() {
      ready = true;
    },
    evidence,
    commit,
    artifactDigest,
    signedSample() {
      const payload = Buffer.from(JSON.stringify({ mode: 'mock', commit, artifactDigest }));
      return { payload, signature: sign(null, payload, privateKey), publicKey };
    },
    close() {
      return tenant.close();
    },
  };
}
