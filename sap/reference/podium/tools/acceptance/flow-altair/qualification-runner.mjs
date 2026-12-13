import { assessQualification, qualificationCases } from '../../../dist/server/delivery/qualification-evidence.js';
import { artifactDigest } from '../production-evidence/verify.mjs';

const suites = Object.keys(qualificationCases);
const id = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const digest = /^[a-f0-9]{64}$/;
const validId = (v) => typeof v === 'string' && id.test(v);

/**
 * Trusted host-only execution seam. The host owns the case implementations, isolated
 * target, authorization and protected content-addressed evidence directory.
 * No commands, URLs, provider credentials or default live workload are accepted here.
 * Each handler must cooperate with cancellation; never start another case while one
 * is outstanding. A verified hash proves bytes, not correctness of a collector.
 */
export async function runQualificationSuite(config, { authorize, handlers, artifactRoot, signal }) {
  const { suite, mode, commit, campaign, scope, timeoutMs } = config;
  if (!suites.includes(suite) || !['fixture', 'isolated-live'].includes(mode)
      || typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit)
      || !validId(campaign) || !scope || !validId(scope.projectId)
      || !validId(scope.tenantId) || !['test', 'staging'].includes(scope.environment)
      || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000
      || typeof authorize !== 'function' || typeof artifactRoot !== 'string'
      || !artifactRoot || !handlers || typeof handlers !== 'object'
      || !signal || typeof signal.aborted !== 'boolean') {
    throw Error('Invalid qualification configuration.');
  }
  const required = qualificationCases[suite];
  if (Object.keys(handlers).some((key) => !required.includes(key))) {
    throw Error('Unknown qualification handler.');
  }
  const target = Object.freeze({
    suite, mode, commit, campaign,
    scope: Object.freeze({ projectId: scope.projectId, tenantId: scope.tenantId, environment: scope.environment }),
  });
  const evidence = [], attempts = [], used = new Set();
  for (const caseId of required) {
    const context = Object.freeze({ ...target, caseId });
    const block = (reason) => attempts.push({ caseId, status: 'blocked', reason });
    if (signal.aborted) { block('cancelled'); continue; }
    const handler = Object.hasOwn(handlers, caseId) ? handlers[caseId] : undefined;
    if (typeof handler !== 'function') { block('handler-missing'); continue; }
    const caseSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
    try {
      if (await authorize(context, caseSignal) !== true || caseSignal.aborted) {
        block('authorization-or-cancellation'); continue;
      }
      const result = await handler(context, caseSignal);
      if (caseSignal.aborted) { block('cancelled-or-timeout'); continue; }
      if (!result || !['pass', 'fail', 'blocked'].includes(result.outcome)
          || typeof result.evidenceDigest !== 'string' || !digest.test(result.evidenceDigest)
          || used.has(result.evidenceDigest)) {
        block('invalid-or-reused-evidence'); continue;
      }
      // Reuse the protected evidence verifier: bounded regular file and actual byte hash.
      await artifactDigest(artifactRoot, 'sha256:' + result.evidenceDigest);
      if (await authorize(context, caseSignal) !== true || caseSignal.aborted) {
        block('authorization-or-cancellation'); continue;
      }
      used.add(result.evidenceDigest);
      evidence.push({ caseId, outcome: result.outcome, evidenceDigest: result.evidenceDigest });
      attempts.push({ caseId, status: result.outcome });
    } catch {
      // Never expose raw provider errors, paths, output or credentials.
      block('execution-or-evidence-error');
    }
  }
  const assessment = assessQualification(suite, evidence, mode);
  return {
    schema: 'saplings-flow-altair-qualification-run-v1', ...target,
    attempts, evidence, assessment,
    // The existing assessment is only a candidate for independent review.
    productionQualified: false,
  };
}
