import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  SecurityAttestations,
  securityAttestationPayload,
} from '../dist/server/security-attestation.js';
const now = 1000000,
  pair = generateKeyPairSync('ed25519'),
  other = generateKeyPairSync('ed25519');
const key = {
  id: 'k',
  source: 'security-remediation',
  publicKey: pair.publicKey.export({ format: 'pem', type: 'spki' }),
  validFrom: 0,
  validUntil: now + 10000,
};
const service = new SecurityAttestations([key]);
const purpose = 'security-remediation',
  project = 'p',
  env = 'development',
  binding = ['fixed', 'finding-1', 'scan-a', 'scan-b'];
function signed({
  p = project,
  e = env,
  b = binding,
  source = purpose,
  privateKey = pair.privateKey,
  observedAt = now,
  expiresAt = now + 1000,
} = {}) {
  return {
    keyId: 'k',
    observedAt,
    expiresAt,
    signature: sign(
      null,
      Buffer.from(securityAttestationPayload(source, p, e, b, 'k', observedAt, expiresAt)),
      privateKey,
    ).toString('base64url'),
  };
}
const verify = (input, b = binding) => service.verify(purpose, project, env, b, input, now);
test('valid signed statement and exact scope verification', () => {
  const stamp = verify(signed());
  assert.equal(service.current(purpose, project, env, binding, stamp, now), true);
});
test('reject forged signature', () =>
  assert.throws(() => verify(signed({ privateKey: other.privateKey }))));
test('reject cross-project, cross-environment and substituted finding', () => {
  assert.throws(() => verify(signed({ p: 'other' })));
  assert.throws(() => verify(signed({ e: 'production' })));
  assert.throws(() => verify(signed(), ['fixed', 'different', 'scan-a', 'scan-b']));
});
test('reject wrong-purpose key', () =>
  assert.throws(() =>
    service.verify(
      'release-provenance',
      project,
      env,
      binding,
      signed({ source: 'release-provenance' }),
      now,
    ),
  ));
test('reject expired, future, or extra-field statements', () => {
  assert.throws(() => verify(signed({ observedAt: now - 500, expiresAt: now })));
  assert.throws(() => verify(signed({ observedAt: now + 1 })));
  assert.throws(() => verify({ ...signed(), unexpected: true }));
});
test('revocation, rotation and expiry invalidate stored evidence', () => {
  const stamp = verify(signed());
  assert.equal(service.current(purpose, project, env, binding, stamp, now + 1000), false);
  assert.equal(
    new SecurityAttestations([{ ...key, revoked: true }]).current(
      purpose,
      project,
      env,
      binding,
      stamp,
      now,
    ),
    false,
  );
  assert.equal(
    new SecurityAttestations([
      { ...key, publicKey: other.publicKey.export({ format: 'pem', type: 'spki' }) },
    ]).current(purpose, project, env, binding, stamp, now),
    false,
  );
});
