import { reviewedWizardBinding } from '../template-governance/wizard-binding.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  snapshotEvidence,
  reviewEvidence,
  verifyReviewEvidence,
  eligibleReviewedVersion,
  runtimeRequirements,
} from '../template-governance/review-evidence.mjs';
import { createBatch9McpGuard } from '../../packages/mcp/src/batch-9-guard.ts';

const source = snapshotEvidence({ sourceCommit: 'a'.repeat(40), packages: [] });
const plan = {
  files: [
    {
      path: 'package.json',
      content: JSON.stringify({
        engines: { node: '>=22', pnpm: '>=10' },
        packageManager: 'pnpm@10.2.0',
      }),
    },
    { path: 'apps/web/package.json', content: '{}' },
  ],
  commands: [],
  notes: [],
};
const evidence = () =>
  reviewEvidence(
    plan,
    'react',
    source,
    [{ name: '@saplings/sdk', ranges: ['1.0.0'], installed: '1.0.0', status: 'exact' }],
    { roots: [], nodes: [], edges: [] },
  );
test('runtime requirements are declared manifest values, not inferred support', () => {
  assert.deepEqual(runtimeRequirements(plan), [
    { path: 'apps/web/package.json', node: null, pnpm: null, packageManager: null },
    { path: 'package.json', node: '>=22', pnpm: '>=10', packageManager: 'pnpm@10.2.0' },
  ]);
  assert.throws(() =>
    runtimeRequirements({ files: [{ path: 'package.json', content: '{"engines":{"node":22}}' }] }),
  );
});
test('catalog changes and profile changes alter review identity', () => {
  const a = evidence();
  const changed = snapshotEvidence({
    sourceCommit: 'a'.repeat(40),
    packages: [{ name: '@saplings/sdk' }],
  });
  assert.notEqual(
    reviewEvidence(plan, 'react', changed, a.compatibility, a.graph).reviewSha256,
    a.reviewSha256,
  );
  assert.notEqual(
    reviewEvidence(plan, 'node', source, a.compatibility, a.graph).reviewSha256,
    a.reviewSha256,
  );
  assert.equal(snapshotEvidence({ packages: [] }).sourceCommit, null);
});
test('exact saved compatibility and graph are review-bound', () => {
  const a = evidence();
  assert.deepEqual(verifyReviewEvidence(plan, 'react', a), a);
  const tampered = structuredClone(a);
  tampered.compatibility[0].installed = '2.0.0';
  assert.throws(() => verifyReviewEvidence(plan, 'react', tampered), /mismatch/);
  assert.throws(
    () => verifyReviewEvidence({ ...plan, notes: ['changed'] }, 'react', a),
    /mismatch/,
  );
});
test('golden-path eligibility denies drafts, deprecated, legacy and mismatched approvals', () => {
  const a = evidence(),
    approved = {
      id: 'react',
      version: '1.0.0',
      state: 'approved',
      plan,
      digest: a.planSha256,
      evidence: a,
      approvedReviewSha256: a.reviewSha256,
    };
  assert.equal(eligibleReviewedVersion(approved), true);
  for (const change of [
    { state: 'draft' },
    { state: 'deprecated' },
    { state: 'retired' },
    { evidence: undefined },
    { approvedReviewSha256: '0'.repeat(64) },
    { digest: '0'.repeat(64) },
  ])
    assert.equal(eligibleReviewedVersion({ ...approved, ...change }), false);
  const unknown = reviewEvidence(plan, 'react', snapshotEvidence({ packages: [] }), [], {
    roots: [],
    nodes: [],
    edges: [],
  });
  assert.equal(
    eligibleReviewedVersion({
      ...approved,
      evidence: unknown,
      approvedReviewSha256: unknown.reviewSha256,
    }),
    false,
  );
});
test('timeout returns even if host ignores cancellation, retaining execution slot', async () => {
  let finish, signal;
  const guard = createBatch9McpGuard({ timeoutMs: 10, maxConcurrent: 1 });
  await assert.rejects(
    guard.run('list_scaffolds', {}, (s) => {
      signal = s;
      return new Promise((r) => {
        finish = r;
      });
    }),
    /cancelled/,
  );
  assert.equal(signal.aborted, true);
  assert.equal(guard.status().active, 1);
  await assert.rejects(
    guard.run('list_scaffolds', {}, () => 1),
    /budget/,
  );
  finish('late');
  await new Promise((r) => setImmediate(r));
  assert.equal(guard.status().active, 0);
  assert.equal(await guard.run('list_scaffolds', {}, () => 2), 2);
});
test('cancelled confirmation cannot subsequently dispatch host mutation', async () => {
  let confirm,
    started,
    executed = false;
  const entered = new Promise((r) => {
    started = r;
  });
  const guard = createBatch9McpGuard({
    confirm: () => {
      started();
      return new Promise((r) => {
        confirm = r;
      });
    },
    timeoutMs: 1000,
    maxConcurrent: 1,
  });
  const external = new AbortController();
  const pending = guard.run(
    'invoke_host_plugin',
    { name: 'fixture' },
    () => {
      executed = true;
    },
    external.signal,
  );
  await entered;
  external.abort();
  await assert.rejects(pending, /cancelled/);
  assert.equal(guard.status().active, 1);
  confirm(true);
  await new Promise((r) => setImmediate(r));
  assert.equal(guard.status().active, 0);
  assert.equal(executed, false);
});
test('argument mutation during asynchronous review cannot authorize changed input', async () => {
  const input = { name: 'fixture' };
  const guard = createBatch9McpGuard({
    confirm: () => {
      input.name = 'changed';
      return true;
    },
  });
  let executed = false;
  await assert.rejects(
    guard.run('invoke_host_plugin', input, () => {
      executed = true;
    }),
    /arguments changed/,
  );
  assert.equal(executed, false);
});
test('late provider rejection is consumed and the concurrency slot is released', async () => {
  let fail;
  const guard = createBatch9McpGuard({ timeoutMs: 5, maxConcurrent: 1 });
  await assert.rejects(
    guard.run(
      'list_scaffolds',
      {},
      () =>
        new Promise((_r, reject) => {
          fail = reject;
        }),
    ),
    /cancelled/,
  );
  fail(Error('late failure'));
  await new Promise((r) => setImmediate(r));
  assert.equal(guard.status().active, 0);
});

test('wizard binding checks approved identity, exact canonical plan and review evidence', () => {
  const a = evidence(),
    approved = {
      id: 'react',
      version: '1.0.0',
      state: 'approved',
      plan,
      digest: a.planSha256,
      evidence: a,
      approvedReviewSha256: a.reviewSha256,
    };
  assert.deepEqual(
    reviewedWizardBinding(approved, 'react', '1.0.0', {
      notes: plan.notes,
      commands: plan.commands,
      files: plan.files,
    }),
    { templateDigest: a.planSha256, reviewSha256: a.reviewSha256 },
  );
  for (const v of [
    { ...approved, state: 'deprecated' },
    { ...approved, evidence: undefined },
    { ...approved, id: 'node' },
    { ...approved, version: '2.0.0' },
    { ...approved, approvedReviewSha256: '0'.repeat(64) },
  ])
    assert.throws(() => reviewedWizardBinding(v, 'react', '1.0.0', plan));
  assert.throws(() =>
    reviewedWizardBinding(approved, 'react', '1.0.0', { ...plan, commands: ['changed'] }),
  );
});
