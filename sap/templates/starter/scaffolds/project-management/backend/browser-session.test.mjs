import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createSapling, defineSaplingConfig, InMemoryStore } from '@saplings/sdk';
import { createBrowserSession } from './browser-session.mjs';
import { createProjectApi } from './project-api.mjs';

test('browser PKCE state is single use and logout removes shared session', async (t) => {
  const origin = 'https://project.example.test';
  const store = new InMemoryStore();
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'projects', environment: 'development' },
      providers: { store },
    }),
  );
  const actor = { tenantId: 'tenant', actorId: 'user', permissions: ['projects:read'] };
  let exchanges = 0;
  let challenge;
  let revoked = false;
  const identity = {
    issuer: 'https://identity.example.test/realms/project',
    discovery() {
      return { authorization_endpoint: this.issuer + '/protocol/openid-connect/auth' };
    },
    async exchangeCode(input) {
      exchanges++;
      assert.equal(input.redirectUri, origin + '/api/auth/callback');
      assert.equal(createHash('sha256').update(input.codeVerifier).digest('base64url'), challenge);
      assert.equal(input.code, 'authorization-code');
      return { access_token: 'test-access-token', expires_in: 300 };
    },
    async revokeToken(input) {
      assert.equal(input.token, 'test-access-token');
      revoked = true;
    },
  };
  const authenticate = async (token) =>
    token === 'test-access-token' && !revoked ? actor : undefined;
  const browserSession = createBrowserSession({
    store,
    authorization: { identity, tenantId: 'tenant', clientId: 'project', requiredScope: 'project' },
    authenticate,
    origin,
    encryptionKey: randomBytes(32),
    clientSecret: randomBytes(32).toString('hex'),
  });
  const server = createProjectApi({ sdk, authenticate, browserSession });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await sdk.lifecycle.close();
  });
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  const request = (path, options = {}) =>
    fetch(endpoint + path, { redirect: 'manual', ...options });
  const login = await request('/api/auth/login');
  assert.equal(login.status, 303);
  const target = new URL(login.headers.get('location'));
  challenge = target.searchParams.get('code_challenge');
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
  const flow = login.headers.getSetCookie()[0];
  assert.match(flow, /Secure; HttpOnly; SameSite=Lax/);
  const callback =
    '/api/auth/callback?' +
    new URLSearchParams({
      state: target.searchParams.get('state'),
      code: 'authorization-code',
    });
  const complete = await request(callback, { headers: { cookie: flow.split(';')[0] } });
  assert.equal(complete.status, 303);
  const session = complete.headers
    .getSetCookie()
    .find((value) => value.startsWith('__Host-project-session='));
  assert.ok(session);
  assert.ok(!session.includes('test-access-token'));
  const cookie = session.split(';')[0];
  const stored = await store.list('tenant', 'project-browser-sessions');
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0].token, 'test-access-token');
  assert.equal((await request(callback, { headers: { cookie: flow.split(';')[0] } })).status, 401);
  assert.equal(exchanges, 1);
  assert.equal((await request('/api/session', { headers: { cookie } })).status, 200);
  assert.equal(
    (
      await request('/api/projects', {
        method: 'POST',
        headers: { cookie, origin: 'https://other.test' },
      })
    ).status,
    403,
  );
  assert.equal(
    (await request('/api/auth/logout', { method: 'POST', headers: { cookie } })).status,
    403,
  );
  assert.equal(
    (await request('/api/auth/logout', { method: 'POST', headers: { cookie, origin } })).status,
    200,
  );
  assert.equal(revoked, true);
  assert.equal((await request('/api/session', { headers: { cookie } })).status, 401);
});

test('two replicas never reuse a rotating refresh token', async () => {
  const store = new InMemoryStore();
  const origin = 'https://project.example.test';
  let exchanges = 0;
  let release;
  let entered;
  const gate = new Promise((resolve) => (release = resolve));
  const started = new Promise((resolve) => (entered = resolve));
  const identity = {
    issuer: 'https://identity.example.test',
    discovery: () => ({ authorization_endpoint: 'https://identity.example.test/auth' }),
    exchangeCode: async () => ({
      access_token: 'first-access',
      refresh_token: 'first-refresh',
      expires_in: 1,
    }),
    async refresh(input) {
      exchanges++;
      assert.equal(input.refreshToken, 'first-refresh');
      entered();
      await gate;
      return { access_token: 'next-access', refresh_token: 'next-refresh', expires_in: 300 };
    },
    revokeToken: async () => undefined,
  };
  const options = {
    store,
    authorization: { identity, tenantId: 'tenant', clientId: 'project', requiredScope: 'project' },
    authenticate: async () => ({ tenantId: 'tenant', actorId: 'owner' }),
    origin,
    encryptionKey: randomBytes(32),
    clientSecret: randomBytes(32).toString('hex'),
    refreshSessionSeconds: 3600,
  };
  const first = createBrowserSession(options);
  const second = createBrowserSession(options);
  const headers = new Map();
  const res = {
    getHeader: (name) => headers.get(name),
    setHeader: (name, value) => headers.set(name, value),
    writeHead: (_status, values) => headers.set('location', values.location),
    end() {},
  };
  const unexpected = () => assert.fail('Unexpected auth error');
  await first.handle({ method: 'GET', url: '/api/auth/login', headers: {} }, res, unexpected);
  const flow = headers.get('Set-Cookie')[0].split(';')[0];
  const state = new URL(headers.get('location')).searchParams.get('state');
  await first.handle(
    {
      method: 'GET',
      url: '/api/auth/callback?state=' + state + '&code=test',
      headers: { cookie: flow },
    },
    res,
    unexpected,
  );
  const session = headers
    .get('Set-Cookie')
    .find((value) => value.startsWith('__Host-project-session='))
    .split(';')[0];
  const [row] = await store.list('tenant', 'project-browser-sessions');
  assert.notEqual(row.refresh, 'first-refresh');
  await store.put('tenant', 'project-browser-sessions', { ...row, accessExpiresAt: 1 });
  const req = { headers: { cookie: session } };
  const rotation = first.accessToken(req);
  await started;
  await assert.rejects(second.accessToken(req), /refresh in progress/);
  release();
  assert.equal(await rotation, 'next-access');
  assert.equal(await second.accessToken(req), 'next-access');
  assert.equal(exchanges, 1);
});
