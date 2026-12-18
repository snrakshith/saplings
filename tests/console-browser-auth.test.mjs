import assert from 'node:assert/strict';
import { once } from 'node:events';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
import { browserAuthentication } from '../platforms/podium/src/server/browser-auth.ts';
import { authorizationCodeClient } from '../packages/sdk/src/kingsman/authorization-code-client.ts';

const settings = {
  authorizationEndpoint: 'https://identity.example/authorize',
  tokenEndpoint: 'https://identity.example/token',
  clientId: 'console',
  redirectUri: 'http://127.0.0.1:4178/auth/callback',
};

test('reusable PKCE client uses S256 and fixed token endpoint without exposing verifier', async () => {
  let received;
  const client = authorizationCodeClient(settings, async (url, init) => {
    received = { url: String(url), body: init.body };
    return Response.json({ access_token: 'x'.repeat(32), token_type: 'Bearer', expires_in: 300 });
  });
  const attempt = client.begin();
  const url = new URL(attempt.url);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('state'), attempt.state);
  assert.ok(!attempt.url.includes(attempt.verifier));
  assert.equal((await client.exchange('code', attempt.verifier)).expiresIn, 300);
  assert.equal(received.url, settings.tokenEndpoint);
  assert.equal(received.body.get('code_verifier'), attempt.verifier);
  assert.throws(() =>
    authorizationCodeClient({ ...settings, tokenEndpoint: 'http://example.com' }),
  );
});

