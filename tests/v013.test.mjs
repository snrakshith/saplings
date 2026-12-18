import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  generateKeyPairSync,
} from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import {
  Gateway,
  GatewayError,
  MemoryRateLimitStore,
  loadGatewayConfig,
  validateGatewayConfig,
} from '@saplings/sdk/harbor';
import {
  IdentityPlatform,
  IdentityError,
  MemoryIdentityStore,
  createIdentityHttpHandler,
  loadRealmConfig,
  validateRealmConfig,
} from '@saplings/sdk/kingsman';
import { createSapling } from '@saplings/sdk';
const gatewayFixture = JSON.parse(
  readFileSync('platforms/podium/templates/starter/examples/platform/GatewayConfig.json', 'utf8'),
);
const realmFixture = JSON.parse(
  readFileSync(
    'platforms/podium/templates/starter/examples/platform/RealmConfig-full.json',
    'utf8',
  ),
);
const gc = () => {
  const x = structuredClone(gatewayFixture);
  x.metadata.environment = 'test';
  return x;
};
const rc = () => {
  const x = structuredClone(realmFixture);
  x.metadata.environment = 'test';
  return x;
};
const actions = [];
const hasher = {
  algorithm: 'argon2id',
  hash: async (pass) => {
    const salt = randomBytes(16);
    return salt.toString('hex') + ':' + scryptSync(pass, salt, 32).toString('hex');
  },
  verify: async (encoded, pass) => {
    const [s, h] = encoded.split(':');
    return (
      !!h && timingSafeEqual(scryptSync(pass, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'))
    );
  },
};
const deps = () => ({
  passwordHasher: hasher,
  breachedPassword: async (p) => p === 'BreachedPassword123!',
  sendAction: async (a) => {
    actions.push(a);
  },
  resolveSecret: async (ref) => (ref.includes('students-svc-secret') ? 'test-client-secret' : ref),
});
const email = 'student@school.com',
  password = 'ExcellentPass2026!';
const register = async (identity) => {
  const user = await identity.registerUser({
    username: 'learner-01',
    email,
    password,
    attributes: { firstName: 'Student' },
  });
  const token = actions.at(-1).token;
  await identity.verifyEmail(token);
  return user;
};
const hostRequest = (port, path, host) =>
  new Promise((resolve, reject) => {
    const r = httpRequest(
      { hostname: '127.0.0.1', port, path, headers: { Host: host } },
      (response) => {
        let body = '';
        response.on('data', (c) => (body += c));
        response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(body) }));
      },
    );
    r.on('error', reject);
    r.end();
  });
const challenge = (verifier) => createHash('sha256').update(verifier).digest('base64url');

