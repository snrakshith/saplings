import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'vitest';
import { createConsoleApp } from '../console/src/server/app.ts';
import { ConsoleStore } from '../console/src/server/store.ts';

test('customer self-service is tenant isolated, revision checked and replay safe', async () => {
  const store = new ConsoleStore(':memory:');
  const server = createConsoleApp({
    store,
    token: 'console-admin-test-credential-not-real',
    authenticateCustomer: async (token) =>
      ['north', 'south'].includes(token) ? { actorId: 'admin', tenantId: token } : undefined,
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (tenant, path, data, key = 'operation-key-0001') =>
    fetch(origin + '/customer-api' + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: {
        authorization: 'Bearer ' + tenant,
        'content-type': 'application/json',
        'idempotency-key': key,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  try {
    assert.equal((await request('invalid', '/overview')).status, 401);
    const saved = await request('north', '/preferences', { name: 'North', revision: 0 });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { name: 'North', revision: 1 });
    assert.equal(
      (await request('north', '/preferences', { name: 'Other', revision: 0 })).status,
      409,
    );
    assert.equal(
      (await request('north', '/preferences', { name: 'Other', revision: 0 }, 'operation-key-0002'))
        .status,
      409,
    );
    assert.equal(
      (await request('north', '/preferences', { name: 'North', revision: 0 })).status,
      200,
    );
    const created = await request('north', '/requests', { subject: 'Help' });
    assert.equal(created.status, 201);
    const row = await created.json();
    assert.deepEqual(await (await request('north', '/requests', { subject: 'Help' })).json(), row);
    assert.equal((await request('south', '/requests/withdraw', { id: row.id })).status, 404);
    assert.equal((await request('north', '/requests/withdraw', { id: row.id })).status, 200);
    assert.deepEqual(await (await request('south', '/overview')).json(), {
      preferences: { name: '', revision: 0 },
      requests: [],
    });
    assert.equal(
      (await (await request('north', '/overview')).json()).requests[0].status,
      'withdrawn',
    );
    assert.equal(
      (await request('north', '/requests', { subject: 'Help', tenantId: 'south' })).status,
      400,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
