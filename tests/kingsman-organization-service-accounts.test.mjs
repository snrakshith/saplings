import assert from 'node:assert/strict';
import { test } from 'vitest';
import { MemoryIdentityStore } from '../packages/sdk/src/kingsman/store.ts';
import {
  organizationServiceAccountOperation,
  verifyOrganizationServiceAccount,
} from '../packages/sdk/src/kingsman/organization-service-accounts.ts';

test('native organization account scope, rotation, expiry and host delegation', async () => {
  const store = new MemoryIdentityStore(),
    realm = 'platform',
    organizationId = 'org-a';
  await store.put(realm, 'organizations', { id: organizationId, archived: false });
  const client = { id: 'console', revision: 0, audience: 'console-browser' };
  const ceiling = { role: 'editor', projects: { a: ['staging'] } };
  let now = 1000;
  const call = (op) =>
    store.transaction(realm, (tx) =>
      organizationServiceAccountOperation({
        tx,
        realm,
        organizationId,
        actor: 'owner',
        client,
        allowedProjects: ['a'],
        op: { ...op, ceiling },
        now,
      }),
    );
  const verify = (token, options = { id: client.id, revision: 0, audiences: [client.audience] }) =>
    store.transaction(realm, (tx) =>
      verifyOrganizationServiceAccount(tx, realm, token, options, now),
    );
  const create = {
    action: 'service-account-create',
    name: 'Build',
    role: 'editor',
    projects: ['a'],
    environments: ['staging'],
    ttlHours: 1,
  };
  await assert.rejects(call({ ...create, role: 'operator' }), /exceeds/);
  await assert.rejects(call({ ...create, projects: ['b'] }), /exceeds/);
  await assert.rejects(call({ ...create, environments: ['production'] }), /exceeds/);
  const issued = await call(create);
  assert.ok(await verify(issued.token));
  assert.equal(
    await verify(issued.token, { id: 'foreign', revision: 0, audiences: [client.audience] }),
    undefined,
  );
  assert.equal(
    await verify(issued.token, { id: client.id, revision: 1, audiences: [client.audience] }),
    undefined,
  );
  assert.ok(!JSON.stringify(await call({ action: 'service-account-list' })).includes('digest'));
  assert.ok(
    !JSON.stringify(await store.list(realm, 'platform-service-accounts')).includes(issued.token),
  );
  const rotated = await call({
    action: 'service-account-rotate',
    accountId: issued.account.id,
    revision: 1,
  });
  assert.equal(rotated.account.expiresAt, issued.account.expiresAt);
  assert.equal(await verify(issued.token), undefined);
  assert.ok(await verify(rotated.token));
  await assert.rejects(
    call({ action: 'service-account-rotate', accountId: issued.account.id, revision: 1 }),
    /changed/,
  );
  await call({ action: 'service-account-revoke', accountId: issued.account.id, revision: 2 });
  assert.equal(await verify(rotated.token), undefined);
  const second = await call(create);
  now = second.account.expiresAt;
  assert.equal(await verify(second.token), undefined);
});

test('real Kingsman introspection feeds the Console native machine boundary and observes revocation', async () => {
  const { IdentityPlatform } = await import('../packages/sdk/src/kingsman/index.ts');
  const { enterpriseAuthenticator } =
    await import('../platforms/podium/src/server/middleware/enterprise-auth.ts');
  const { operatorMayAccess } =
    await import('../platforms/podium/src/server/middleware/operator-policy.ts');
  const store = new MemoryIdentityStore();
  const realm = 'platform',
    issuer = 'https://identity.example.invalid/realms/platform';
  const audience = 'console-browser',
    clientId = 'console-host',
    secret = 'fixture-host-secret';
  const config = {
    apiVersion: 'identity.sapling.dev/v1alpha1',
    kind: 'RealmConfig',
    metadata: { name: realm, environment: 'test' },
    spec: {
      frontend: { issuer },
      keys: {
        providers: [{ name: 'rsa', type: 'rsa-generated', algorithm: 'RS256', active: true }],
      },
      tokens: {
        defaultSignatureAlgorithm: 'RS256',
        accessToken: { ttl: '5m' },
        refreshToken: { ttl: '1h', rotate: true, reuseDetection: 'revoke-family' },
      },
      sessions: { sso: { idle: '30m', max: '1h' } },
      security: { passwordPolicy: { hashAlgorithm: 'argon2id', minLength: 10 } },
      organizations: { enabled: true },
      clients: [
        {
          clientId: audience,
          accessType: 'public',
          clientAudienceOnly: true,
          pkce: 'S256',
          grants: { authorizationCode: true },
          redirectUris: ['https://console.example.invalid/callback'],
        },
        {
          clientId,
          accessType: 'confidential',
          authenticator: 'client-secret',
          secret: 'host:console',
          introspectAccessFor: [audience],
          administerOrganizations: true,
        },
      ],
    },
  };
  const identity = new IdentityPlatform(config, { store, resolveSecret: async () => secret });
  await store.put(realm, 'organizations', {
    id: 'org',
    name: 'Org',
    ownerId: 'owner',
    members: { owner: 'org-owner' },
  });
  await store.put(realm, 'platform-project-bindings', {
    id: 'a',
    organizationId: 'org',
    active: true,
    revision: 1,
    environments: ['staging'],
  });
  const call = (op) =>
    store.transaction(realm, (tx) =>
      organizationServiceAccountOperation({
        tx,
        realm,
        organizationId: 'org',
        actor: 'owner',
        client: { id: clientId, revision: 0, audience },
        allowedProjects: ['a'],
        op: { ...op, ceiling: { role: 'viewer', projects: { a: ['staging'] } } },
        now: Date.now(),
      }),
    );
  const issued = await call({
    action: 'service-account-create',
    name: 'Build reader',
    role: 'viewer',
    projects: ['a'],
    environments: ['staging'],
    ttlHours: 1,
  });
  const authenticate = enterpriseAuthenticator(
    {
      endpoint: issuer + '/protocol/openid-connect/introspect',
      issuer,
      audience,
      clientId,
      clientSecret: secret,
      grants: [{ subject: 'owner', id: 'owner', role: 'viewer', projects: ['a'] }],
      platformOrganizations: [{ id: 'org', name: 'Org', projects: ['a'] }],
      platformOrganizationAdmin: true,
    },
    async (_url, init) =>
      Response.json(
        await identity.introspectToken({
          clientId,
          clientSecret: secret,
          token: init.body.get('token'),
        }),
      ),
  );
  const grant = await authenticate('Bearer ' + issued.token);
  assert.equal(grant.id, 'platform-machine:' + issued.account.id);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/staging/report'), true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/production/report'), false);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/b/scorecards/staging/report'), false);
  await call({ action: 'service-account-revoke', accountId: issued.account.id, revision: 1 });
  assert.equal(await authenticate('Bearer ' + issued.token), undefined);
});
