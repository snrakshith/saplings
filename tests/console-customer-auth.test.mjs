import assert from 'node:assert/strict';
import { test } from 'vitest';
import { enterpriseAuthenticator } from '../platforms/podium/src/server/middleware/enterprise-auth.ts';
import { customerAuthenticator } from '../platforms/podium/src/server/middleware/customer-auth.ts';

test('customer authentication pins audience and explicit tenant membership', async () => {
  const claims = {
    active: true,
    iss: 'https://identity.example.com',
    sub: 'customer-subject',
    aud: 'customer-portal',
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const auth = customerAuthenticator(
    {
      endpoint: 'https://identity.example.com/introspect',
      issuer: claims.iss,
      audience: claims.aud,
      clientId: 'customer-app',
      clientSecret: 'local-fixture',
      grants: [{ subject: claims.sub, id: 'customer', tenantId: 'north' }],
    },
    async () => Response.json(claims),
  );
  const token = 'fixture-access-token';
  assert.deepEqual(await auth(token), { actorId: 'sso:customer', tenantId: 'north' });
  claims.aud = 'developer-console';
  assert.equal(await auth(token), undefined);
  claims.aud = 'customer-portal';
  claims.sub = 'other';
  assert.equal(await auth(token), undefined);
  claims.sub = 'customer-subject';
  claims.active = false;
  assert.equal(await auth(token), undefined);
});

test('customer and operator audiences are mutually exclusive even for the same subject', async () => {
  const shared = {
    endpoint: 'https://identity.example.com/introspect',
    issuer: 'https://identity.example.com',
    clientId: 'fixture-app',
    clientSecret: 'local-fixture',
  };
  const claims = {
    active: true,
    iss: shared.issuer,
    sub: 'same-person',
    aud: 'customer-portal',
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const send = async () => Response.json(claims);
  const customer = customerAuthenticator(
    {
      ...shared,
      audience: 'customer-portal',
      grants: [{ subject: 'same-person', id: 'customer', tenantId: 'north' }],
    },
    send,
  );
  const operator = enterpriseAuthenticator(
    {
      ...shared,
      audience: 'developer-console',
      grants: [{ subject: 'same-person', id: 'operator', role: 'operator', projects: ['portal'] }],
    },
    send,
  );
  const token = 'fixture-access-token-123';
  assert.ok(await customer(token));
  assert.equal(await operator('Bearer ' + token), undefined);
  claims.aud = 'developer-console';
  assert.equal(await customer(token), undefined);
  assert.ok(await operator('Bearer ' + token));
  claims.aud = ['customer-portal', 'developer-console'];
  assert.equal(await customer(token), undefined);
  assert.equal(await operator('Bearer ' + token), undefined);
  claims.aud = ['customer-portal'];
  assert.ok(await customer(token));
});
