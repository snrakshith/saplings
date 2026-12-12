import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { qualificationCases } from '../../../dist/server/delivery/qualification-evidence.js';
import { runQualificationSuite } from './qualification-runner.mjs';

async function fixture(t, suite = 'oidc') {
  const artifactRoot = await mkdtemp(join(tmpdir(), 'pfa-t10-'));
  t.after(() => rm(artifactRoot, { recursive: true, force: true }));
  const config = {
    suite, mode: 'fixture', commit: 'a'.repeat(40), campaign: 'local-fixture',
    scope: { projectId: 'project-a', tenantId: 'tenant-a', environment: 'test' },
    timeoutMs: 10000,
  };
  const handlers = Object.fromEntries(qualificationCases[suite].map(caseId => [
    caseId, async context => {
      assert.equal(context.scope.tenantId, 'tenant-a');
      assert.equal(context.commit, config.commit);
      const bytes = Buffer.from(JSON.stringify({ caseId, fixture: true }));
      const evidenceDigest = createHash('sha256').update(bytes).digest('hex');
      await writeFile(join(artifactRoot, evidenceDigest + '.evidence'), bytes, { flag: 'wx' });
      return { outcome: 'pass', evidenceDigest };
    },
  ]));
  return { config, ports: { artifactRoot, handlers, authorize: async () => true, signal: new AbortController().signal } };
}
for (const suite of Object.keys(qualificationCases)) {
  test(suite + ': all fixture cases collect verified evidence but never qualify production', async t => {
    const { config, ports } = await fixture(t, suite);
    const result = await runQualificationSuite(config, ports);
    assert.equal(result.assessment.passed, true);
    assert.equal(result.assessment.eligibleForIndependentReview, false);
    assert.equal(result.productionQualified, false);
    assert.equal(result.evidence.length, qualificationCases[suite].length);
  });
}
test('missing handlers, authorization denial and absent artifacts block completion', async t => {
  const { config, ports } = await fixture(t);
  delete ports.handlers['issuer-audience'];
  ports.authorize = async context => context.caseId !== 'signature-expiry';
  ports.handlers['nonce-state'] = async () => ({ outcome: 'pass', evidenceDigest: 'b'.repeat(64) });
  const result = await runQualificationSuite(config, ports);
  assert.equal(result.assessment.passed, false);
  assert.deepEqual(result.assessment.missing, ['issuer-audience', 'signature-expiry', 'nonce-state']);
  assert.equal(result.attempts[0].reason, 'handler-missing');
  assert.equal(result.attempts[1].reason, 'authorization-or-cancellation');
  assert.equal(result.attempts[2].reason, 'execution-or-evidence-error');
});
test('tampered and reused artifact bytes do not count as evidence', async t => {
  const { config, ports } = await fixture(t);
  const first = ports.handlers['issuer-audience'];
  let record;
  ports.handlers['issuer-audience'] = async c => (record = await first(c));
  ports.handlers['signature-expiry'] = async () => record;
  ports.handlers['nonce-state'] = async () => {
    const evidenceDigest = 'c'.repeat(64);
    await writeFile(join(ports.artifactRoot, evidenceDigest + '.evidence'), 'different bytes');
    return { outcome: 'pass', evidenceDigest };
  };
  const result = await runQualificationSuite(config, ports);
  assert.equal(result.assessment.passed, false);
  assert.equal(result.attempts[1].reason, 'invalid-or-reused-evidence');
  assert.equal(result.attempts[2].reason, 'execution-or-evidence-error');
});
test('revocation and cancellation fail closed without dispatching later cases', async t => {
  const { config, ports } = await fixture(t);
  const controller = new AbortController();
  ports.signal = controller.signal;
  let calls = 0;
  ports.authorize = async () => ++calls === 1;
  const first = ports.handlers['issuer-audience'];
  ports.handlers['issuer-audience'] = async c => { const row = await first(c); controller.abort(); return row; };
  const result = await runQualificationSuite(config, ports);
  assert.equal(result.evidence.length, 0);
  assert.equal(calls, 1);
  assert.equal(result.attempts[0].reason, 'cancelled-or-timeout');
  assert.ok(result.attempts.slice(1).every(a => a.reason === 'cancelled'));
});
test('post-execution authorization is checked and production targets are rejected', async t => {
  const { config, ports } = await fixture(t);
  let calls = 0;
  ports.authorize = async () => ++calls === 1;
  const result = await runQualificationSuite(config, ports);
  assert.equal(result.evidence.length, 0);
  assert.equal(result.attempts[0].reason, 'authorization-or-cancellation');
  await assert.rejects(runQualificationSuite({ ...config, scope: { ...config.scope, environment: 'production' } }, ports));
});
