import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, randomBytes } from 'node:crypto';
import { test } from 'vitest';
import { idTokenVerifier } from '../../../../packages/sdk/src/kingsman/id-token.ts';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256', use: 'sig' };
const settings = { issuer: 'https://id.example/realm', jwksUrl: 'https://id.example/keys' };
const nonce = randomBytes(32).toString('base64url'),
  access = 'fixture-access-token',
  time = 1700000000;
const claims = {
  iss: settings.issuer,
  sub: 'alice',
  aud: 'console',
  nonce,
  iat: time,
  exp: time + 300,
  at_hash: createHash('sha256').update(access).digest().subarray(0, 16).toString('base64url'),
};
const encode = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(patch = {}, header = { alg: 'RS256', kid: 'fixture', typ: 'JWT' }) {
  const raw = encode(header) + '.' + encode({ ...claims, ...patch });
  return raw + '.' + sign('RSA-SHA256', Buffer.from(raw), privateKey).toString('base64url');
}
const check = (keys = [jwk]) =>
  idTokenVerifier(
    settings,
    'console',
    async (url, init) => {
      assert.equal(String(url), settings.jwksUrl);
      assert.equal(init.redirect, 'error');
      return Response.json({ keys });
    },
    () => time * 1000,
  );
test('signed ID token is nonce, audience, issuer and access-token bound', async () => {
  assert.deepEqual(await check()(jwt(), nonce, access), {
    subject: 'alice',
    expiresAt: (time + 300) * 1000,
  });
  await assert.rejects(check()(jwt(), nonce, 'wrong'));
  await assert.rejects(check()(jwt(), randomBytes(32).toString('base64url'), access));
});
test('reject wrong claims, stale token and unauthorized multiple audiences', async () => {
  for (const patch of [
    { iss: 'https://bad.example' },
    { aud: 'other' },
    { aud: ['console', 'other'] },
    { azp: 'other' },
    { exp: time },
    { iat: time - 601 },
    { nbf: time + 1 },
    { sub: '' },
  ])
    await assert.rejects(check()(jwt(patch), nonce, access));
  assert.equal(
    (await check()(jwt({ aud: ['console', 'other'], azp: 'console' }), nonce, access)).subject,
    'alice',
  );
});
test('reject untrusted header, signature and ambiguous or weak keys', async () => {
  await assert.rejects(check()(jwt({}, { alg: 'none', kid: 'fixture' }), nonce, access));
  await assert.rejects(
    check()(jwt({}, { alg: 'RS256', kid: 'fixture', jku: 'https://evil.example' }), nonce, access),
  );
  const token = jwt();
  const parts = token.split('.');
  parts[2] = randomBytes(256).toString('base64url');
  await assert.rejects(check()(parts.join('.'), nonce, access));
  for (const keys of [[], [jwk, jwk], [{ ...jwk, use: 'enc' }]])
    await assert.rejects(check(keys)(token, nonce, access));
  assert.throws(() =>
    idTokenVerifier({ ...settings, jwksUrl: 'https://evil.example/keys' }, 'console'),
  );
});
