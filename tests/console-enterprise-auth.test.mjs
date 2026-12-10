import assert from 'node:assert/strict';
import { test } from 'vitest';
import { enterpriseAuthenticator } from '../platforms/podium/src/server/middleware/enterprise-auth.ts';
import { operatorMayAccess } from '../platforms/podium/src/server/middleware/operator-policy.ts';

test('enterprise introspection checks active issuer audience expiry and explicit subject grants', async () => {
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'saplings-console',
    clientId: 'console',
    clientSecret: 'fixture-client-credential',
    grants: [
      {
        subject: 'user-123',
        id: 'reviewer',
        role: 'viewer',
        projects: ['portal'],
        environments: ['staging'],
      },
    ],
  };
  const valid = {
    active: true,
    iss: settings.issuer,
    aud: [settings.audience],
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: 'user-123',
  };
  let claims = valid;
  let calls = 0;
  const authenticate = enterpriseAuthenticator(settings, async (url, options) => {
    calls++;
    assert.equal(url.href, settings.endpoint);
    assert.equal(options.redirect, 'error');
    return Response.json(claims);
  });
  const bearer = 'Bearer fixture-access-token';
  const grant = await authenticate(bearer);
  assert.equal(grant.id, 'sso:reviewer');
  assert.equal(
    operatorMayAccess(grant, 'GET', '/projects/portal/tenants/north/environments/staging/setup'),
    true,
  );
  assert.equal(
    operatorMayAccess(grant, 'GET', '/projects/portal/tenants/north/environments/production/setup'),
    false,
  );
  assert.equal(
    operatorMayAccess(grant, 'PUT', '/projects/portal/tenants/north/environments/staging/platform'),
    false,
  );
  for (const bad of [
    { active: false },
    { aud: 'other' },
    { aud: [settings.audience, 42] },
    { aud: [settings.audience, ''] },
    { aud: { value: settings.audience } },
    { iss: 'other' },
    { sub: 'other' },
    { exp: 0 },
  ]) {
    claims = { ...valid, ...bad };
    assert.equal(await authenticate(bearer), undefined);
  }
  assert.equal(calls, 9);
  assert.throws(() =>
    enterpriseAuthenticator({ ...settings, endpoint: 'http://identity.example.test' }),
  );
  assert.throws(() =>
    enterpriseAuthenticator({ ...settings, grants: [{ ...settings.grants[0], role: 'admin' }] }),
  );
});

test('explicit organization bindings intersect verified memberships and existing project grants', async () => {
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'saplings-console',
    clientId: 'console',
    clientSecret: 'fixture-client-credential',
    grants: [{ subject: 'user', id: 'user', role: 'editor', projects: ['portal'] }],
    platformOrganizations: [
      { id: 'org-a', name: 'Engineering', projects: ['portal', 'ungranted'] },
      { id: 'org-b', name: 'Other', projects: ['other'] },
    ],
  };
  const valid = {
    active: true,
    iss: settings.issuer,
    aud: [settings.audience],
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: 'user',
    organization_memberships: [
      { id: 'org-a', role: 'org-owner' },
      { id: 'unmapped', role: 'org-owner' },
    ],
  };
  let claims = valid;
  const authenticate = enterpriseAuthenticator(settings, async () => Response.json(claims));
  const bearer = 'Bearer fixture-access-token';
  const result = await authenticate(bearer, 'user');
  assert.deepEqual(result.platformOrganizations, [
    { id: 'org-a', name: 'Engineering', role: 'org-owner', projects: ['portal'] },
  ]);
  assert.deepEqual(result.projects, ['portal']);
  assert.equal(result.role, 'editor');
  assert.equal(operatorMayAccess(result, 'GET', '/projects/ungranted/developer-teams'), false);
  assert.equal(operatorMayAccess(result, 'POST', '/platform-organizations'), false);
  assert.equal(await authenticate(bearer), undefined);
  assert.equal(await authenticate(bearer, 'wrong'), undefined);
  claims = { ...valid, organization_memberships: [] };
  assert.deepEqual((await authenticate(bearer, 'user')).platformOrganizations, []);
  assert.deepEqual((await authenticate(bearer, 'user')).projects, []);
  claims = { ...valid, organization_memberships: [{ id: 'org-a', role: 42 }] };
  assert.equal(await authenticate(bearer, 'user'), undefined);
  assert.throws(
    () =>
      enterpriseAuthenticator({
        ...settings,
        platformOrganizations: [
          ...settings.platformOrganizations,
          { id: 'dup', name: 'Duplicate', projects: ['portal'] },
        ],
      }),
    /overlapping/,
  );
});

