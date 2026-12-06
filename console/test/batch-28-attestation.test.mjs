import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SecurityEvidence } from '../dist/server/security-evidence.js';
import { securityAttestationPayload } from '../dist/server/security-attestation.js';
const admin = { id: 'admin', role: 'admin', projects: [] };
const operator = {
  id: 'operator',
  role: 'operator',
  projects: ['p'],
  environments: ['development'],
};
const env = 'development',
  project = 'p',
  originalCommit = 'a'.repeat(40),
  fixedCommit = 'b'.repeat(40);
const keys = generateKeyPairSync('ed25519'),
  releaseKeys = generateKeyPairSync('ed25519');
const trust = [
  {
    id: 'security',
    source: 'security-remediation',
    publicKey: keys.publicKey.export({ type: 'spki', format: 'pem' }),
    validFrom: 0,
    validUntil: 10000000,
  },
  {
    id: 'release',
    source: 'release-provenance',
    publicKey: releaseKeys.publicKey.export({ type: 'spki', format: 'pem' }),
    validFrom: 0,
    validUntil: 10000000,
  },
];
function attest(purpose, binding, now, key = keys.privateKey, keyId = 'security', scope = project) {
  const observedAt = now,
    expiresAt = now + 1000;
  return {
    keyId,
    observedAt,
    expiresAt,
    signature: sign(
      null,
      Buffer.from(
        securityAttestationPayload(purpose, scope, env, binding, keyId, observedAt, expiresAt),
      ),
      key,
    ).toString('base64url'),
  };
}
test('remediation requires a signed finding-specific assertion, expires and is invalidated on reopen', () => {
  const db = new DatabaseSync(':memory:');
  let now = 1000000;
  const service = new SecurityEvidence(db, () => now, trust);
  const original = service.ingest(operator, project, env, {
    kind: 'sast',
    commit: originalCommit,
    artifact: JSON.stringify({ runs: [{ results: [{ ruleId: 'rule', level: 'error' }] }] }),
  });
  let finding = service.list(operator, project, env, undefined).items[0];
  now++;
  const later = service.ingest(operator, project, env, {
    kind: 'sast',
    commit: fixedCommit,
    artifact: JSON.stringify({ runs: [{ results: [] }] }),
  });
  const scans = service.scans(operator, project, env);
  const binding = [
    'fixed',
    finding.id,
    finding.proofEpoch,
    'sast',
    original.scanId,
    originalCommit,
    scans.find((x) => x.id === original.scanId).digest,
    later.scanId,
    fixedCommit,
    scans.find((x) => x.id === later.scanId).digest,
  ];
  const change = (action, params) => {
    finding = service.change(operator, project, env, action, {
      id: finding.id,
      revision: finding.revision,
      ...params,
    });
  };
  assert.throws(() =>
    change('proof', {
      scanId: later.scanId,
      attestation: attest(
        'security-remediation',
        binding,
        now,
        keys.privateKey,
        'security',
        'wrong-project',
      ),
    }),
  );
  assert.throws(() =>
    change('proof', {
      scanId: later.scanId,
      attestation: attest('security-remediation', binding, now, releaseKeys.privateKey, 'release'),
    }),
  );
  assert.throws(() =>
    change('proof', {
      scanId: later.scanId,
      attestation: attest('security-remediation', binding, now - 1),
    }),
  );
  change('proof', {
    scanId: later.scanId,
    attestation: attest('security-remediation', binding, now),
  });
  assert.throws(() =>
    change('proof', {
      scanId: later.scanId,
      attestation: attest(
        'security-remediation',
        binding.map((v, i) => (i === 1 ? 'other-finding' : v)),
        now,
      ),
    }),
  );
  assert.equal(service.list(operator, project, env, undefined).items[0].proof.verified, true);
  assert.equal(finding.status, 'open');
  assert.throws(() => change('proof', { scanId: later.scanId }));
  const revoked = new SecurityEvidence(
    db,
    () => now,
    trust.map((x) => ({ ...x, revoked: true })),
  );
  assert.equal(revoked.list(operator, project, env, undefined).items[0].proof.verified, false);
  now += 1001;
  assert.equal(service.list(operator, project, env, undefined).items[0].proof.verified, false);
  change('transition', { status: 'in-progress' });
  change('transition', { status: 'resolved' });
  change('transition', { status: 'open' });
  assert.equal(service.list(operator, project, env, undefined).items[0].proof, null);
  assert.throws(() =>
    change('proof', {
      scanId: later.scanId,
      attestation: attest('security-remediation', binding, now),
    }),
  );
  db.close();
});
test('release provenance binds exact release revision, source digest, repository, run, commit and artifact', () => {
  const db = new DatabaseSync(':memory:');
  let now = 1000000;
  const releaseId = '00000000-0000-0000-0000-000000000001',
    source = 'c'.repeat(64),
    artifact = 'd'.repeat(64);
  db.exec(
    'CREATE TABLE software_releases(project_id TEXT,id TEXT,revision INTEGER,digest TEXT,status TEXT)',
  );
  db.prepare('INSERT INTO software_releases VALUES(?,?,?,?,?)').run(
    project,
    releaseId,
    1,
    source,
    'published',
  );
  const service = new SecurityEvidence(db, () => now, trust);
  const input = {
    releaseId,
    repository: 'owner/repo',
    run: '123',
    commit: fixedCommit,
    artifactId: 5,
    artifactDigest: artifact,
  };
  const binding = [
    'release-source',
    releaseId,
    1,
    source,
    input.repository,
    input.run,
    input.commit,
    input.artifactId,
    artifact,
  ];
  const attestation = attest('release-provenance', binding, now, releaseKeys.privateKey, 'release');
  assert.throws(() =>
    service.releaseAssociation(admin, project, env, { ...input, artifactId: 6, attestation }),
  );
  assert.throws(() =>
    service.releaseAssociation(operator, project, env, { ...input, attestation }),
  );
  service.releaseAssociation(admin, project, env, { ...input, attestation });
  const record = service.releases(admin, project, env)[0];
  assert.equal(record.releaseSourceCommitVerified, true);
  assert.equal(record.artifactContentsVerified, false);
  assert.throws(() => service.releaseAssociation(admin, project, env, input));
  db.prepare('UPDATE software_releases SET revision=2 WHERE id=?').run(releaseId);
  assert.equal(service.releases(admin, project, env)[0].releaseSourceCommitVerified, false);
  db.close();
});