test('uploaded JSON configs validate as authored with all major sections retained', () => {
  assert.equal(validateGatewayConfig(gatewayFixture).spec.services.length, 2);
  const realm = validateRealmConfig(realmFixture);
  assert.equal(realm.spec.clients.length, 3);
  assert.equal(realm.spec.identityProviders.length, 2);
  assert.equal(realm.spec.groups.length, 2);
  assert.equal(realm.spec.userFederation.length, 1);
  assert.equal(realm.spec.events.listeners.length, 3);
  assert.equal(realm.spec.tokens.refreshToken.reuseDetection, 'revoke-family');
});
test('load original realm JSON, gateway JSON, and YAML only when the yaml dependency is installed', async () => {
  assert.equal(
    (
      await loadRealmConfig(
        'platforms/podium/templates/starter/examples/platform/RealmConfig-full.json',
      )
    ).metadata.name,
    'school-platform',
  );
  assert.equal(
    (
      await loadGatewayConfig(
        'platforms/podium/templates/starter/examples/platform/GatewayConfig.json',
      )
    ).metadata.name,
    'school-platform',
  );
  let installed = false;
  try {
    await import('yaml');
    installed = true;
  } catch {}
  if (installed)
    assert.equal(
      (
        await loadGatewayConfig(
          'platforms/podium/templates/starter/examples/platform/GatewayConfig.yaml',
        )
      ).spec.services[0].name,
      'orders',
    );
  else
    console.info(
      'YAML loader requires pnpm install: yaml package unavailable offline; source YAML retained.',
    );
});
test('malformed realm, public redirect/PKCE, and invalid upstream fail config validation', () => {
  let c = rc();
  c.spec.clients[0].redirectUris = ['https://evil.example/*'];
  assert.throws(() => validateRealmConfig(c), { code: 'INSECURE_CLIENT' });
  c = rc();
  c.spec.tokens.refreshToken.rotate = false;
  assert.throws(() => validateRealmConfig(c), { code: 'INSECURE_CONFIG' });
  c = gc();
  c.spec.services[0].upstream = 'nonexistent';
  assert.throws(() => validateGatewayConfig(c), { code: 'CONFIG_INVALID' });
});
test('production realm cannot use ephemeral signing keys or in-memory store', () => {
  assert.throws(() => new IdentityPlatform(realmFixture), { code: 'INSECURE_CONFIG' });
  assert.throws(
    () =>
      new IdentityPlatform(realmFixture, {
        store: new MemoryIdentityStore(),
        signingKey: generateKeyPairSync('rsa', { modulusLength: 2048 }),
      }),
    { code: 'INSECURE_CONFIG' },
  );
});
test('registration verifies email, enforces policy, rejects duplicate and reused action token', async () => {
  actions.length = 0;
  const identity = new IdentityPlatform(rc(), deps());
  await assert.rejects(identity.registerUser({ username: 'user', email, password: 'weak' }), {
    code: 'PASSWORD_POLICY',
  });
  await assert.rejects(
    identity.registerUser({ username: 'user', email, password: 'BreachedPassword123!' }),
    { code: 'PASSWORD_POLICY' },
  );
  const user = await register(identity);
  assert.equal(user.emailVerified, false);
  assert.ok(!('hash' in user));
  assert.equal(await identity.sessionUser('bad').catch((e) => e.code), 'SESSION_EXPIRED');
  assert.equal(actions.at(-1).type, 'VERIFY_EMAIL');
  await assert.rejects(identity.verifyEmail(actions.at(-1).token), { code: 'INVALID_TOKEN' });
  await assert.rejects(identity.registerUser({ username: 'other', email, password }), {
    code: 'ACCOUNT_EXISTS',
  });
  const login = await identity.authenticatePassword({ login: email, password });
  assert.equal(login.user.emailVerified, true);
});
test('session IDs are keyed, stable across replicas and revoked across shared stores', async () => {
  actions.length = 0;
  const store = new MemoryIdentityStore();
  const signingKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const identity = new IdentityPlatform(rc(), { ...deps(), store, signingKey });
  const replica = new IdentityPlatform(rc(), { ...deps(), store, signingKey });
  await register(identity);
  const login = await identity.authenticatePassword({ login: email, password });
  const { session } = await replica.sessionUser(login.sessionId);
  assert.match(session.id, /^v2-[a-f0-9]{16}-[a-f0-9]{64}$/);
  assert.notEqual(session.id, login.sessionId);
  const rotated = new IdentityPlatform(rc(), { ...deps(), store });
  await assert.rejects(rotated.sessionUser(login.sessionId), { code: 'SESSION_EXPIRED' });
  await replica.revokeSession(login.sessionId);
  await assert.rejects(identity.sessionUser(login.sessionId), { code: 'SESSION_EXPIRED' });
});

