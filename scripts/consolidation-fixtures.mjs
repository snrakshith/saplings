/** Tests common to direct Node smoke and Vitest. Node smoke is NOT a substitute for Vitest coverage. */
import assert from 'node:assert/strict';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  AccessService,
  IdentityService,
  Accounts,
  ImpersonationService,
  GatewayHttpPolicies,
  createSapling,
  resolveSaplingConfig,
  SaplingError,
} from '@saplings/sdk';
import {
  AccessService as OwnedAccess,
  IdentityService as OwnedKeys,
  Accounts as OwnedAccounts,
  ImpersonationService as OwnedImpersonation,
  KingsmanMembership,
} from '@saplings/sdk/kingsman';
import { Gateway, GatewayHttpPolicies as OwnedHttp, GatewayTlsPolicy } from '@saplings/sdk/harbor';
import { createProjectAuthorizer } from '../platforms/podium/templates/starter/scaffolds/project-management/backend/authorization.mjs';
import { createBrowserSession } from '../platforms/podium/templates/starter/scaffolds/project-management/backend/browser-session.mjs';
const ctx = { tenantId: 'school-a', actorId: 'owner', permissions: ['*'] },
  other = { ...ctx, tenantId: 'school-b' };
const app = { id: 'consolidation-test', environment: 'test' };
const config = (plugins) => ({
  apiVersion: 'gateway.sapling.dev/v1alpha1',
  kind: 'GatewayConfig',
  metadata: { name: 'harbor-test', environment: 'test' },
  spec: {
    upstreams: [{ name: 'service', targets: [{ target: 'upstream.internal:8080' }] }],
    services: [
      {
        name: 'backend',
        upstream: 'service',
        routes: [{ name: 'api', paths: ['/api'], methods: ['GET'] }],
      },
    ],
    plugins,
  },
});
export const cases = [
  {
    name: 'SDK IAM classes and SDK legacy imports resolve to the same Kingsman authority',
    run: async () => {
      assert.equal(AccessService, OwnedAccess);
      assert.equal(IdentityService, OwnedKeys);
      assert.equal(Accounts, OwnedAccounts);
      assert.equal(ImpersonationService, OwnedImpersonation);
      assert.equal(GatewayHttpPolicies, OwnedHttp);
      const s = createSapling({ app });
      assert.equal(s.access.constructor, OwnedAccess);
      assert.equal(s.accounts.constructor, OwnedAccounts);
      assert.equal(s.identity.constructor, OwnedKeys);
    },
  },
  {
    name: 'old data shape and legacy roles survive migration to Kingsman',
    run: async () => {
      const s = createSapling({ app });
      await s.access.setRole(ctx, 'teacher', ['students:read']);
      assert.equal(
        await s.access.has(
          { tenantId: ctx.tenantId, actorId: 'teacher1', roles: ['teacher'] },
          'students:read',
        ),
        true,
      );
      assert.equal(
        await s.access.has(
          { ...other, actorId: 'teacher1', roles: ['teacher'], permissions: [] },
          'students:read',
        ),
        false,
      );
      await assert.rejects(
        s.access.setRole(
          { tenantId: ctx.tenantId, actorId: 'restricted', permissions: ['roles:write'] },
          'root',
          ['*'],
        ),
        { code: 'FORBIDDEN' },
      );
    },
  },
  {
    name: 'API keys remain hashed, tenant-local, and revocable in Kingsman',
    run: async () => {
      const s = createSapling({ app });
      const key = await s.identity.createApiKey(ctx, { name: 'client', scopes: ['student:read'] });
      assert.equal((await s.identity.verifyApiKey(ctx.tenantId, key.secret)).id, key.id);
      assert.equal(await s.identity.verifyApiKey(other.tenantId, key.secret), undefined);
      const row = await s.store.get(ctx.tenantId, 'apikeys', key.id);
      assert.equal(typeof row.digest, 'string');
      assert.equal(row.secret, undefined);
      await s.identity.revokeApiKey(ctx, key.id);
      assert.equal(await s.identity.verifyApiKey(ctx.tenantId, key.secret), undefined);
    },
  },
  {
    name: 'Kingsman accounts preserve registration/verification/login and verified context',
    run: async () => {
      const s = createSapling({ app });
      const email = 'Teacher@School.com';
      const created = await s.accounts.register(ctx.tenantId, {
        email,
        password: 'ComplexPassword2026!',
      });
      assert.equal(created.email, 'teacher@school.com');
      const ch = await s.accounts.challenge(ctx.tenantId, email, 'verify');
      assert.equal((await s.accounts.consume(ctx.tenantId, ch.secret, 'verify')).ok, true);
      const login = await s.accounts.login(ctx.tenantId, {
        email,
        password: 'ComplexPassword2026!',
      });
      assert.equal((await s.accounts.verify(ctx.tenantId, login.token)).actorId, created.id);
      assert.equal(await s.accounts.verify(other.tenantId, login.token), undefined);
    },
  },
  {
    name: 'Kingsman org membership is actor and tenant scoped',
    run: async () => {
      const s = createSapling({ app });
      await s.store.put(ctx.tenantId, 'memberships', {
        id: 'm1',
        userId: ctx.actorId,
        organizationId: 'org-a',
        status: 'active',
      });
      const memberships = new KingsmanMembership(s.store);
      assert.deepEqual(await memberships.switchOrganization(ctx, 'm1'), {
        organizationId: 'org-a',
        tenantId: ctx.tenantId,
      });
      assert.deepEqual(
        await s.invokeCapability(ctx, 'SAAS-031', 'switch', { membershipId: 'm1' }),
        { organizationId: 'org-a', tenantId: ctx.tenantId },
      );
      await assert.rejects(
        s.invokeCapability(
          { ...ctx, actorId: 'intruder', permissions: ['*'] },
          'SAAS-031',
          'switch',
          { membershipId: 'm1' },
        ),
        { code: 'FORBIDDEN' },
      );
      await assert.rejects(memberships.switchOrganization(other, 'm1'), { code: 'FORBIDDEN' });
    },
  },
  {
    name: 'Harbor-owned HTTP helpers are called by original SDK feature action IDs',
    run: async () => {
      const s = createSapling({ app });
      const env = await s.invokeCapability(
        { ...ctx, correlationId: 'safe-ID' },
        'SAAS-124',
        'envelope',
        { data: { hello: true } },
      );
      assert.deepEqual(env, { data: { hello: true }, meta: { correlationId: 'safe-ID' } });
      assert.deepEqual(
        await s.invokeCapability(ctx, 'SAAS-128', 'resolve', {
          version: 'v1',
          supported: ['v1', 'v2'],
        }),
        { version: 'v1' },
      );
      await assert.rejects(
        s.invokeCapability(ctx, 'SAAS-128', 'resolve', { version: 'v0', supported: ['v1'] }),
        { code: 'VERSION_UNSUPPORTED' },
      );
      assert.deepEqual(
        await s.invokeCapability(ctx, 'SAAS-131', 'headers', {
          limit: 10,
          remaining: 9,
          resetSeconds: 30,
        }),
        { 'ratelimit-limit': '10', 'ratelimit-remaining': '9', 'ratelimit-reset': '30' },
      );
      await assert.rejects(
        s.invokeCapability(ctx, 'SAAS-131', 'headers', {
          limit: 10,
          remaining: 11,
          resetSeconds: 30,
        }),
        { code: 'INVALID_INPUT' },
      );
      assert.equal(
        (await s.invokeCapability(ctx, 'SAAS-137', 'get', {})).correlationId.length > 0,
        true,
      );
      assert.equal(
        (
          await s.invokeCapability(ctx, 'SAAS-138', 'envelope', {
            code: 'DENIED',
            message: 'Denied',
          })
        ).error.code,
        'DENIED',
      );
    },
  },
  {
    name: 'SAAS-133 uses IAM effective permissions and is tenant safe',
    run: async () => {
      const s = createSapling({ app });
      await s.access.setRole(ctx, 'reader', ['projects:read']);
      const c = {
        tenantId: ctx.tenantId,
        actorId: 'member',
        roles: ['reader'],
        permissions: ['capabilities:SAAS-133:check'],
      };
      assert.deepEqual(
        await s.invokeCapability(c, 'SAAS-133', 'check', { scope: 'projects:read' }),
        { allowed: true },
      );
      assert.deepEqual(
        await s.invokeCapability(c, 'SAAS-133', 'check', { scope: 'projects:write' }),
        { allowed: false },
      );
    },
  },
  {
    name: 'Kingsman realm config uses new property and SDK legacy getter views same realm',
    run: async () => {
      const realm = JSON.parse(
        readFileSync(
          'platforms/podium/templates/starter/examples/platform/RealmConfig-full.json',
          'utf8',
        ),
      );
      realm.metadata.environment = 'test';
      const s = createSapling({ app, platforms: { kingsman: { config: realm } } });
      assert.equal(s.kingsman.realm, 'school-platform');
      assert.equal(s.identityPlatform, s.kingsman);
      assert.throws(
        () =>
          resolveSaplingConfig({
            app,
            platforms: { kingsman: { config: realm }, identity: { config: realm } },
          }),
        { code: 'CONFIG_INVALID' },
      );
    },
  },
  {
    name: 'SAAS-007 verifies a real Kingsman-issued authorization-code JWT and tenant binding',
    run: async () => {
      const realm = JSON.parse(
        readFileSync(
          'platforms/podium/templates/starter/examples/platform/RealmConfig-full.json',
          'utf8',
        ),
      );
      realm.metadata.environment = 'test';
      const origin = 'https://projects.school.com';
      const clientSecret = randomBytes(32).toString('hex');
      realm.spec.clients.push({
        ...realm.spec.clients[0],
        clientId: 'project-web',
        accessType: 'confidential',
        authenticator: 'client-secret',
        secret: realm.spec.clients[1].secret,
        redirectUris: [origin + '/api/auth/callback'],
        webOrigins: [origin],
        postLogoutRedirectUris: [origin + '/'],
      });
      const actions = [];
      // Test-only KDF fixture. Production Kingsman requires a genuine Argon2id implementation.
      const passwordHasher = {
        algorithm: 'argon2id',
        hash: async (p) => {
          const salt = randomBytes(16);
          return salt.toString('hex') + ':' + scryptSync(p, salt, 32).toString('hex');
        },
        verify: async (stored, p) => {
          const [salt, digest] = stored.split(':');
          return (
            !!digest &&
            timingSafeEqual(scryptSync(p, Buffer.from(salt, 'hex'), 32), Buffer.from(digest, 'hex'))
          );
        },
      };
      const s = createSapling({
        app,
        platforms: {
          kingsman: {
            config: realm,
            dependencies: {
              passwordHasher,
              resolveSecret: async () => clientSecret,
              breachedPassword: async () => false,
              sendAction: async (event) => {
                actions.push(event);
              },
            },
          },
        },
      });
      await s.kingsman.registerUser({
        username: 'learner',
        email: 'learner@school.com',
        password: 'LongComplexPass2026!',
      });
      const confirmation = actions.find((x) => x.type === 'VERIFY_EMAIL');
      assert.ok(confirmation);
      await s.kingsman.verifyEmail(confirmation.token);
      const signedIn = await s.kingsman.authenticatePassword({
        login: 'learner@school.com',
        password: 'LongComplexPass2026!',
      });
      const verifier = 'a'.repeat(55),
        codeChallenge = createHash('sha256').update(verifier).digest('base64url');
      const issued = await s.kingsman.authorizeCode({
        sessionId: signedIn.sessionId,
        clientId: 'school-web',
        redirectUri: 'https://app.school.com/callback',
        codeChallenge,
        state: 'verified',
        scope: 'openid roles',
      });
      const tokens = await s.kingsman.exchangeCode({
        clientId: 'school-web',
        code: issued.code,
        redirectUri: 'https://app.school.com/callback',
        codeVerifier: verifier,
      });
      const valid = await s.invokeCapability(
        { ...ctx, tenantId: 'school-platform' },
        'SAAS-007',
        'verify',
        { token: tokens.access_token, audience: 'school-platform' },
      );
      assert.equal(valid.tenantId, 'school-platform');
      let permissions = ['projects:read'];
      const authorize = createProjectAuthorizer({
        identity: s.kingsman,
        tenantId: 'school-platform',
        audience: 'school-platform',
        clientId: 'school-web',
        requiredScope: 'openid',
        resolvePermissions: async () => permissions,
      });
      const actor = await authorize(tokens.access_token);
      assert.equal(actor.tenantId, 'school-platform');
      assert.deepEqual(actor.permissions, ['projects:read']);
      permissions = [];
      assert.equal(await authorize(tokens.access_token), undefined);
      permissions = ['*'];
      assert.equal(await authorize(tokens.access_token), undefined);
      permissions = ['projects:read'];
      assert.equal(await authorize(tokens.access_token + 'invalid'), undefined);
      await assert.rejects(
        s.invokeCapability(ctx, 'SAAS-007', 'verify', {
          token: tokens.access_token,
          audience: 'school-platform',
        }),
        { code: 'UNAUTHENTICATED' },
      );
      const authorization = {
        identity: s.kingsman,
        tenantId: 'school-platform',
        audience: 'project-web',
        clientId: 'project-web',
        requiredScope: 'openid',
        resolvePermissions: async () => ['projects:read'],
      };
      const browser = createBrowserSession({
        store: s.store,
        authorization,
        authenticate: createProjectAuthorizer(authorization),
        origin,
        encryptionKey: randomBytes(32),
        clientSecret,
        refreshSessionSeconds: 3600,
        issuerSessionLogout: true,
      });
      const headers = new Map();
      const res = {
        getHeader: (name) => headers.get(name),
        setHeader: (name, value) => headers.set(name, value),
        writeHead: (_status, values) => headers.set('location', values.location),
        end() {},
      };
      const unexpected = () => assert.fail('Unexpected browser authentication error');
      await browser.handle({ method: 'GET', url: '/api/auth/login', headers: {} }, res, unexpected);
      const flow = headers.get('Set-Cookie')[0].split(';')[0];
      const target = new URL(headers.get('location'));
      const browserCode = await s.kingsman.authorizeCode({
        sessionId: signedIn.sessionId,
        clientId: target.searchParams.get('client_id'),
        redirectUri: target.searchParams.get('redirect_uri'),
        codeChallenge: target.searchParams.get('code_challenge'),
        state: target.searchParams.get('state'),
        scope: target.searchParams.get('scope'),
      });
      await browser.handle(
        {
          method: 'GET',
          url: '/api/auth/callback?' + new URLSearchParams(browserCode),
          headers: { cookie: flow },
        },
        res,
        unexpected,
      );
      const session = headers
        .get('Set-Cookie')
        .find((value) => value.startsWith('__Host-project-session='))
        .split(';')[0];
      const request = { headers: { cookie: session } };
      const initial = await browser.accessToken(request);
      assert.ok(await createProjectAuthorizer(authorization)(initial));
      const [stored] = await s.store.list('school-platform', 'project-browser-sessions');
      await s.store.put('school-platform', 'project-browser-sessions', {
        ...stored,
        accessExpiresAt: 1,
      });
      const rotated = await browser.accessToken(request);
      assert.notEqual(rotated, initial);
      assert.ok(await createProjectAuthorizer(authorization)(rotated));
      await browser.handle(
        {
          method: 'POST',
          url: '/api/auth/logout',
          headers: { cookie: session, origin },
        },
        res,
        (status) => assert.equal(status, 200),
      );
      assert.equal(await browser.accessToken(request), undefined);
      assert.equal(await createProjectAuthorizer(authorization)(rotated), undefined);
      // Issuer-session logout also invalidates a token issued to another client of that SSO session.
      assert.equal(await authorize(tokens.access_token), undefined);
      await s.kingsman.revokeSession(signedIn.sessionId);
    },
  },
  {
    name: 'Renamed instance accessors and deprecated config/getter aliases point to same instance',
    run: async () => {
      const minimal = config([]);
      const s = createSapling({ app, platforms: { harbor: { config: minimal } } });
      assert.ok(s.harbor instanceof Gateway);
      assert.equal(s.harbor, s.gateway);
      assert.equal(s.identityPlatform, s.kingsman);
      assert.throws(
        () =>
          resolveSaplingConfig({
            app,
            platforms: { harbor: { config: minimal }, gateway: { config: minimal } },
          }),
        { code: 'CONFIG_INVALID' },
      );
    },
  },
  {
    name: 'Gateway rejects untrusted API keys; Kingsman verifier requires trusted mapping',
    run: async () => {
      const sdk = createSapling({ app });
      const key = await sdk.identity.createApiKey(ctx, {
        name: 'test-api-key',
        scopes: ['students:read'],
      });
      let seen = [];
      const gatewayConfig = config([{ name: 'key-auth' }]);
      const s = createSapling({
        app,
        providers: { store: sdk.store },
        platforms: {
          harbor: {
            config: gatewayConfig,
            dependencies: {
              keyTenantForRequest: async () => ctx.tenantId,
              fetch: async (_url, opts) => {
                seen.push(opts.headers.get('x-sapling-tenant'));
                return new Response('ok');
              },
            },
          },
        },
      });
      const p = await s.harbor.listen();
      try {
        const base = `http://127.0.0.1:${p}/api`;
        assert.equal((await fetch(base)).status, 401);
        assert.equal((await fetch(base, { headers: { 'x-api-key': 'not-a-key' } })).status, 401);
        assert.equal(
          (await fetch(base, { headers: { 'x-api-key': key.secret, 'x-sapling-tenant': 'evil' } }))
            .status,
          200,
        );
        assert.deepEqual(seen, [ctx.tenantId]);
        await sdk.identity.revokeApiKey(ctx, key.id);
        assert.equal((await fetch(base, { headers: { 'x-api-key': key.secret } })).status, 401);
      } finally {
        await s.harbor.close();
      }
    },
  },
  {
    name: 'Harbor validates Kingsman API-key scope for configured route',
    run: async () => {
      const owner = createSapling({ app });
      const key = await owner.identity.createApiKey(ctx, {
        name: 'limited',
        scopes: ['students:read'],
      });
      let forwarded = 0;
      const gw = createSapling({
        app,
        providers: { store: owner.store },
        platforms: {
          harbor: {
            config: config([{ name: 'key-auth', config: { requiredScopes: ['students:write'] } }]),
            dependencies: {
              keyTenantForRequest: async () => ctx.tenantId,
              fetch: async () => {
                forwarded++;
                return new Response('ok');
              },
            },
          },
        },
      });
      const port = await gw.harbor.listen();
      try {
        assert.equal(
          (await fetch(`http://127.0.0.1:${port}/api`, { headers: { 'x-api-key': key.secret } }))
            .status,
          403,
        );
        assert.equal(forwarded, 0);
      } finally {
        await gw.harbor.close();
      }
    },
  },
  {
    name: 'Missing trusted Harbor API-key tenant resolver fails closed',
    run: async () => {
      const s = createSapling({
        app,
        platforms: {
          harbor: {
            config: config([{ name: 'key-auth' }]),
            dependencies: {
              keyTenantForRequest: async () => undefined,
              fetch: async () => new Response('should not happen'),
            },
          },
        },
      });
      const port = await s.harbor.listen();
      try {
        assert.equal(
          (await fetch(`http://127.0.0.1:${port}/api`, { headers: { 'x-api-key': 'secret' } }))
            .status,
          401,
        );
      } finally {
        await s.harbor.close();
      }
    },
  },
  {
    name: 'Harbor TLS verification only probes fixed HTTPS target; certificate changes require explicit approval',
    run: async () => {
      let calls = 0;
      const policy = new GatewayTlsPolicy(
        { targets: { auth: 'https://auth.example.com/' } },
        async (url, opts) => {
          calls++;
          assert.equal(opts.method, 'HEAD');
          assert.equal(new URL(url).hostname, 'auth.example.com');
          return new Response('', {
            status: 200,
            headers: { 'strict-transport-security': 'max-age=10000' },
          });
        },
      );
      await assert.rejects(policy.execute('verify', { target: 'unknown' }), { code: 'FORBIDDEN' });
      assert.deepEqual(await policy.execute('verify', { target: 'auth' }), {
        tlsVerified: true,
        status: 200,
        hsts: true,
      });
      await assert.rejects(policy.execute('configure', { target: 'auth', confirm: true }), {
        code: 'PROVIDER_REQUIRED',
      });
      assert.equal(calls, 1);
    },
  },
  {
    name: 'all 182 catalog IDs and legacy operations are preserved',
    run: async () => {
      const s = createSapling({ app });
      const inventory = JSON.parse(
        readFileSync('docs/architecture/FEATURE_OWNERSHIP_V017.json', 'utf8'),
      );
      assert.equal(inventory.features.length, 182);
      const all = s.featureManifest();
      assert.equal(all.length, 182);
      for (const f of all) {
        const entry = inventory.features.find((x) => x.id === f.featureId);
        assert.ok(entry, f.featureId);
        assert.deepEqual(entry.actions, f.actions);
      }
      assert.deepEqual(inventory.counts, {
        '@saplings/sdk/kingsman': 23,
        '@saplings/sdk': 146,
        '@saplings/sdk/harbor': 13,
      });
    },
  },
  {
    name: 'types and runtime expose canonical SDK error shape after Kingsman relocation',
    run: async () => {
      const s = createSapling({ app });
      await assert.rejects(
        s.access.require({ tenantId: ctx.tenantId, actorId: 'none' }, 'projects:write'),
        (error) =>
          error instanceof SaplingError && error.code === 'FORBIDDEN' && error.statusCode === 403,
      );
    },
  },
];