test('organization mapping mandates membership enforcement and fails closed', async () => {
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'console',
    clientId: 'console-introspection',
    clientSecret: 'fixture-client-secret',
    grants: [{ subject: 'user', id: 'user', role: 'editor', projects: ['a', 'b'] }],
    platformOrganizations: [
      { id: 'org-a', name: 'A', projects: ['a'] },
      { id: 'org-b', name: 'B', projects: ['b'] },
    ],
  };
  const valid = {
    active: true,
    iss: settings.issuer,
    aud: [settings.audience],
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: 'user',
    organization_memberships: [{ id: 'org-a', role: 'org-member' }],
  };
  let claims = valid;
  const authenticate = enterpriseAuthenticator(settings, async () => Response.json(claims));
  const bearer = 'Bearer fixture-access-token';
  const grant = await authenticate(bearer, 'user');
  assert.equal(grant.organizationEnforced, true);
  assert.deepEqual(grant.projects, ['a']);
  assert.equal(grant.role, 'editor');
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/developer-teams'), true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/b/developer-teams'), false);
  assert.equal(operatorMayAccess(grant, 'POST', '/emergency-access'), false);
  assert.equal(await authenticate(bearer), undefined);
  claims = { ...valid, organization_memberships: [] };
  assert.deepEqual((await authenticate(bearer, 'user')).projects, []);
  claims = { ...valid, organization_memberships: undefined };
  assert.equal(await authenticate(bearer, 'user'), undefined);
  claims = { ...valid, organization_memberships: [{ id: 'org-a', role: null }] };
  assert.equal(await authenticate(bearer, 'user'), undefined);
  assert.throws(
    () => enterpriseAuthenticator({ ...settings, platformOrganizations: [] }),
    /explicit organization/,
  );
  assert.throws(
    () =>
      enterpriseAuthenticator({
        ...settings,
        platformOrganizations: settings.platformOrganizations.slice(0, 1),
      }),
    /Every enforced enterprise project/,
  );
});

test('mapped subjects can be provisioned without project grants and cannot bypass membership', async () => {
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'console',
    clientId: 'console-introspection',
    clientSecret: 'fixture-client-secret',
    grants: [{ subject: 'owner', id: 'owner', role: 'viewer', projects: [] }],
    platformOrganizations: [{ id: 'org-a', name: 'A', projects: [], provisionerSubject: 'owner' }],
    platformOrganizationAdmin: true,
  };
  const authenticate = enterpriseAuthenticator(settings, async () =>
    Response.json({
      active: true,
      iss: settings.issuer,
      aud: [settings.audience],
      exp: Math.floor(Date.now() / 1000) + 60,
      sub: 'owner',
      organization_memberships: [],
      platform_project_bindings: [],
    }),
  );
  const grant = await authenticate('Bearer fixture-access-token', 'owner');
  assert.deepEqual(grant.projects, []);
  assert.equal(grant.organizationEnforced, true);
  assert.deepEqual(authenticate.organizationCreationSlots('owner'), [{ id: 'org-a', name: 'A' }]);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/foreign/developer-teams'), false);
  assert.equal(await authenticate('Bearer fixture-access-token'), undefined);
});

test('project environment ceilings intersect subject grants and never widen another project', async () => {
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'console',
    clientId: 'console-introspection',
    clientSecret: 'fixture-client-secret',
    grants: [
      {
        subject: 'user',
        id: 'user',
        role: 'operator',
        projects: ['a', 'b', 'c'],
        environments: ['shared', 'staging', 'production'],
      },
    ],
    platformOrganizations: [
      {
        id: 'org-a',
        name: 'A',
        projects: ['a', 'b', 'c'],
        projectEnvironments: { a: ['shared', 'staging'], b: ['production'], c: ['development'] },
      },
    ],
  };
  const authenticate = enterpriseAuthenticator(settings, async () =>
    Response.json({
      active: true,
      iss: settings.issuer,
      aud: [settings.audience],
      exp: Math.floor(Date.now() / 1000) + 60,
      sub: 'user',
      organization_memberships: [{ id: 'org-a', role: 'org-owner' }],
    }),
  );
  const grant = await authenticate('Bearer fixture-access-token', 'user');
  assert.deepEqual(grant.projects, ['a', 'b']);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/staging/report'), true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/production/report'), false);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/b/scorecards/production/report'), true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/b/catalog-components'), false);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/c/scorecards/development/report'), false);
  assert.throws(
    () =>
      enterpriseAuthenticator({
        ...settings,
        platformOrganizations: [
          {
            ...settings.platformOrganizations[0],
            projectEnvironments: { foreign: ['production'] },
          },
        ],
      }),
    /environment scope/,
  );
});