test('authorization code S256 one-time, RS256 JWKS, audience, refresh family replay and session revoke', async () => {
  actions.length = 0;
  const idp = new IdentityPlatform(rc(), deps());
  await register(idp);
  const { sessionId } = await idp.authenticatePassword({ login: email, password });
  const verifier = 'v'.repeat(55),
    args = {
      sessionId,
      clientId: 'school-web',
      redirectUri: 'https://app.school.com/callback',
      codeChallenge: challenge(verifier),
      state: 'long-random-state-123',
      scope: 'openid profile email',
    };
  await assert.rejects(idp.authorizeCode({ ...args, redirectUri: 'https://evil.com/callback' }), {
    code: 'INVALID_CLIENT',
  });
  const { code } = await idp.authorizeCode(args);
  await assert.rejects(
    idp.exchangeCode({
      clientId: 'school-web',
      code,
      redirectUri: args.redirectUri,
      codeVerifier: 'x'.repeat(55),
    }),
    { code: 'INVALID_GRANT' },
  );
  const tokens = await idp.exchangeCode({
    clientId: 'school-web',
    code,
    redirectUri: args.redirectUri,
    codeVerifier: verifier,
  });
  assert.ok(tokens.access_token && tokens.id_token && tokens.refresh_token);
  assert.equal(idp.jwks().keys[0].alg, 'RS256');
  const p = await idp.verifyAccessToken(tokens.access_token, { audiences: ['school-platform'] });
  assert.equal(p.tenantId, 'school-platform');
  assert.ok(p.roles.includes('student'));
  assert.ok(p.groups.includes('/students'));
  await assert.rejects(idp.verifyAccessToken(tokens.access_token, { audiences: ['wrong'] }), {
    code: 'INVALID_AUDIENCE',
  });
  await assert.rejects(
    idp.exchangeCode({
      clientId: 'school-web',
      code,
      redirectUri: args.redirectUri,
      codeVerifier: verifier,
    }),
    { code: 'INVALID_GRANT' },
  );
  const refreshed = await idp.refresh({
    clientId: 'school-web',
    refreshToken: tokens.refresh_token,
  });
  await assert.rejects(
    idp.refresh({ clientId: 'school-web', refreshToken: tokens.refresh_token }),
    { code: 'INVALID_GRANT' },
  );
  await assert.rejects(
    idp.refresh({ clientId: 'school-web', refreshToken: refreshed.refresh_token }),
    { code: 'INVALID_GRANT' },
  );
  await idp.revokeSession(sessionId);
  await assert.rejects(idp.verifyAccessToken(refreshed.access_token), { code: 'SESSION_EXPIRED' });
});
test('client credentials secret reference requires resolver and not wrong secret', async () => {
  const idp = new IdentityPlatform(rc(), deps());
  await assert.rejects(idp.clientCredentials({ clientId: 'students-svc', clientSecret: 'wrong' }), {
    code: 'INVALID_CLIENT',
  });
  const t = await idp.clientCredentials({
    clientId: 'students-svc',
    clientSecret: 'test-client-secret',
  });
  assert.equal(
    (await idp.verifyAccessToken(t.access_token, { audiences: ['school-platform'] })).sub,
    'service:students-svc',
  );
  await assert.rejects(idp.clientCredentials({ clientId: 'partner-erp', clientSecret: 'abc' }), {
    code: 'CLIENT_AUTH_UNSUPPORTED',
  });
});
test('concurrent one-time code redemption and login lockout are atomic', async () => {
  actions.length = 0;
  const idp = new IdentityPlatform(rc(), deps());
  await register(idp);
  const { sessionId } = await idp.authenticatePassword({ login: email, password });
  const verifier = 'b'.repeat(55),
    args = {
      sessionId,
      clientId: 'school-web',
      redirectUri: 'https://app.school.com/callback',
      codeChallenge: challenge(verifier),
      state: 'state-1234567890',
    };
  const { code } = await idp.authorizeCode(args);
  const out = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      idp.exchangeCode({
        clientId: 'school-web',
        code,
        redirectUri: args.redirectUri,
        codeVerifier: verifier,
      }),
    ),
  );
  assert.equal(out.filter((x) => x.status === 'fulfilled').length, 1);
  for (let i = 0; i < 5; i++)
    await assert.rejects(idp.authenticatePassword({ login: email, password: 'wrong' }), {
      code: 'INVALID_CREDENTIALS',
    });
  await assert.rejects(idp.authenticatePassword({ login: email, password }), {
    code: 'ACCOUNT_LOCKED',
  });
});
test('password reset revokes sessions and rejects password history reuse', async () => {
  actions.length = 0;
  const idp = new IdentityPlatform(rc(), deps());
  await register(idp);
  const s = await idp.authenticatePassword({ login: email, password });
  await idp.requestPasswordReset(email);
  const token = actions.at(-1).token;
  await assert.rejects(idp.resetPassword(token, password), { code: 'PASSWORD_HISTORY' });
  await idp.resetPassword(token, 'AnotherExcellentPass2027!');
  await assert.rejects(idp.sessionUser(s.sessionId), { code: 'SESSION_EXPIRED' });
  await assert.rejects(idp.resetPassword(token, 'YetAnotherPass2028!'), { code: 'INVALID_TOKEN' });
});
test('organization invitation is one-time and email-bound', async () => {
  actions.length = 0;
  const config = rc();
  config.spec.organizations.invitations.allowedEmailDomainsFromOrg = false;
  const idp = new IdentityPlatform(config, deps());
  await register(idp);
  const owner = await idp.authenticatePassword({ login: email, password });
  const o = await idp.createOrganization(owner.sessionId, 'School Org');
  const inviteeEmail = 'invitee@school.com';
  await idp.registerUser({ username: 'invitee-01', email: inviteeEmail, password });
  await idp.verifyEmail(actions.at(-1).token);
  const invitee = await idp.authenticatePassword({ login: inviteeEmail, password });
  const selfInvite = await idp.inviteOrganization(owner.sessionId, o.id, email);
  await assert.rejects(idp.acceptInvitation(owner.sessionId, selfInvite.token), {
    code: 'INVALID_INVITE',
  });
  const invite = await idp.inviteOrganization(owner.sessionId, o.id, inviteeEmail);
  await assert.rejects(idp.acceptInvitation(owner.sessionId, invite.token), {
    code: 'INVALID_INVITE',
  });
  const result = await idp.acceptInvitation(invitee.sessionId, invite.token);
  assert.equal(result.organizationId, o.id);
  await assert.rejects(idp.acceptInvitation(invitee.sessionId, invite.token), {
    code: 'INVALID_INVITE',
  });
});
test('gateway enforces trusted JWT, ACL, response masking, and no forged principal header', async () => {
  actions.length = 0;
  const idp = new IdentityPlatform(rc(), deps());
  await register(idp);
  const login = await idp.authenticatePassword({ login: email, password });
  const verifier = 'p'.repeat(55),
    cfg = {
      sessionId: login.sessionId,
      clientId: 'school-web',
      redirectUri: 'https://app.school.com/callback',
      codeChallenge: challenge(verifier),
      state: 'secured-state',
      scope: 'openid roles',
    };
  const code = (await idp.authorizeCode(cfg)).code,
    tokens = await idp.exchangeCode({
      clientId: 'school-web',
      code,
      redirectUri: cfg.redirectUri,
      codeVerifier: verifier,
    });
  const up = [];
  const g = new Gateway(gc(), {
    rateLimit: new MemoryRateLimitStore(),
    threatIp: async () => false,
    verifyJwt: async (t, p) => {
      assert.equal(p.realmRef, idp.realm);
      return idp.verifyAccessToken(t, { audiences: p.audiences });
    },
    fetch: async (url, opts) => {
      up.push({ url: String(url), headers: Object.fromEntries(opts.headers.entries()) });
      return Response.json({
        name: 'A',
        ssn: 'hidden',
        internalNotes: 'secret',
        phone: '+12345678',
      });
    },
  });
  const port = await g.listen();
  try {
    const h = {
      host: 'api.school.com',
      authorization: 'Bearer ' + tokens.access_token,
      'x-sapling-principal': 'forged',
    };
    const url = `http://127.0.0.1:${port}/api/v1/students/100`;
    let r = await fetch(url, { headers: h });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { name: 'A', phone: '[REDACTED]' });
    assert.equal(
      up[0].headers['x-sapling-principal'],
      (await idp.verifyAccessToken(tokens.access_token)).sub,
    );
    r = await fetch(url, { headers: { host: 'api.school.com' } });
    assert.equal(r.status, 401);
    r = await fetch(url, { headers: { ...h, authorization: 'Bearer garbage' } });
    assert.equal(r.status, 401); // identity verifier failures map to 401 without leaking internals
  } finally {
    await g.close();
  }
});
test('gateway rejects bad routes, unsupported global threatfeed adapter and production volatile rate store', async () => {
  const cfg = gc();
  assert.throws(() => new Gateway(gatewayFixture), { code: 'CONFIG_INVALID' });
  const g = new Gateway(cfg, {
    rateLimit: new MemoryRateLimitStore(),
    fetch: async () => new Response('ok'),
  });
  const port = await g.listen();
  try {
    const r = await hostRequest(port, '/health/live', 'auth.school.com');
    assert.equal(r.status, 503);
    assert.equal(r.body.error, 'FEED_UNAVAILABLE');
    const none = await fetch(`http://127.0.0.1:${port}/no-such-route`);
    assert.equal(none.status, 404);
  } finally {
    await g.close();
  }
});
const hasYaml = await import('yaml').then(
  () => true,
  () => false,
);
test.skipIf(!hasYaml)(
  'gateway YAML representative schema can be loaded after dependency install',
  async () => {
    const config = await loadGatewayConfig(
      'platforms/podium/templates/starter/examples/platform/GatewayConfig.yaml',
    );
    const g = new Gateway(config, {
      verifyJwt: async () => ({ sub: 'x', roles: ['orders-reader'] }),
      resolveSecret: async () => 'test-key',
      fetch: async () => Response.json({ ok: true }),
    });
    const port = await g.listen();
    try {
      const r = await fetch(`http://127.0.0.1:${port}/orders/42`, {
        headers: { authorization: 'Bearer test' },
      });
      assert.equal(r.status, 200);
    } finally {
      await g.close();
    }
  },
);
test('SDK surfaces both optional platforms and wires realm JWT verifier', () => {
  const idp = rc(),
    gw = gc();
  const sdk = createSapling({
    app: { id: 'platform', environment: 'test' },
    platforms: {
      identity: { config: idp, dependencies: deps() },
      gateway: {
        config: gw,
        dependencies: { rateLimit: new MemoryRateLimitStore(), threatIp: async () => false },
      },
    },
  });
  assert.equal(sdk.identityPlatform.realm, 'school-platform');
  assert.ok(sdk.gateway instanceof Gateway);
  assert.equal(sdk.gateway.config.spec.services.length, 2);
});
test('OIDC HTTP discovery, JWKS, authorization endpoint and token endpoint', async () => {
  actions.length = 0;
  const idp = new IdentityPlatform(rc(), deps());
  await register(idp);
  const login = await idp.authenticatePassword({ login: email, password });
  const handler = createIdentityHttpHandler(idp, {
    authenticateBrowser: async () => login.sessionId,
  });
  const srv = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port,
    base = `http://127.0.0.1:${port}`,
    root = '/realms/school-platform',
    verifier = 'f'.repeat(55);
  try {
    let r = await fetch(base + root + '/.well-known/openid-configuration');
    assert.equal((await r.json()).issuer, idp.issuer);
    r = await fetch(base + root + '/protocol/openid-connect/certs');
    assert.equal((await r.json()).keys.length, 1);
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: 'school-web',
      redirect_uri: 'https://app.school.com/callback',
      code_challenge: challenge(verifier),
      code_challenge_method: 'S256',
      state: 'long-client-state',
      scope: 'openid profile',
    });
    r = await fetch(base + root + '/protocol/openid-connect/auth?' + query.toString(), {
      redirect: 'manual',
    });
    assert.equal(r.status, 302);
    const code = new URL(r.headers.get('location')).searchParams.get('code');
    r = await fetch(base + root + '/protocol/openid-connect/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: 'school-web',
        code,
        code_verifier: verifier,
        redirect_uri: 'https://app.school.com/callback',
      }),
    });
    assert.equal(r.status, 200);
    const token = (await r.json()).access_token;
    r = await fetch(base + root + '/protocol/openid-connect/userinfo', {
      headers: { authorization: 'Bearer ' + token },
    });
    assert.equal((await r.json()).email, email);
    r = await fetch(base + root + '/protocol/openid-connect/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'password' }),
    });
    assert.equal(r.status, 400);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('production gateway rejects plaintext listener and requires vetted ingress rate store', async () => {
  assert.throws(() => new Gateway(gatewayFixture), { code: 'CONFIG_INVALID' });
  const c = structuredClone(gatewayFixture);
  c.spec.plugins = c.spec.plugins.filter(
    (p) => !['bot-detection', 'ddos-protection'].includes(p.name),
  );
  const g = new Gateway(c, {
    rateLimit: {
      check: async () => ({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
    },
    threatIp: async () => false,
  });
  assert.throws(
    () =>
      new Gateway(gatewayFixture, {
        rateLimit: {
          check: async () => ({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
        },
        threatIp: async () => false,
      }),
    { code: 'UNSUPPORTED_SECURITY_PLUGIN' },
  );
  await assert.rejects(g.listen(), { code: 'TLS_REQUIRED' });
  await assert.rejects(g.listenTls(), { code: 'TLS_REQUIRED' });
});
test('gateway handles authorized CORS preflight without requiring Bearer token', async () => {
  const c = gc(),
    g = new Gateway(c, {
      rateLimit: new MemoryRateLimitStore(),
      threatIp: async () => false,
      fetch: async () => Response.json({ ok: true }),
    });
  const port = await g.listen();
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/v1/students`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://app.school.com',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'Authorization',
      },
    });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), 'https://app.school.com');
    const blocked = await fetch(`http://127.0.0.1:${port}/api/v1/students`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' },
    });
    assert.equal(blocked.status, 403);
  } finally {
    await g.close();
  }
});
test('gateway validates write schema, denies student ACL, and never retries POST', async () => {
  const c = gc(),
    events = [];
  let count = 0;
  const g = new Gateway(c, {
    rateLimit: new MemoryRateLimitStore(),
    threatIp: async () => false,
    verifyJwt: async (token) => ({
      sub: token,
      roles: token === 'student' ? ['student'] : ['teacher'],
    }),
    validateBody: async (_schema, body) => body?.name === 'valid',
    fetch: async () => {
      count++;
      return new Response('upstream error', { status: 503 });
    },
    onEvent: (e) => events.push(e),
  });
  const port = await g.listen();
  try {
    const url = `http://127.0.0.1:${port}/api/v1/students`;
    const headers = { authorization: 'Bearer student', 'Content-Type': 'application/json' };
    let r = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ name: 'valid' }) });
    assert.equal(r.status, 403);
    r = await fetch(url, {
      method: 'POST',
      headers: { ...headers, authorization: 'Bearer teacher' },
      body: JSON.stringify({ name: 'invalid' }),
    });
    assert.equal(r.status, 422);
    r = await fetch(url, {
      method: 'POST',
      headers: { ...headers, authorization: 'Bearer teacher' },
      body: JSON.stringify({ name: 'valid' }),
    });
    assert.equal(r.status, 503);
    assert.equal(count, 1);
    assert.ok(events.some((x) => x.type === 'gateway.request'));
  } finally {
    await g.close();
  }
});
test('configured conditional admin TOTP cannot be bypassed by password-only login', async () => {
  actions.length = 0;
  const idp = new IdentityPlatform(rc(), deps());
  const user = await register(idp);
  const row = await idp.store.get(idp.realm, 'users', user.id);
  await idp.store.put(idp.realm, 'users', { ...row, roles: ['admin'] });
  await assert.rejects(idp.authenticatePassword({ login: email, password }), {
    code: 'MFA_REQUIRED',
  });
  const secret = randomBytes(20).toString('base64url');
  await idp.configureTotp(user.id, secret);
  const otp = idp.totp(secret, Date.now());
  const s = await idp.authenticatePassword({ login: email, password, otp });
  assert.equal(s.user.id, user.id);
});
test('gateway active healthchecks exclude failed upstream targets; no global retry of unsafe operations', async () => {
  const c = gc();
  c.spec.plugins = [];
  c.spec.upstreams[0].healthchecks.active.unhealthy.failures = 1;
  const g = new Gateway(c, {
    rateLimit: new MemoryRateLimitStore(),
    fetch: async (url) => {
      if (String(url).includes('identity-svc-a')) return new Response('failure', { status: 503 });
      return Response.json({ ok: true });
    },
  });
  await g.probe(c.spec.upstreams[0]);
  assert.equal(g.health.get('identity-upstream:identity-svc-a:4000').healthy, false);
  const port = await g.listen();
  try {
    const r = await hostRequest(port, '/health/live', 'auth.school.com');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true });
  } finally {
    await g.close();
  }
});

