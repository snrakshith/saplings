// Batch 38: an operator-supplied live acceptance collector, not a provider implementation.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIREMENTS = {
  'IDP-12-024': {
    refs: ['signedWebhookRef', 'settlementRef', 'paymentRef'],
    checks: [
      'signatureVerified',
      'settlementMatched',
      'currencyAndAmountMatched',
      'replayRejected',
    ],
  },
  'IDP-12-036': {
    refs: ['providerReceiptRef', 'recipientEvidenceRef'],
    checks: ['deliveryConfirmed', 'targetRecipientMatched', 'tenantScopeVerified'],
  },
  'IDP-12-046': {
    refs: ['signedDeliveryRef', 'receiverReceiptRef'],
    checks: [
      'externalReceiverConfirmed',
      'signatureVerified',
      'tamperedSignatureRejected',
      'replayRejected',
    ],
  },
  'IDP-12-083': {
    refs: ['paginationRef', 'versionRef', 'permissionRef', 'quotaRef', 'deletionRef'],
    checks: [
      'paginationComplete',
      'versionVerified',
      'foreignAccessDenied',
      'quotaReconciled',
      'deletionVerified',
    ],
  },
  'IDP-12-109': {
    refs: ['membershipRef', 'billingRef', 'supportRef'],
    checks: ['membershipVerified', 'billingVerified', 'supportVerified', 'foreignTenantDenied'],
  },
};
export const taskIds = Object.freeze(Object.keys(REQUIREMENTS));

function validRef(value) {
  return (
    typeof value === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(value) &&
    !/^(mock|fixture|synthetic|example|placeholder|test-only|fake|dummy|simulated)(?:$|[-_:.\/])/i.test(
      value,
    ) &&
    !/^[a-z]+:\/\//i.test(value)
  );
}

export function validateEvidence(taskId, value) {
  const rule = Object.hasOwn(REQUIREMENTS, taskId) ? REQUIREMENTS[taskId] : undefined;
  if (!rule) throw new Error('Unknown task');
  if (!value || value.verified !== true || value.mode !== 'live-sandbox') return null;
  if (
    !value.refs ||
    !value.checks ||
    !Object.hasOwn(value, 'refs') ||
    !Object.hasOwn(value, 'checks')
  )
    return null;
  const refs = {};
  for (const key of rule.refs) {
    if (!Object.hasOwn(value.refs, key) || !validRef(value.refs[key])) return null;
    refs[key] = value.refs[key];
  }
  if (new Set(Object.values(refs)).size !== rule.refs.length) return null;
  for (const key of rule.checks) {
    if (!Object.hasOwn(value.checks, key) || value.checks[key] !== true) return null;
  }
  return { refs, checks: Object.fromEntries(rule.checks.map((key) => [key, true])) };
}

export async function collectAcceptance({ environmentId, sourceCommit, checks, confirm }) {
  if (confirm !== 'yes') throw new Error('Explicit disposable sandbox approval required');
  if (
    !validRef(environmentId) ||
    !/^[a-f0-9]{40}$/.test(sourceCommit ?? '') ||
    typeof checks !== 'object' ||
    checks === null
  )
    throw new Error('Invalid environment, source commit or check registry');
  const results = [];
  for (const taskId of Object.keys(REQUIREMENTS)) {
    if (!Object.hasOwn(checks, taskId) || typeof checks[taskId] !== 'function') {
      results.push({ taskId, status: 'blocked', reason: 'missing-live-check' });
      continue;
    }
    try {
      const evidence = validateEvidence(
        taskId,
        await checks[taskId]({ environmentId, sourceCommit }),
      );
      if (!evidence) {
        results.push({ taskId, status: 'blocked', reason: 'incomplete-live-evidence' });
      } else {
        results.push({ taskId, status: 'evidence-received', ...evidence });
      }
    } catch {
      results.push({ taskId, status: 'blocked', reason: 'live-check-failed' });
    }
  }
  return {
    schema: 'saplings-console-batch-38-acceptance-v1',
    mode: 'operator-supplied-live-sandbox',
    environmentId,
    sourceCommit,
    at: new Date().toISOString(),
    decision: results.every((r) => r.status === 'evidence-received')
      ? 'REQUIRES_INDEPENDENT_REVIEW'
      : 'BLOCKED',
    results,
  };
}

async function main() {
  const confirm = process.env.SAPLING_SANDBOX_CONFIRM;
  const file = process.env.SAPLING_BATCH_38_TEST_MODULE;
  if (confirm !== 'yes' || !file) {
    throw new Error(
      'Set SAPLING_BATCH_38_TEST_MODULE and SAPLING_SANDBOX_CONFIRM=yes for a disposable approved sandbox',
    );
  }
  const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (
    execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
      encoding: 'utf8',
    }).trim()
  ) {
    throw new Error('Use a clean source checkout; keep operator modules and evidence outside it');
  }
  const { environmentId, checks } = await import(pathToFileURL(resolve(file)).href);
  const report = await collectAcceptance({ environmentId, sourceCommit, checks, confirm });
  const output = JSON.stringify(report, null, 2) + '\n';
  if (process.env.SAPLING_BATCH_38_OUTPUT) {
    writeFileSync(resolve(process.env.SAPLING_BATCH_38_OUTPUT), output, {
      flag: 'wx',
      mode: 0o600,
    });
  }
  process.stdout.write(output);
  if (report.decision === 'BLOCKED') process.exitCode = 1;
}

if (
  process.argv[1] &&
  (import.meta.url === pathToFileURL(resolve(process.argv[1])).href ||
    new URL('../../ops/batch-38-acceptance.mjs', import.meta.url).href ===
      pathToFileURL(resolve(process.argv[1])).href)
) {
  main().catch(() => {
    // Never print provider exceptions or credentials.
    process.stderr.write(
      'Batch 38 acceptance could not run; check sandbox approval, checkout and module configuration.\n',
    );
    process.exitCode = 1;
  });
}
