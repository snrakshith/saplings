import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qualifyExistingSource } from '../dist/server/projects/provisioning/qualification.js';
import { projectProvisioningHost } from '../dist/server/projects/provisioning/host.js';
const files = [
  { path: 'package.json', content: '{}' },
  {
    path: '.github/workflows/ci.yml',
    content:
      'name: ci\npermissions: read-all\njobs:\n  build:\n    steps:\n      - uses: actions/checkout@' +
      'a'.repeat(40) +
      '\n',
  },
];
test('existing pinned workflow qualifies local preflight without altering bytes', () =>
  assert.deepEqual(qualifyExistingSource(files).blockers, []));
test('preflight rejects unpinned actions and secret files without revealing credentials', () => {
  const secret = 'ghp_' + 'x'.repeat(35);
  const result = qualifyExistingSource([
    { path: 'package.json', content: '{}' },
    { path: '.env', content: secret },
    {
      path: '.github/workflows/ci.yml',
      content: 'jobs:\n  build:\n    steps:\n      - uses: actions/checkout@v4\n',
    },
  ]);
  assert.ok(result.blockers.length >= 3);
  assert.ok(!JSON.stringify(result).includes(secret));
});
test('live host defaults disabled and refuses missing approval', () => {
  assert.equal(projectProvisioningHost({}).provider, undefined);
  assert.throws(
    () => projectProvisioningHost({ SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING: '1' }),
    /sandbox approval/,
  );
  assert.throws(
    () =>
      projectProvisioningHost({
        SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING: '1',
        SAPLINGS_CONSOLE_PROJECT_SANDBOX_APPROVED: '1',
      }),
    /key file/,
  );
});

import { codeownerBlockers } from '../dist/server/projects/provisioning/qualification.js';
test('ownership policy uses GitHub precedence and never mutates existing assets', () => {
  const base = [{ path: 'CODEOWNERS', content: '* @example-org/team\n' }];
  assert.deepEqual(codeownerBlockers(base, true), []);
  assert.ok(codeownerBlockers([], true).length);
  assert.deepEqual(codeownerBlockers([], false), []);
  assert.ok(
    codeownerBlockers([...base, { path: '.github/CODEOWNERS', content: '# no owners' }], true)
      .length,
  );
  assert.equal(base[0].content, '* @example-org/team\n');
});
test('mandatory workflow preflight rejects malformed, duplicate, unpinned and overprivileged policies', () => {
  for (const content of [
    'jobs: [',
    'permissions: read-all\npermissions: write-all\njobs: {}',
    'permissions: write-all\njobs:\n  build:\n    steps: []',
    'permissions: read-all\njobs:\n  build:\n    permissions: write-all\n    steps: []',
    'permissions: read-all\njobs:\n  build:\n    steps:\n      - uses: docker://example/image:latest',
  ]) {
    assert.ok(
      qualifyExistingSource([
        { path: 'package.json', content: '{}' },
        { path: '.github/workflows/ci.yml', content },
      ]).blockers.length,
    );
  }
});

import { generateKeyPairSync, sign } from 'node:crypto';
import {
  templateSecurityGate,
  qualificationBinding,
} from '../dist/server/projects/provisioning/security-qualification.js';
import { securityAttestationPayload } from '../dist/server/security-attestation.js';
test('independent security qualification is bound to exact snapshot, scanner receipts, policy and expiry', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const category = 'mobile-saas',
    snapshotDigest = 'b'.repeat(64),
    checks = ['security', 'build'],
    now = 1000000,
    expiresAt = now + 1000;
  const scans = ['sast', 'sca', 'secrets', 'iac', 'container'].map((kind) => ({
    kind,
    reportSha256: 'c'.repeat(64),
    status: 'passed',
  }));
  const keyId = 'fixture',
    observedAt = now,
    keys = [
      {
        id: keyId,
        source: 'release-provenance',
        publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
        validFrom: 0,
        validUntil: now + 10000,
      },
    ];
  const payload = securityAttestationPayload(
    'release-provenance',
    'project-self-service:' + category,
    'shared',
    qualificationBinding(category, snapshotDigest, checks, scans, true),
    keyId,
    observedAt,
    expiresAt,
  );
  const attestation = {
    keyId,
    observedAt,
    expiresAt,
    signature: sign(null, Buffer.from(payload), privateKey).toString('base64url'),
  };
  const entry = { category, snapshotDigest, checks, scans, attestation },
    qualified = { [category]: snapshotDigest };
  let time = now;
  const gate = templateSecurityGate([entry], keys, qualified, checks, true, () => time);
  assert.deepEqual(gate(category, snapshotDigest), []);
  assert.ok(gate(category, 'd'.repeat(64)).length);
  assert.throws(() =>
    templateSecurityGate(
      [{ ...entry, scans: scans.slice(1) }],
      keys,
      qualified,
      checks,
      true,
      () => time,
    ),
  );
  assert.throws(() =>
    templateSecurityGate(
      [{ ...entry, scans: scans.map((s, i) => (i ? s : { ...s, reportSha256: 'e'.repeat(64) })) }],
      keys,
      qualified,
      checks,
      true,
      () => time,
    ),
  );
  assert.throws(() => templateSecurityGate([entry], keys, qualified, checks, false, () => time));
  assert.throws(() =>
    templateSecurityGate(
      [entry],
      keys.map((k) => ({ ...k, revoked: true })),
      qualified,
      checks,
      true,
      () => time,
    ),
  );
  time = expiresAt;
  assert.ok(gate(category, snapshotDigest).length);
});