test('production TOTP requires encrypted storage and verifies sealed secrets', async () => {
  const cipher = {
    encrypt: async (userId, secret) => Buffer.from(`${userId}:${secret}`).toString('base64url'),
    decrypt: async (userId, sealed) => {
      const decoded = Buffer.from(sealed, 'base64url').toString();
      assert.ok(decoded.startsWith(`${userId}:`));
      return decoded.slice(userId.length + 1);
    },
  };
  const idp = new IdentityPlatform(rc(), { ...deps(), totpCipher: cipher });
  const user = await register(idp);
  const row = await idp.store.get(idp.realm, 'users', user.id);
  await idp.store.put(idp.realm, 'users', { ...row, roles: ['admin'] });
  idp.config.metadata.environment = 'production';
  const secret = randomBytes(20).toString('base64url');
  await idp.configureTotp(user.id, secret);
  const stored = await idp.store.get(idp.realm, 'mfa-totp', user.id);
  assert.equal(stored.secret, undefined);
  assert.ok(stored.sealed);
  const session = await idp.authenticatePassword({
    login: email,
    password,
    otp: idp.totp(secret, Date.now()),
  });
  assert.equal(session.user.id, user.id);
});

test('parallel password guesses reserve bounded slots atomically', async () => {
  const config = rc();
  config.spec.security.bruteForce.failureFactor = 5;
  const identity = new IdentityPlatform(config, deps());
  await register(identity);
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () =>
      identity.authenticatePassword({ login: email, password: 'wrong' }),
    ),
  );
  assert.equal(
    results.filter((r) => r.status === 'rejected' && r.reason.code === 'INVALID_CREDENTIALS')
      .length,
    5,
  );
  assert.equal(
    results.filter((r) => r.status === 'rejected' && r.reason.code === 'ACCOUNT_LOCKED').length,
    15,
  );
});

