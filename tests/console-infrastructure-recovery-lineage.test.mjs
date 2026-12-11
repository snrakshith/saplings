import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { consoleInfrastructureStore } from '../platforms/podium/src/server/infrastructure/infrastructure-store.ts';
import {
  InfrastructureGovernanceStore,
  workloadDigest,
} from '../platforms/podium/src/server/infrastructure/infrastructure-governance.ts';
import {
  deployedArtifact,
  recoveryArtifact,
  verifiedRollbackLineage,
  assertRecoveryLineage,
} from '../platforms/podium/src/server/infrastructure/infrastructure-lineage.ts';
import {
  createDeploymentController,
  createMockDeploymentProvider,
  deploymentKey,
} from '../packages/infra/dist/index.js';
test('rollback inherits exact historical published artifact, rejects missing or mismatched history', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = consoleInfrastructureStore(db),
      links = new InfrastructureGovernanceStore(db),
      provider = createMockDeploymentProvider().provider;
    const target = {
      project: 'portal',
      environment: 'staging',
      namespace: 'portal-app',
      name: 'api',
    };
    const author = { id: 'author' },
      reviewer = { id: 'reviewer' };
    const base = {
      name: 'api',
      namespace: 'portal-app',
      environment: 'staging',
      image: 'registry.example/api@sha256:' + 'a'.repeat(64),
      port: 3000,
      healthPath: '/health',
    };
    const ctl = createDeploymentController(store, provider, () => true);
    async function deploy(workload, releaseId) {
      const linked = createDeploymentController(
        store.withProposalLink((_, next) =>
          links.link(target, next.revision, {
            artifact: { releaseId, sourceDigest: 'c'.repeat(64), image: workload.image },
            workloadDigest: workloadDigest(workload),
            actor: author.id,
            workspace: 'staging',
          }),
        ),
        provider,
        () => true,
      );
      const p = await linked.propose(author, target, workload),
        a = await ctl.approve(reviewer, target, p.revision);
      return ctl.execute(reviewer, target, a.revision);
    }
    const first = await deploy(base, 'first'),
      second = await deploy(
        { ...base, image: base.image.replace(/a{64}$/, 'b'.repeat(64)) },
        'second',
      );
    const r = recoveryArtifact(store, links, target, second, 'rollback');
    assert.equal(r.artifact.releaseId, 'first');
    assert.equal(r.lineage.sourceDeploymentRevision, first.revision);
    assert.equal(
      recoveryArtifact(store, links, target, second, 'remediate').artifact.releaseId,
      'second',
    );
    const rollback = createDeploymentController(
      store.withProposalLink((_, next) =>
        links.link(target, next.revision, { ...r, actor: author.id }),
      ),
      provider,
      () => true,
    );
    const p = await rollback.proposeRollback(author, target, second.revision);
    assert.doesNotThrow(() => assertRecoveryLineage(store, links, target, p.revision));
    assert.throws(
      () =>
        assertRecoveryLineage(
          store,
          {
            linked: (t, n) => {
              const link = links.linked(t, n);
              return n === p.revision
                ? { ...link, artifact: { ...link.artifact, releaseId: 'tampered' } }
                : link;
            },
          },
          target,
          p.revision,
        ),
      /lineage changed/,
    );
    const a = await ctl.approve(reviewer, target, p.revision),
      done = await ctl.execute(reviewer, target, a.revision);
    assert.equal(deployedArtifact(store, links, target, done).link.lineage.action, 'rollback');
    assert.equal(done.workload.image, base.image);
    assert.equal(verifiedRollbackLineage(store, links, target, done, 'staging'), true);
    assert.equal(verifiedRollbackLineage(store, links, target, second, 'staging'), false);
    assert.equal(verifiedRollbackLineage(store, links, target, done, 'foreign'), false);
    assert.throws(
      () => recoveryArtifact(store, { linked: () => undefined }, target, second, 'rollback'),
      /historical artifact/,
    );
    assert.equal(
      deployedArtifact(store, links, target, { ...done, target: { ...target, name: 'other' } }),
      undefined,
    );
    assert.equal(store.history(deploymentKey(target), 0, 100).length, done.revision);
  } finally {
    db.close();
  }
});
