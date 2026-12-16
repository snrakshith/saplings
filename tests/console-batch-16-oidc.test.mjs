import { test } from 'vitest';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { discoverOidc, verifyOidcIdToken } from '../packages/sdk/src/kingsman/oidc-verification.ts';
const pins = {
  issuer: 'https://id.example.invalid/realms/console',
  authorizationEndpoint: 'https://id.example.invalid/authorize',
  tokenEndpoint: 'https://id.example.invalid/token',
  jwksUri: 'https://id.example.invalid/jwks',
  clientId: 'console',
};
const nonce = 'n'.repeat(43),
  now = () => 1700000000000;
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = {
  ...keys.publicKey.export({ format: 'jwk' }),
  kid: 'primary',
  alg: 'RS256',
  use: 'sig',
};
const metadata = {
  issuer: pins.issuer,
  authorization_endpoint: pins.authorizationEndpoint,
  token_endpoint: pins.tokenEndpoint,
  jwks_uri: pins.jwksUri,
  id_token_signing_alg_values_supported: ['RS256'],
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
};
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (patch = {}, head = {}, key = keys.privateKey) => {
  const message =
    b64({ alg: 'RS256', kid: 'primary', ...head }) +
    '.' +
    b64({
      iss: pins.issuer,
      aud: pins.clientId,
      sub: 'operator',
      nonce,
      iat: 1700000000,
      exp: 1700000300,
      ...patch,
    });
  return message + '.' + sign('RSA-SHA256', Buffer.from(message), key).toString('base64url');
};
const fetchKeys = async (url, options) => {
  assert.equal(String(url), pins.jwksUri);
  assert.equal(options.redirect, 'error');
  return Response.json({ keys: [jwk] });
};
test('IDP-04-013 valid signed ID token', async () =>
  assert.deepEqual(await verifyOidcIdToken(pins, jwt(), nonce, fetchKeys, now), {
    subject: 'operator',
    expiresIn: 300,
  }));
test('IDP-04-013 wrong issuer, audience, nonce, expiry, iat and nbf rejected', async () => {
  for (const patch of [
    { iss: 'https://evil.invalid' },
    { aud: 'another-client' },
    { nonce: 'x'.repeat(43) },
    { exp: 1700000000 },
    { iat: 1699999000 },
    { nbf: 1700000001 },
    { sub: '' },
    { aud: ['console', 'other'] },
    { azp: 'other' },
  ])
    await assert.rejects(verifyOidcIdToken(pins, jwt(patch), nonce, fetchKeys, now));
});
test('IDP-04-013 wrong key, unsigned and key injection rejected', async () => {
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  for (const token of [
    jwt({}, {}, other.privateKey),
    jwt({}, { alg: 'none' }),
    jwt({}, { jku: 'https://evil.invalid/jwks' }),
    jwt({}, { kid: 'other' }),
  ])
    await assert.rejects(verifyOidcIdToken(pins, token, nonce, fetchKeys, now));
  await assert.rejects(
    verifyOidcIdToken(pins, jwt(), nonce, async () => Response.json({ keys: [jwk, jwk] }), now),
  );
});
test('IDP-04-014 pins exact discovery endpoints and requires code S256 RS256', async () => {
  await discoverOidc(pins, async (url, options) => {
    assert.equal(String(url), pins.issuer + '/.well-known/openid-configuration');
    assert.equal(options.redirect, 'error');
    return Response.json(metadata);
  });
  for (const patch of [
    { issuer: 'https://evil.invalid' },
    { authorization_endpoint: 'https://evil.invalid' },
    { token_endpoint: 'https://evil.invalid' },
    { jwks_uri: 'https://evil.invalid' },
    { code_challenge_methods_supported: ['plain'] },
    { id_token_signing_alg_values_supported: ['HS256'] },
    { response_types_supported: ['token'] },
  ])
    await assert.rejects(discoverOidc(pins, async () => Response.json({ ...metadata, ...patch })));
});
test('IDP-04-014 invalid HTTPS pins and oversized metadata rejected', async () => {
  await assert.rejects(
    discoverOidc({ ...pins, jwksUri: 'http://evil.invalid' }, async () => {
      throw Error('must not fetch');
    }),
  );
  await assert.rejects(discoverOidc(pins, async () => new Response('x'.repeat(65537))));
});
