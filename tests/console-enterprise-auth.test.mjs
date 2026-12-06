import assert from 'node:assert/strict';
import { test } from 'vitest';
import { enterpriseAuthenticator } from '../console/src/server/middleware/enterprise-auth.ts';
import { operatorMayAccess } from '../console/src/server/middleware/operator-policy.ts';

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
