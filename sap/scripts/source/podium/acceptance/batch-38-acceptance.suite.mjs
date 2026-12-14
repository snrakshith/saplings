import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectAcceptance, taskIds, validateEvidence } from './batch-38-acceptance.mjs';

// Synthetic inputs exercise the collector only. They are never live acceptance evidence.
const evidence = {
  'IDP-12-024': {
    refs: { signedWebhookRef: 'event-1', settlementRef: 'settlement-1', paymentRef: 'payment-1' },
    checks: {
      signatureVerified: true,
      settlementMatched: true,
      currencyAndAmountMatched: true,
      replayRejected: true,
    },
  },
  'IDP-12-036': {
    refs: { providerReceiptRef: 'provider-1', recipientEvidenceRef: 'recipient-1' },
    checks: { deliveryConfirmed: true, targetRecipientMatched: true, tenantScopeVerified: true },
  },
  'IDP-12-046': {
    refs: { signedDeliveryRef: 'delivery-1', receiverReceiptRef: 'receiver-1' },
    checks: {
      externalReceiverConfirmed: true,
      signatureVerified: true,
      tamperedSignatureRejected: true,
      replayRejected: true,
    },
  },
  'IDP-12-083': {
    refs: {
      paginationRef: 'page-1',
      versionRef: 'version-1',
      permissionRef: 'policy-1',
      quotaRef: 'quota-1',
      deletionRef: 'delete-1',
    },
    checks: {
      paginationComplete: true,
      versionVerified: true,
      foreignAccessDenied: true,
      quotaReconciled: true,
      deletionVerified: true,
    },
  },
  'IDP-12-109': {
    refs: { membershipRef: 'member-1', billingRef: 'invoice-1', supportRef: 'ticket-1' },
    checks: {
      membershipVerified: true,
      billingVerified: true,
      supportVerified: true,
      foreignTenantDenied: true,
    },
  },
};

const resultFor = (id) => ({
  verified: true,
  mode: 'live-sandbox',
  ...structuredClone(evidence[id]),
});
const options = { environmentId: 'staging-38', sourceCommit: 'a'.repeat(40), confirm: 'yes' };
const registry = () => Object.fromEntries(taskIds.map((id) => [id, async () => resultFor(id)]));

test('all five assigned task contracts reject missing references and false assertions', () => {
  assert.deepEqual(taskIds, Object.keys(evidence));
  for (const id of taskIds) {
    assert.deepEqual(validateEvidence(id, resultFor(id)), evidence[id]);
    for (const key of Object.keys(evidence[id].refs)) {
      const result = resultFor(id);
      delete result.refs[key];
      assert.equal(validateEvidence(id, result), null);
    }
    for (const key of Object.keys(evidence[id].checks)) {
      const result = resultFor(id);
      result.checks[key] = false;
      assert.equal(validateEvidence(id, result), null);
      delete result.checks[key];
      assert.equal(validateEvidence(id, result), null);
    }
  }
});

test('mock mode, synthetic prefixes, URLs, duplicate references and unknown IDs are rejected', () => {
  const id = 'IDP-12-024';
  assert.equal(validateEvidence(id, { ...resultFor(id), mode: 'mock' }), null);
  for (const bad of [
    'mock-1',
    'fixture:1',
    'synthetic-1',
    'https://example.org/secret',
    '',
    'bad ref',
  ]) {
    const result = resultFor(id);
    result.refs.signedWebhookRef = bad;
    assert.equal(validateEvidence(id, result), null);
  }
  const duplicate = resultFor(id);
  duplicate.refs.signedWebhookRef = duplicate.refs.paymentRef;
  assert.equal(validateEvidence(id, duplicate), null);
  assert.throws(() => validateEvidence('IDP-01-001', resultFor(id)));
});

test('sandbox approval and source identity are mandatory before running checks', async () => {
  let calls = 0;
  const checks = {
    'IDP-12-024': () => {
      calls++;
    },
  };
  await assert.rejects(collectAcceptance({ ...options, checks, confirm: 'no' }));
  await assert.rejects(collectAcceptance({ ...options, checks, sourceCommit: 'main' }));
  await assert.rejects(collectAcceptance({ ...options, checks, environmentId: 'mock-env' }));
  assert.equal(calls, 0);
});

test('one failed or incomplete check blocks the batch without leaking exceptions', async () => {
  const checks = registry();
  delete checks['IDP-12-024'];
  checks['IDP-12-036'] = () => {
    throw new Error('private credential example');
  };
  checks['IDP-12-046'] = () => ({ verified: true });
  const report = await collectAcceptance({ ...options, checks });
  assert.equal(report.decision, 'BLOCKED');
  assert.deepEqual(
    report.results.slice(0, 3).map((r) => r.reason),
    ['missing-live-check', 'live-check-failed', 'incomplete-live-evidence'],
  );
  assert.equal(report.results.filter((r) => r.status === 'evidence-received').length, 2);
  assert.equal(JSON.stringify(report).includes('private credential example'), false);
});

test('complete input yields review-required, never automatic task closure', async () => {
  const checks = registry();
  checks['IDP-12-109'] = ({ environmentId, sourceCommit }) => {
    assert.equal(environmentId, options.environmentId);
    assert.equal(sourceCommit, options.sourceCommit);
    return { ...resultFor('IDP-12-109'), credential: 'should-not-appear' };
  };
  const report = await collectAcceptance({ ...options, checks });
  assert.equal(report.decision, 'REQUIRES_INDEPENDENT_REVIEW');
  assert.equal(report.results.length, 5);
  assert.ok(report.results.every((r) => r.status === 'evidence-received'));
  assert.equal(JSON.stringify(report).includes('should-not-appear'), false);
});