test('browser session is state-bound, replay-resistant, revocable and requires same-origin headers', async () => {
  const store = new ConsoleStore(':memory:');
  let browser;
  const bearer = 'provider-fixture-access-token-123456';
  let active = true;
  let nonce;
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const issuer = 'https://identity.example/realms/console',
    jwksUri = 'https://identity.example/jwks';
  const fixtureMetadata = {
    issuer,
    authorization_endpoint: settings.authorizationEndpoint,
    token_endpoint: settings.tokenEndpoint,
    jwks_uri: jwksUri,
    id_token_signing_alg_values_supported: ['RS256'],
    response_types_supported: ['code'],
    code_challenge_methods_supported: ['S256'],
  };
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signed = () => {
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
    return msg + '.' + sign('RSA-SHA256', Buffer.from(msg), keys.privateKey).toString('base64url');
  };
  const verify = async (header, expectedSubject) =>
    active &&
    header === 'Bearer ' + bearer &&
    (expectedSubject === undefined || expectedSubject === 'fixture-operator')
      ? { id: 'sso:operator', role: 'viewer', projects: ['portal'] }
      : undefined;
  // Allocate the ephemeral port before configuring the exact callback.
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => handler(req, res));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = browserAuthentication(
    { ...settings, issuer, jwksUri, redirectUri: origin + '/auth/callback' },
    verify,
    async (url) => {
      if (String(url) === issuer + '/.well-known/openid-configuration')
        return Response.json(fixtureMetadata);
      if (String(url) === jwksUri)
        return Response.json({
          keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256' }],
        });
      assert.equal(String(url), settings.tokenEndpoint);
      return Response.json({
        access_token: bearer,
        token_type: 'Bearer',
        expires_in: 300,
        id_token: signed(),
      });
    },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    store.personalSettings,
  );
  const handler = createConsoleApp({
    store,
    token: 'browser-test-local-admin-token-123456789',
    enterprise: verify,
    browser,
  });
  const request = (path, options = {}) => fetch(origin + path, { redirect: 'manual', ...options });
  const cookie = (response) =>
    response.headers
      .getSetCookie()
      .find((item) => item.includes('session='))
      ?.split(';')[0];
  try {
    const login = await request('/auth/login');
    assert.equal(login.status, 303);
    const state = new URL(login.headers.get('location')).searchParams.get('state');
    nonce = new URL(login.headers.get('location')).searchParams.get('nonce');
    assert.match(nonce, /^[A-Za-z0-9_-]{43}$/);
    const pending = login.headers.getSetCookie()[0].split(';')[0];
    const callback = '/auth/callback?code=fixture&state=' + state;
    assert.equal((await request(callback)).status, 403);
    const accepted = await request(callback, { headers: { cookie: pending } });
    assert.equal(accepted.status, 303);
    const session = cookie(accepted);
    assert.ok(session);
    assert.ok(!session.includes(bearer));
    assert.equal((await request(callback, { headers: { cookie: pending } })).status, 403);
    assert.equal((await request('/api/session', { headers: { cookie: session } })).status, 401);
    const headers = { cookie: session, 'x-saplings-console-session': '1' };
    const identity = await request('/api/session', { headers });
    assert.equal(identity.status, 200);
    assert.equal((await identity.json()).id, 'sso:operator');
    const organizations = await request('/api/platform-organizations', { headers });
    assert.equal(organizations.status, 200);
    assert.deepEqual(await organizations.json(), {
      available: false,
      administrationEnabled: false,
      organizations: [],
    });
    assert.equal(
      (
        await request('/api/platform-organizations', {
          headers: { authorization: 'Bearer ' + bearer },
        })
      ).status,
      403,
    );
    active = false;
    assert.equal((await request('/api/session', { headers })).status, 401);
    active = true;
    assert.equal(
      (
        await request('/auth/logout', {
          method: 'POST',
          headers: { ...headers, origin: 'https://other.example' },
        })
      ).status,
      403,
    );
    assert.equal((await request('/auth/logout', { method: 'POST', headers })).status, 403);
    const csrf = await request('/auth/csrf', { headers });
    assert.equal(csrf.status, 200);
    const { token: csrfToken } = await csrf.json();
    const inventoryResponse = await request('/auth/my-sessions', { headers });
    assert.equal(inventoryResponse.status, 200);
    const inventory = await inventoryResponse.json();
    assert.equal(inventory.currentTracked, true);
    assert.equal(inventory.items.length, 1);
    assert.equal(inventory.items[0].current, true);
    assert.ok(!JSON.stringify(inventory).includes(bearer));
    assert.ok(!JSON.stringify(inventory).includes(session.split('=')[1]));
    assert.equal((await request('/auth/my-sessions')).status, 403);
    assert.equal(
      (
        await request('/auth/my-sessions/revoke', {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json', 'x-saplings-csrf': csrfToken },
          body: JSON.stringify({ handle: inventory.items[0].handle }),
        })
      ).status,
      400,
    );
    const path = '/auth/my-settings';
    const first = await request(path, { headers });
    assert.equal(first.status, 200);
    const initial = await first.json();
    assert.equal(initial.settings.revision, 0);
    assert.ok(!JSON.stringify(initial).includes(bearer));
    assert.equal((await request(path)).status, 403);
    const edit = { ...initial.settings, displayName: 'Engineer', locale: 'en-IN' };
    const save = (value, extra = {}) =>
      request(path, {
        method: 'PUT',
        headers: {
          ...headers,
          'content-type': 'application/json',
          'x-saplings-csrf': csrfToken,
          ...extra,
        },
        body: JSON.stringify(value),
      });
    assert.equal((await save(edit, { 'x-saplings-csrf': 'x'.repeat(43) })).status, 403);
    assert.equal((await save({ ...edit, role: 'admin' })).status, 400);
    const saved = await save(edit);
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).settings.revision, 1);
    assert.equal((await save(edit)).status, 409);
    assert.equal(
      (await (await request(path, { headers })).json()).settings.displayName,
      'Engineer',
    );
    active = false;
    assert.equal((await request(path, { headers })).status, 401);
    active = true;
    assert.equal(
      (
        await request('/auth/logout', {
          method: 'POST',
          headers: { ...headers, 'x-saplings-csrf': 'x'.repeat(43) },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request('/auth/logout', {
          method: 'POST',
          headers: { ...headers, 'x-saplings-csrf': csrfToken },
        })
      ).status,
      200,
    );
    assert.equal((await request('/api/session', { headers })).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
