import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { consoleInfrastructureStore } from '../platforms/podium/src/server/infrastructure/infrastructure-store.ts';
import {
  InfrastructureGovernanceStore,
  workloadDigest,
} from '../platforms/podium/src/server/infrastructure/infrastructure-governance.ts';
import { deploymentKey } from '../packages/infra/dist/index.js';

test('proposal, immutable artifact link and history commit or roll back together', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = consoleInfrastructureStore(db),
      governance = new InfrastructureGovernanceStore(db);
    const target = {
        project: 'portal',
        environment: 'staging',
        namespace: 'portal-app',
        name: 'api',
      },
      key = deploymentKey(target);
    const workload = {
      name: 'api',
      namespace: 'portal-app',
      environment: 'staging',
      image: 'registry.example/api@sha256:' + 'a'.repeat(64),
      port: 3000,
      healthPath: '/health',
    };
    const proposal = { target, revision: 1, status: 'proposed', workload, requestedBy: 'author' };
    const link = {
      artifact: { releaseId: 'r', sourceDigest: 'b'.repeat(64), image: workload.image },
      workloadDigest: workloadDigest(workload),
      actor: 'author',
      workspace: 'staging',
    };
    const failing = store.withProposalLink((_key, next) => {
      governance.link(target, next.revision, link);
      throw Error('Injected failure');
    });
    await assert.rejects(failing.compareAndSwap(key, undefined, proposal), /Injected failure/);
    assert.equal(await store.get(key), undefined);
    assert.equal(store.history(key, 0, 100).length, 0);
    assert.equal(governance.linked(target, 1), undefined);
    let writes = 0;
    const linked = store.withProposalLink((_key, next) => {
      writes++;
      governance.link(target, next.revision, link);
    });
    assert.equal(await linked.compareAndSwap(key, undefined, proposal), true);
    assert.equal(await linked.compareAndSwap(key, undefined, proposal), false);
    assert.equal(writes, 1);
    assert.deepEqual(await store.get(key), proposal);
    assert.deepEqual(store.history(key, 0, 100), [proposal]);
    assert.deepEqual(governance.linked(target, 1), link);
    await assert.rejects(
      linked.compareAndSwap(key, 1, { ...proposal, revision: 2, status: 'approved' }),
      /Proposal-only/,
    );
    await assert.rejects(
      linked.compareAndSwap(key, 1, {
        ...proposal,
        target: { ...target, name: 'foreign' },
        revision: 2,
      }),
      /scope mismatch/,
    );
    assert.equal(store.history(key, 0, 100).length, 1);
  } finally {
    db.close();
  }
});
