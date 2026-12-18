import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  validateRedirectUris,
  IdentityPlatform,
  MemoryIdentityStore,
} from '../packages/sdk/dist/kingsman/index.js';
test('canonical redirect validator accepts exact URLs and rejects malformed/wildcard/credential inputs', () => {
  const urls = ['https://app.example.invalid/callback?mode=1', 'http://127.0.0.1:3000/callback'];
  assert.deepEqual(validateRedirectUris(urls), urls);
  for (const invalid of [
    'https://*.example.invalid/callback',
    'https://user:pass@app.example.invalid/callback',
    'http://example.invalid/callback',
    'https://app.example.invalid/callback#',
    'https://app.example.invalid/\\callback',
    ' https://app.example.invalid/callback',
    'not-a-url',
  ])
    assert.throws(() => validateRedirectUris([invalid]), /redirect URI/i);
  assert.throws(() => validateRedirectUris([urls[0], urls[0]]), /duplicate/);
  assert.throws(() => validateRedirectUris('https://app.example.invalid/callback'), /list/);
});
const config = {
  apiVersion: 'identity.sapling.dev/v1alpha1',
  kind: 'RealmConfig',
  metadata: { name: 'test-realm', environment: 'test' },
  spec: {
    frontend: { issuer: 'https://identity.example.invalid/realms/test-realm' },
    keys: { providers: [{ name: 'rsa', type: 'rsa-generated', algorithm: 'RS256', active: true }] },
    tokens: {
      defaultSignatureAlgorithm: 'RS256',
      accessToken: { ttl: '5m' },
      refreshToken: { ttl: '1h', rotate: true, reuseDetection: 'revoke-family' },
    },
    sessions: { sso: { idle: '30m', max: '1h' } },
    security: { passwordPolicy: { hashAlgorithm: 'argon2id', minLength: 10 } },
    clients: [
      {
        clientId: 'portal',
        accessType: 'public',
        pkce: 'S256',
        grants: { authorizationCode: true, refreshToken: true },
        redirectUris: ['https://app.example.invalid/callback'],
      },
    ],
  },
};
const now = 1700000000000;
test('canonical provider refuses replacement issuance if family was revoked after the first claim', async () => {
  const store = new MemoryIdentityStore(),
    realm = config.metadata.name;
  const user = {
    id: 'u',
    username: 'u',
    email: 'u@example.invalid',
    emailVerified: true,
    enabled: true,
    groups: [],
    roles: [],
    createdAt: now,
  };
  await store.put(realm, 'users', user);
  await store.put(realm, 'sessions', {
    id: 's',
    userId: 'u',
    idleUntil: now + 100000,
    expiresAt: now + 100000,
    revoked: false,
  });
  const { createHash } = await import('node:crypto');
  const token = 'old-token';
  await store.put(realm, 'refresh-tokens', {
    id: createHash('sha256').update(token).digest('hex'),
    family: 'family',
    userId: 'u',
    sessionId: 's',
    clientId: 'portal',
    scope: 'openid',
    expiresAt: now + 100000,
  });
  const original = store.list.bind(store);
  let injected = false;
  store.list = async (t, c) => {
    if (c === 'organizations' && !injected) {
      injected = true;
      await store.put(realm, 'refresh-families', { id: 'family', revoked: true });
    }
    return original(t, c);
  };
  const platform = new IdentityPlatform(config, { store, now: () => now });
  await assert.rejects(
    platform.refresh({ clientId: 'portal', refreshToken: token }),
    /family revoked/,
  );
  assert.equal((await store.list(realm, 'refresh-tokens')).length, 1);
});
