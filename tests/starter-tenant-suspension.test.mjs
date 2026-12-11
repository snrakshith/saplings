import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  createServiceAuth,
  createLocalLogin,
} from '../platforms/podium/templates/starter/backend/src/services/auth.ts';

test('Starter cookie, bearer and session issuance reject suspended tenants', async () => {
  const { login, credentials } = createLocalLogin('alpha');
  const token = credentials[0].token;
  let active = true;
  const auth = createServiceAuth(
    login,
    'x'.repeat(32),
    false,
    async (tenant) => tenant === 'alpha' && active,
  );
  const bearer = {
    headers: {},
    get: (name) => (name === 'authorization' ? 'Bearer ' + token : undefined),
  };
  const cookie = { headers: { cookie: 'saplings-starter-session=' + token }, get: () => undefined };
  assert.equal((await auth.identity(bearer, true)).tenantId, 'alpha');
  assert.equal((await auth.identity(cookie, true)).tenantId, 'alpha');
  active = false;
  for (const req of [bearer, cookie])
    await assert.rejects(auth.identity(req, false), { status: 403 });
  await assert.rejects(
    auth.signIn(cookie, { cookie: () => assert.fail('No cookie on suspension') }, { token }),
    { status: 403 },
  );
});
