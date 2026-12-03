import assert from 'node:assert/strict';
import { test } from 'vitest';
import { customerAuthenticator } from '../console/src/server/middleware/customer-auth.ts';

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
