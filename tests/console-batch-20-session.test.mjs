import assert from 'node:assert/strict';
import { randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'vitest';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { browserAuthentication } from '../platforms/podium/src/server/browser-auth.ts';
import { asyncBrowserState } from '../platforms/podium/src/server/persistence/postgres/postgres-repository.ts';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';

test('two Console instances share one-time login and deny revoked cookies across both instances', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'console-two-'));
  const path = join(dir, 'console.sqlite');
  const a = new ConsoleStore(path);
  const b = new ConsoleStore(path);
  let first;
  let second;
  let replica = 0;
  const edge = createServer((req, res) => (replica === 0 ? first : second)(req, res));
  edge.listen(0, '127.0.0.1');
  await once(edge, 'listening');
  const origin = 'http://127.0.0.1:' + edge.address().port;
  const key = randomBytes(32);
  const bearer = 'provider-fixture-access-token-123456';
  const verify = async (header) =>
    header === 'Bearer ' + bearer
      ? { id: 'sso:operator', role: 'viewer', projects: ['portal'] }
      : undefined;
  const issuer = 'https://identity.example/realms/console',
    jwksUri = 'https://identity.example/jwks';
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let nonce;
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const settings = {
    issuer,
    jwksUri,
    authorizationEndpoint: 'https://identity.example/authorize',
    tokenEndpoint: 'https://identity.example/token',
    clientId: 'console',
    redirectUri: origin + '/auth/callback',
  };
  const send = async (url) => {
    if (String(url) === issuer + '/.well-known/openid-configuration')
      return Response.json({
        issuer,
        authorization_endpoint: settings.authorizationEndpoint,
        token_endpoint: settings.tokenEndpoint,
        jwks_uri: jwksUri,
        id_token_signing_alg_values_supported: ['RS256'],
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
      });
    if (String(url) === jwksUri)
      return Response.json({
        keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256' }],
      });
    assert.equal(String(url), settings.tokenEndpoint);
    const now = Math.floor(Date.now() / 1000),
      msg =
        b64({ alg: 'RS256', kid: 'fixture' }) +
        '.' +
        b64({
          iss: issuer,
          aud: 'console',
          sub: 'fixture-operator',
          nonce,
          iat: now,
          exp: now + 300,
        });
    return Response.json({
      access_token: bearer,
      token_type: 'Bearer',
      expires_in: 300,
      id_token:
        msg + '.' + sign('RSA-SHA256', Buffer.from(msg), keys.privateKey).toString('base64url'),
    });
  };
  const build = (store) =>
    createConsoleApp({
      store,
      token: 'browser-test-local-admin-token-123456789',
      enterprise: verify,
      browser: browserAuthentication(
        settings,
        verify,
        send,
        Date.now,
        asyncBrowserState(store.browserState(key, origin)),
        undefined,
        undefined,
        store.rateLimit('console-auth'),
      ),
    });
  first = build(a);
  second = build(b);
  const request = (path, options = {}) => fetch(origin + path, { redirect: 'manual', ...options });
  try {
    const login = await request('/auth/login');
    assert.equal(login.status, 303);
    const pending = login.headers.getSetCookie()[0].split(';')[0];
    const state = new URL(login.headers.get('location')).searchParams.get('state');
    nonce = new URL(login.headers.get('location')).searchParams.get('nonce');
    replica = 1;
    const callback = await request('/auth/callback?code=fixture&state=' + state, {
      headers: { cookie: pending },
    });
    assert.equal(callback.status, 303);
    const session = callback.headers
      .getSetCookie()
      .find((item) => item.startsWith('saplings-console-session='))
      .split(';')[0];
    const headers = { cookie: session, 'x-saplings-console-session': '1' };
    replica = 0;
    assert.equal((await request('/api/session', { headers })).status, 200);
    replica = 1;
    assert.equal((await request('/api/session', { headers })).status, 200);
    const csrf = await (await request('/auth/csrf', { headers })).json();
    assert.equal((await request('/auth/logout', { method: 'POST', headers })).status, 403);
    assert.equal(
      (
        await request('/auth/logout', {
          method: 'POST',
          headers: { ...headers, 'x-saplings-csrf': csrf.token },
        })
      ).status,
      200,
    );
    assert.equal((await request('/api/session', { headers })).status, 401);
    replica = 0;
    assert.equal((await request('/api/session', { headers })).status, 401);
  } finally {
    await new Promise((resolve) => edge.close(resolve));
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