test('mapped machine credentials require explicit organization authority and intersect every ceiling', () => {
  const machineId = 'managed:11111111-1111-4111-8111-111111111111';
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'console',
    clientId: 'console',
    clientSecret: 'fixture-secret',
    grants: [{ subject: 'owner', id: 'owner', role: 'viewer', projects: [] }],
    platformOrganizations: [
      {
        id: 'org-a',
        name: 'A',
        projects: ['a', 'b'],
        projectEnvironments: { a: ['staging'], b: ['production'] },
      },
    ],
    platformMachines: [
      {
        id: machineId,
        organizationId: 'org-a',
        role: 'operator',
        projects: ['a', 'b'],
        environments: ['staging'],
      },
    ],
  };
  const auth = enterpriseAuthenticator(settings);
  const raw = {
    id: machineId,
    role: 'operator',
    projects: ['a', 'b', 'foreign'],
    environments: ['staging', 'production'],
  };
  const grant = auth.scopeMachineGrant(raw);
  assert.deepEqual(grant.projects, ['a']);
  assert.equal(grant.machinePrincipal, true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/staging/report'), true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/production/report'), false);
  assert.equal(operatorMayAccess(grant, 'POST', '/developer-tools'), false);
  assert.equal(auth.scopeMachineGrant({ ...raw, id: 'unbound' }), undefined);
  assert.equal(auth.scopeMachineGrant({ ...raw, role: 'editor' }), undefined);
  assert.equal(auth.scopeMachineGrant({ ...raw, environments: ['production'] }), undefined);
  assert.throws(
    () =>
      enterpriseAuthenticator({
        ...settings,
        platformMachines: [{ ...settings.platformMachines[0], projects: ['foreign'] }],
      }),
    /machine binding/,
  );
});

test('native platform machine claims are narrowed by current host bindings', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'console-browser',
    clientId: 'console',
    clientSecret: 'fixture-secret',
    grants: [{ subject: 'owner', id: 'owner', role: 'editor', projects: ['a'] }],
    platformOrganizations: [
      { id: 'org-a', name: 'A', projects: ['a'], projectEnvironments: { a: ['staging'] } },
    ],
    platformOrganizationAdmin: true,
  };
  let claims = {
    active: true,
    iss: settings.issuer,
    aud: [settings.audience],
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: 'platform-machine:' + id,
    client_id: settings.clientId,
    token_type: 'Bearer',
    platform_project_bindings: [
      {
        id: 'a',
        organizationId: 'org-a',
        active: true,
        revision: 1,
        environments: ['staging', 'production'],
      },
    ],
    platform_service_account: {
      id,
      organizationId: 'org-a',
      role: 'editor',
      projects: ['a', 'foreign'],
      environments: ['staging', 'production'],
    },
  };
  const auth = enterpriseAuthenticator(settings, async () => Response.json(claims));
  const token = 'Bearer sop_' + id + '.' + 'a'.repeat(43);
  const grant = await auth(token);
  assert.deepEqual(grant.projects, ['a']);
  assert.equal(grant.machinePrincipal, true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/staging/report'), true);
  assert.equal(operatorMayAccess(grant, 'GET', '/projects/a/scorecards/production/report'), false);
  assert.equal(await auth(token, 'owner'), undefined);
  claims = { ...claims, client_id: 'other' };
  assert.equal(await auth(token), undefined);
  assert.equal(
    auth.scopeMachineGrant({
      id: 'managed:' + id,
      role: 'editor',
      projects: ['a'],
      environments: ['staging'],
    }),
    undefined,
  );
});

test('native mapping requires persistent active bindings while keeping owner provisioning ceilings separate', async () => {
  const settings = {
    endpoint: 'https://identity.example.test/introspect',
    issuer: 'https://identity.example.test',
    audience: 'console-browser',
    clientId: 'console',
    clientSecret: 'fixture-secret',
    grants: [{ subject: 'owner', id: 'owner', role: 'editor', projects: ['a', 'b'] }],
    platformOrganizations: [
      {
        id: 'org',
        name: 'Org',
        projects: ['a', 'b'],
        projectEnvironments: { a: ['shared', 'staging'], b: ['shared'] },
      },
    ],
    platformOrganizationAdmin: true,
  };
  let claims = {
    active: true,
    iss: settings.issuer,
    aud: [settings.audience],
    exp: Math.floor(Date.now() / 1000) + 60,
    sub: 'owner',
    organization_memberships: [{ id: 'org', role: 'org-owner' }],
    platform_project_bindings: [],
  };
  const auth = enterpriseAuthenticator(settings, async () => Response.json(claims));
  const token = 'Bearer fixture-access-token';
  assert.deepEqual((await auth(token, 'owner')).projects, []);
  assert.deepEqual(auth.organizationProjectCeiling('owner', 'org'), {
    a: ['shared', 'staging'],
    b: ['shared'],
  });
  claims.platform_project_bindings = [
    {
      id: 'a',
      organizationId: 'org',
      active: true,
      revision: 1,
      environments: ['shared', 'production'],
    },
  ];
  const grant = await auth(token, 'owner');
  assert.deepEqual(grant.projects, ['a']);
  assert.deepEqual(grant.projectEnvironments.a, ['shared']);
  claims.platform_project_bindings = [];
  assert.deepEqual((await auth(token, 'owner')).projects, []);
  delete claims.platform_project_bindings;
  assert.equal(await auth(token, 'owner'), undefined);
});
