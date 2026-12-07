import assert from 'node:assert/strict';
import { test } from 'vitest';
import { startConsoleFixture } from './index.mjs';

test('isolated console fixture exercises draft, logical runtime and customer identity boundaries', async () => {
  const f = await startConsoleFixture();
  const { admin, operator, viewer, customers } = f.credentials;
  try {
    const path = '/api/projects/fixture-portal/tenants';
    const response = await f.request(path, admin, {
      id: 'fixture-north',
      name: 'Fixture North',
      mode: 'new',
      issuerBase: 'https://identity.example.invalid',
    });
    assert.equal(response.status, 201);
    const base = path + '/fixture-north/environments/development/runtime-tenant';
    const action = { action: 'provision', revision: 0 };
    assert.equal((await f.request(base, viewer, action)).status, 403);
    const provisioned = await f.request(base, operator, action);
    assert.equal(provisioned.status, 200);
    assert.equal((await provisioned.json()).mode, 'mock');
    assert.equal(
      (await f.request(base.replace('development', 'production'), admin, action)).status,
      503,
    );
    const audit = await f.request(
      '/api/ci-evidence?run=123&commit=' + f.platform.commit + '&attempt=1',
      admin,
    );
    assert.equal(audit.status, 200);
    assert.equal((await audit.json()).verifiedSource, 'fixture');
    assert.equal((await f.request('/customer-api/session', admin)).status, 401);
    assert.equal((await f.request('/api/session', customers[0])).status, 401);
    const created = await f.request(
      '/customer-api/requests',
      customers[0],
      { subject: 'Fixture request' },
      { 'idempotency-key': 'fixture-request-0001' },
    );
    assert.equal(created.status, 201);
    const ticket = await created.json();
    const foreign = await f.request('/customer-api/overview', customers[1]);
    assert.equal((await foreign.json()).requests.length, 0);
    const withdrawal = await f.request(
      '/customer-api/requests/withdraw',
      customers[1],
      { id: ticket.id },
      { 'idempotency-key': 'fixture-withdraw-0001' },
    );
    assert.equal(withdrawal.status, 404);
  } finally {
    await f.close();
  }
});
