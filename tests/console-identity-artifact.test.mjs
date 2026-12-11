import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { identityProvisioning } from '../platforms/podium/src/server/identity-provisioning.ts';
test('approved identity artifact is immutable, revision and target scoped and absent from public state', async () => {
  const target = { projectId: 'portal', tenantId: 'tenant-a', environment: 'test' },
    store = new InMemoryStore();
  const config = [
    {
      target,
      endpoint: 'https://broker.invalid/identity',
      credentialEnv: 'SAPLINGS_IDENTITY_FIXTURE',
    },
  ];
  const service = identityProvisioning(store, config, () => 'x'.repeat(40));
  const draft = { revision: 3, config: { kingsman: {}, harbor: {} } },
    digest = createHash('sha256')
      .update(JSON.stringify([target.projectId, target.tenantId, target.environment, draft]))
      .digest('hex');
  const input = {
    name: 'Fixture',
    digest,
    revision: 3,
    artifact: { draft, requestedBy: 'author', approvedBy: 'reviewer' },
  };
  await assert.rejects(
    service.start(target, 'author', { ...input, digest: 'a'.repeat(64) }),
    /binding mismatch/,
  );
  await service.start(target, 'author', input);
  const artifact = await service.resolveArtifact(target, 'author', digest, 3);
  assert.deepEqual(artifact, input.artifact);
  artifact.draft.config.kingsman.changed = true;
  assert.deepEqual(await service.resolveArtifact(target, 'author', digest, 3), input.artifact);
  await assert.rejects(service.resolveArtifact(target, 'reviewer', digest, 3), /not found/);
  await assert.rejects(service.resolveArtifact(target, 'author', digest, 4), /unavailable/);
  assert.equal(Object.hasOwn(await service.status(target, 'author'), 'artifactSource'), false);
});
