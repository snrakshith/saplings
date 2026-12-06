import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'vitest';
import { InMemoryStore, RazorpayWebhookAdapter } from '../packages/sdk/dist/index.js';

test('signed refund callback requires an exact reserved request and settles only once', async () => {
  const store = new InMemoryStore(),
    secret = 'batch32-fixture-secret';
  const adapter = new RazorpayWebhookAdapter(store, secret);
  const ctx = { tenantId: 'tenant-a', actorId: 'provider', permissions: [] };
  await store.put(ctx.tenantId, 'verified-payments', {
    id: 'pay_1',
    provider: 'razorpay',
    status: 'captured',
    amountMinor: 1000,
    currency: 'INR',
    refundReservedMinor: 200,
    refundedMinor: 0,
  });
  await store.put(ctx.tenantId, 'provider-refunds', {
    id: 'rfnd_1',
    requestId: 'req_1',
    paymentId: 'pay_1',
    provider: 'razorpay',
    amountMinor: 200,
    status: 'pending',
  });
  const request = {
    id: 'req_1',
    paymentId: 'pay_1',
    provider: 'razorpay',
    amountMinor: 200,
    providerRefundId: 'rfnd_1',
    status: 'pending',
  };
  const call = (
    amount = 200,
    signatureOverride,
    tenantId = ctx.tenantId,
    event = 'refund.processed',
  ) => {
    const rawBody = JSON.stringify({
      event,
      payload: {
        refund: {
          entity: {
            id: 'rfnd_1',
            payment_id: 'pay_1',
            amount,
            status: event === 'refund.processed' ? 'processed' : 'failed',
            currency: 'INR',
          },
        },
      },
    });
    const signature =
      signatureOverride ?? createHmac('sha256', secret).update(rawBody).digest('hex');
    return adapter.execute({
      featureId: 'SAAS-050',
      action: 'reconcile',
      ctx: { ...ctx, tenantId },
      input: { rawBody, signature },
    });
  };
  await assert.rejects(call(), { code: 'PAYMENT_MISMATCH' });
  await store.put(ctx.tenantId, 'refund-requests', request);
  await assert.rejects(call(200, '0'.repeat(64)), { code: 'UNAUTHENTICATED' });
  await assert.rejects(call(201), { code: 'PAYMENT_MISMATCH' });
  await assert.rejects(call(200, undefined, 'tenant-b'), { code: 'PAYMENT_MISMATCH' });
  const results = await Promise.all([call(), call()]);
  assert.equal(results.filter((row) => row.processed).length, 1);
  assert.equal((await store.get(ctx.tenantId, 'verified-payments', 'pay_1')).refundedMinor, 200);
  await assert.rejects(call(200, undefined, ctx.tenantId, 'refund.failed'), { code: 'CONFLICT' });
  assert.equal(
    (await store.get(ctx.tenantId, 'verified-payments', 'pay_1')).refundReservedMinor,
    200,
  );
});
