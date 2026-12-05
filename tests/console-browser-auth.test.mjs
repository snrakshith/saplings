import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../console/src/server/app.ts';
import { ConsoleStore } from '../console/src/server/store.ts';
import { browserAuthentication } from '../console/src/server/browser-auth.ts';
import { authorizationCodeClient } from '../packages/kingsman/src/authorization-code-client.ts';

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
  const verify = async (header) =>
    active && header === 'Bearer ' + bearer
      ? { id: 'sso:operator', role: 'viewer', projects: ['portal'] }
      : undefined;
  // Allocate the ephemeral port before configuring the exact callback.
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => handler(req, res));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = browserAuthentication(
    { ...settings, redirectUri: origin + '/auth/callback' },
    verify,
    async () => Response.json({ access_token: bearer, token_type: 'Bearer', expires_in: 300 }),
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
    assert.equal((await request('/auth/logout', { method: 'POST', headers: { ...headers, 'x-saplings-csrf': 'x'.repeat(43) } })).status, 403);
    assert.equal((await request('/auth/logout', { method: 'POST', headers: { ...headers, 'x-saplings-csrf': csrfToken } })).status, 200);
    assert.equal((await request('/api/session', { headers })).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
