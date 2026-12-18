import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import {
  memoryBrowserState,
  sqliteBrowserState,
} from '../platforms/podium/src/server/browser-state.ts';
import { authorizationCodeClient } from '../packages/sdk/src/kingsman/authorization-code-client.ts';
const entry = {
  token: 'access-private',
  refreshToken: 'refresh-private',
  expires: 120,
  absoluteExpires: 200,
  accessExpires: 150,
  subject: 'alice',
  principalEpoch: 0,
  oidcVerified: true,
};
const makeDb = () => {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE console_browser_state(scope TEXT,kind TEXT,id TEXT,expires INTEGER,payload TEXT,PRIMARY KEY(scope,kind,id)) STRICT',
  );
  return db;
};
for (const mode of ['memory', 'sqlite'])
  test(mode + ' idle renewal bounded by absolute lifetime and principal logout', () => {
    const db = mode === 'sqlite' ? makeDb() : undefined,
      store = db ? sqliteBrowserState(db, randomBytes(32), 'scope') : memoryBrowserState();
    try {
      assert.ok(store.put('session', 'one', entry, 100));
      assert.ok(store.put('session', 'two', entry, 100));
      assert.ok(store.put('session', 'other', { ...entry, subject: 'bob' }, 100));
      assert.ok(store.renew('one', 110, 1000));
      assert.equal(store.get('session', 'one', 110).expires, 200);
      store.revokePrincipal('alice');
      assert.equal(store.renew('one', 111, 190), false);
      assert.equal(store.renew('two', 111, 190), false);
      assert.ok(store.renew('other', 111, 190));
      assert.equal(store.get('session', 'one', 200), undefined);
    } finally {
      db?.close();
    }
  });
test('encrypted refresh state single-consumption and logout tombstone prevent resurrection', () => {
  const db = makeDb(),
    key = randomBytes(32),
    a = sqliteBrowserState(db, key, 'scope'),
    b = sqliteBrowserState(db, key, 'scope');
  try {
    assert.ok(a.put('session', 'one', entry, 100));
    assert.ok(
      !JSON.stringify(db.prepare('SELECT * FROM console_browser_state').all()).includes(
        'refresh-private',
      ),
    );
    assert.equal(a.take('session', 'one', 101).refreshToken, 'refresh-private');
    assert.equal(b.take('session', 'one', 101), undefined);
    b.revokeSession('one', 102);
    assert.equal(a.put('session', 'one', { ...entry, token: 'next' }, 103), false);
    assert.equal(a.get('session', 'one', 104), undefined);
  } finally {
    db.close();
  }
});
test('nonce stored and consumed once', () => {
  const db = makeDb(),
    store = sqliteBrowserState(db, randomBytes(32), 'scope');
  try {
    const row = { state: 's', verifier: 'v', nonce: 'n'.repeat(43), expires: 200 };
    assert.ok(store.put('pending', 'login', row, 100));
    assert.deepEqual(store.take('pending', 'login', 110), row);
    assert.equal(store.take('pending', 'login', 110), undefined);
  } finally {
    db.close();
  }
});
test('refresh requires provider rotation and pinned logout endpoint', async () => {
  const pins = {
    issuer: 'https://id.example.invalid/realm',
    authorizationEndpoint: 'https://id.example.invalid/authorize',
    tokenEndpoint: 'https://id.example.invalid/token',
    jwksUri: 'https://id.example.invalid/jwks',
    clientId: 'console',
    redirectUri: 'http://127.0.0.1:4178/auth/callback',
    rotateRefreshTokens: true,
    endSessionEndpoint: 'https://id.example.invalid/logout',
  };
  const old = 'old'.repeat(12),
    next = 'new'.repeat(12);
  let rotated = next;
  const send = async (url, init) => {
    if (String(url).endsWith('/.well-known/openid-configuration'))
      return Response.json({
        issuer: pins.issuer,
        authorization_endpoint: pins.authorizationEndpoint,
        token_endpoint: pins.tokenEndpoint,
        jwks_uri: pins.jwksUri,
        id_token_signing_alg_values_supported: ['RS256'],
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      });
    assert.equal(String(url), pins.tokenEndpoint);
    assert.equal(init.body.get('grant_type'), 'refresh_token');
    assert.equal(init.body.get('refresh_token'), old);
    return Response.json({
      access_token: 'access'.repeat(6),
      token_type: 'bearer',
      expires_in: 300,
      refresh_token: rotated,
    });
  };
  const client = authorizationCodeClient(pins, send);
  assert.equal((await client.refresh(old)).refreshToken, next);
  rotated = old;
  await assert.rejects(client.refresh(old), /failed to rotate/);
  assert.equal(client.endSessionUrl(), pins.endSessionEndpoint + '?client_id=console');
  assert.throws(() =>
    authorizationCodeClient({ ...pins, endSessionEndpoint: 'https://evil.invalid/logout' }, send),
  );
  const attempt = client.begin(true);
  assert.equal(new URL(attempt.url).searchParams.get('nonce'), attempt.nonce);
  assert.equal(new URL(attempt.url).searchParams.get('max_age'), '0');
});
