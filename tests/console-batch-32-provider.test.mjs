import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  CashfreeAdapter,
  CashfreeWebhookAdapter,
  InMemoryStore,
  createSapling,
  RecurringBilling,
} from '../packages/sdk/dist/index.js';

const ctx = { tenantId: 'batch32-a', actorId: 'trusted-provisioner', permissions: [] };
const secret = 'batch32-provider-fixture';
function fixture(store) {
  const gateway = new CashfreeAdapter({
    clientId: 'fixture',
    clientSecret: secret,
    customer: () => ({ id: 'customer', phone: '9999999999' }),
  });
  const webhook = new CashfreeWebhookAdapter(store, gateway);
  function call(event, tenant = ctx.tenantId, valid = true) {
    const rawBody = JSON.stringify(event),
      timestamp = String(Date.now());
    const signature = createHmac('sha256', valid ? secret : 'wrong')
      .update(timestamp)
      .update(rawBody)
      .digest('base64');
    return webhook.execute({
      ctx: { ...ctx, tenantId: tenant },
      featureId: 'SAAS-050',
      action: 'reconcile',
      input: { rawBody, timestamp, signature },
      options: {},
    });
  }
  return { gateway, call };
}
test('signed Cashfree refund reconciles exact payment once and rejects cross-tenant or mismatched callback', async () => {
  const store = new InMemoryStore(),
    { gateway, call } = fixture(store);
  const t = ctx.tenantId;
  await store.put(t, 'verified-payments', {
    id: 'pay1',
    provider: 'cashfree',
    status: 'captured',
    orderId: 'ord1',
    amountMinor: 1000,
    currency: 'INR',
    refundReservedMinor: 200,
    refundedMinor: 0,
  });
  await store.put(t, 'provider-refunds', {
    id: 'ref1',
    provider: 'cashfree',
    requestId: 'req1',
    paymentId: 'pay1',
    amountMinor: 200,
    status: 'pending',
  });
  await store.put(t, 'refund-requests', {
    id: 'req1',
    provider: 'cashfree',
    providerRefundId: 'ref1',
    paymentId: 'pay1',
    amountMinor: 200,
    status: 'pending',
  });
  let amount = 2;
  gateway.fetchRefund = async () => ({
    order_id: 'ord1',
    refund_id: 'ref1',
    cf_payment_id: 'pay1',
    refund_amount: amount,
    refund_currency: 'INR',
    refund_status: 'SUCCESS',
  });
  const event = {
    type: 'REFUND_STATUS_WEBHOOK',
    data: {
      refund: {
        refund_id: 'ref1',
        order_id: 'ord1',
        cf_payment_id: 'pay1',
        refund_amount: 2,
        refund_currency: 'INR',
        refund_status: 'SUCCESS',
      },
    },
  };
  await assert.rejects(call(event, t, false), { code: 'UNAUTHENTICATED' });
  await assert.rejects(call(event, 'tenant-b'), { code: 'PAYMENT_MISMATCH' });
  amount = 3;
  await assert.rejects(call(event), { code: 'PAYMENT_MISMATCH' });
  amount = 2;
  const results = await Promise.all([call(event), call(event)]);
  assert.equal(results.filter((row) => row.processed === true).length, 1);
  assert.equal((await store.get(t, 'verified-payments', 'pay1')).refundedMinor, 200);
  assert.equal((await store.get(t, 'refund-requests', 'req1')).reconciled, true);
});
test('subscription binding and signed status changes enforce identity, canonical transitions and no double billing', async () => {
  const store = new InMemoryStore(),
    { gateway, call } = fixture(store),
    t = ctx.tenantId;
  const local = 'local1',
    reference = gateway.subscriptionReference(ctx, local);
  await store.put(t, 'subscriptions', {
    id: local,
    status: 'pending',
    planId: 'plan1',
    customerId: 'customer',
  });
  let status = 'ACTIVE';
  gateway.fetchSubscription = async () => ({
    subscription_id: reference,
    cf_subscription_id: '123',
    subscription_status: status,
  });
  const at = Date.now() - 10000;
  function event(state, time = at, id = '123') {
    return {
      type: 'SUBSCRIPTION_STATUS_CHANGED',
      event_time: new Date(time).toISOString(),
      data: {
        subscription_details: {
          subscription_id: reference,
          cf_subscription_id: id,
          subscription_status: state,
        },
      },
    };
  }
  await assert.rejects(call(event('ACTIVE')), { code: 'PAYMENT_MISMATCH' });
  await gateway.bindSubscription(store, ctx, local);
  await assert.rejects(call(event('ACTIVE', at, '999')), { code: 'PAYMENT_MISMATCH' });
  await assert.rejects(call(event('ACTIVE'), 'tenant-b'), { code: 'PAYMENT_MISMATCH' });
  await assert.rejects(call(event('ACTIVE'), t, false), { code: 'UNAUTHENTICATED' });
  assert.equal((await call(event('ACTIVE'))).status, 'active');
  assert.equal((await call(event('ACTIVE'))).duplicate, true);
  const recurring = new RecurringBilling(store);
  await assert.rejects(
    recurring.schedule(ctx, { id: local, intervalDays: 30, firstDueAt: new Date().toISOString() }),
    { code: 'CONFLICT' },
  );
  status = 'ON_HOLD';
  assert.equal((await call(event('ON_HOLD', at + 1000))).status, 'past_due');
  assert.equal((await call(event('ACTIVE', at + 500))).reason, 'superseded');
  status = 'CUSTOMER_CANCELLED';
  assert.equal((await call(event(status, at + 2000))).status, 'cancelled');
  status = 'ACTIVE';
  assert.equal((await call(event(status, at + 3000))).reason, 'illegal-transition');
  assert.equal((await store.get(t, 'subscriptions', local)).status, 'cancelled');
});
test('effective mapping activates on access once, respects future dates and preserves stale plan changes', async () => {
  const store = new InMemoryStore(),
    t = ctx.tenantId;
  const sdk = createSapling({
    app: { id: 'batch32-plan', environment: 'test' },
    providers: { store },
  });
  try {
    const plan = { id: 'plan1', features: ['reports'], availability: 'active', updatedAt: 'v1' };
    await store.put(t, 'plans', plan);
    await store.put(t, 'subscriptions', { id: 'sub1', status: 'active', planId: 'plan1' });
    const proposal = {
      id: 'plan1',
      proposalId: 'p1',
      status: 'pending',
      features: ['export'],
      expectedFeatures: ['reports'],
      expectedRevision: 'v1',
      effectiveAt: new Date(Date.now() + 60000).toISOString(),
    };
    await store.put(t, 'plan-entitlement-mappings', proposal);
    assert.deepEqual(await sdk.commerce.planFeatures(ctx, 'sub1'), ['reports']);
    await store.put(t, 'plan-entitlement-mappings', {
      ...proposal,
      effectiveAt: new Date(0).toISOString(),
    });
    const results = await Promise.all([
      sdk.commerce.planFeatures(ctx, 'sub1'),
      sdk.commerce.planFeatures(ctx, 'sub1'),
    ]);
    assert.deepEqual(results, [['export'], ['export']]);
    assert.equal((await store.list(t, 'plan-entitlement-history')).length, 1);
    await store.put(t, 'plan-entitlement-mappings', {
      ...proposal,
      proposalId: 'p2',
      effectiveAt: new Date(0).toISOString(),
    });
    assert.deepEqual(await sdk.commerce.planFeatures(ctx, 'sub1'), ['export']);
    assert.equal((await store.get(t, 'plan-entitlement-mappings', 'plan1')).status, 'pending');
    await assert.rejects(sdk.commerce.planFeatures({ ...ctx, tenantId: 'tenant-b' }, 'sub1'), {
      code: 'NOT_FOUND',
    });
  } finally {
    await sdk.lifecycle.close();
  }
});