test('wrong OTP guesses are limited but an MFA prompt is not counted', async () => {
  const config = rc();
  config.spec.security.bruteForce.failureFactor = 3;
  const identity = new IdentityPlatform(config, deps());
  const user = await register(identity);
  const row = await identity.store.get(identity.realm, 'users', user.id);
  await identity.store.put(identity.realm, 'users', { ...row, roles: ['admin'] });
  await identity.configureTotp(user.id, randomBytes(20).toString('base64url'));
  for (let i = 0; i < 4; i++)
    await assert.rejects(identity.authenticatePassword({ login: email, password }), {
      code: 'MFA_REQUIRED',
    });
  for (let i = 0; i < 3; i++)
    await assert.rejects(
      identity.authenticatePassword({ login: email, password, otp: 'not-a-valid-code' }),
      { code: 'MFA_REQUIRED' },
    );
  await assert.rejects(identity.authenticatePassword({ login: email, password }), {
    code: 'ACCOUNT_LOCKED',
  });
});

test('domain-restricted organizations without approved domains reject invitations', async () => {
  actions.length = 0;
  const config = rc();
  config.spec.organizations.invitations.allowedEmailDomainsFromOrg = true;
  const idp = new IdentityPlatform(config, deps());
  await register(idp);
  const owner = await idp.authenticatePassword({ login: email, password });
  const org = await idp.createOrganization(owner.sessionId, 'Restricted organization');
  await assert.rejects(idp.inviteOrganization(owner.sessionId, org.id, 'invitee@school.com'), {
    code: 'FORBIDDEN',
  });
});
