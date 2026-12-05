import assert from 'node:assert/strict';
import { test } from 'vitest';
import { startConsoleFixture } from './index.mjs';

test('customer fixture provides isolated SDK membership, billing and integration data alongside the support API', async () => {
  const fixture = await startConsoleFixture();
  try {
    const sdk = fixture.runtime.sdk;
    const permissions = [
      'memberships:write',
      'memberships:read',
      'plans:write',
      'capabilities:SAAS-035:create',
      'capabilities:SAAS-035:list',
      'capabilities:SAAS-146:create',
      'capabilities:SAAS-146:list',
      'integration-settings:create',
      'integration-settings:read',
    ];
    const alpha = fixture.runtime.context('fixture-alpha', 'fixture-customer-alpha', permissions);
    const beta = fixture.runtime.context('fixture-beta', 'fixture-customer-beta', permissions);
    const member = await sdk.memberships.create(alpha, { userId: alpha.actorId, role: 'member' });
    assert.equal((await sdk.memberships.get(alpha, member.id)).userId, alpha.actorId);
    assert.equal(await sdk.memberships.get(beta, member.id), undefined);
    const plan = await sdk.billing.createPlan(alpha, {
      name: 'Fixture plan',
      priceMinor: 1000,
      currency: 'INR',
      features: [],
    });
    const subscription = {
      planId: plan.id,
      customerId: alpha.actorId,
      idempotencyKey: 'fixture-subscription',
    };
    const created = await sdk.invokeCapability(alpha, 'SAAS-035', 'create', subscription);
    assert.equal(created.status, 'pending');
    assert.equal(
      (await sdk.invokeCapability(alpha, 'SAAS-035', 'create', subscription)).id,
      created.id,
    );
    assert.equal((await sdk.invokeCapability(beta, 'SAAS-035', 'list', {})).items.length, 0);
    await assert.rejects(sdk.invokeCapability(beta, 'SAAS-035', 'create', subscription));
    await sdk.invokeCapability(alpha, 'SAAS-146', 'create', {
      name: 'Fixture integration',
      enabled: false,
    });
    assert.equal((await sdk.invokeCapability(alpha, 'SAAS-146', 'list', {})).items.length, 1);
    assert.equal((await sdk.invokeCapability(beta, 'SAAS-146', 'list', {})).items.length, 0);
    const [customerA, customerB] = fixture.credentials.customers;
    const response = await fixture.request(
      '/customer-api/requests',
      customerA,
      { subject: 'Fixture billing question' },
      { 'idempotency-key': 'fixture-customer-0001' },
    );
    assert.equal(response.status, 201);
    assert.equal(
      (await (await fixture.request('/customer-api/overview', customerA)).json()).requests.length,
      1,
    );
    assert.equal(
      (await (await fixture.request('/customer-api/overview', customerB)).json()).requests.length,
      0,
    );
  } finally {
    await fixture.close();
  }
});
