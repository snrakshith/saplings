import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('customer API is separate from operator API and returns only verified scope', async () => {
  const store = new ConsoleStore(':memory:');
  const admin = 'console-admin-test-credential-not-real';
  const server = createConsoleApp({
    store,
    token: admin,
    authenticateCustomer: async (token) =>
      token === 'customer-fixture' ? { actorId: 'customer', tenantId: 'north' } : undefined,
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (path, token) =>
    fetch(origin + path, { headers: { authorization: 'Bearer ' + token } });
  try {
    const customer = await request('/customer-api/session', 'customer-fixture');
    assert.equal(customer.status, 200);
    assert.equal(customer.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await customer.json(), { actorId: 'customer', tenantId: 'north' });
    assert.equal((await request('/customer-api/session', admin)).status, 401);
    assert.equal((await request('/api/projects', 'customer-fixture')).status, 401);
    assert.equal((await request('/customer-api/projects', 'customer-fixture')).status, 404);
    assert.equal((await request('/api/projects', admin)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
