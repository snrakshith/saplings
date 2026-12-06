import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createSapling, InMemoryStore } from '../packages/sdk/dist/index.js';
import { PayPalAdapter } from '../packages/adapters/dist/payments/paypal.js';
import { RazorpayAdapter } from '../packages/adapters/dist/payments/razorpay.js';

test('PayPal sandbox checkout, verified capture and bounded refund use the SDK ledger', async () => {
  const store = new InMemoryStore();
  let order;
  let capturePosts = 0;
  let refundPosts = 0;
  const actor = {
    tenantId: 'a',
    actorId: 'billing-admin',
    permissions: ['payments:write', 'payments:reconcile', 'payments:refund'],
  };
  const adapter = new PayPalAdapter({
    store,
    accessToken: () => 'fixture',
    authorizeCapture: (ctx) => ctx.tenantId === 'a',
    fetch: async (url, init) => {
      const endpoint = new URL(url);
      assert.equal(endpoint.origin, 'https://api-m.sandbox.paypal.com');
      assert.equal(init.redirect, 'error');
      const path = endpoint.pathname;
      if (path === '/v2/checkout/orders' && init.method === 'POST') {
        const body = JSON.parse(init.body);
        order = { ...body, id: 'ORDER123', status: 'CREATED' };
        return Response.json(order);
      }
      if (path === '/v2/checkout/orders/ORDER123/capture') {
        capturePosts++;
        order.status = 'COMPLETED';
        order.purchase_units[0].payments = {
          captures: [
            {
              id: 'CAPTURE123',
              status: 'COMPLETED',
              final_capture: true,
              amount: { currency_code: 'USD', value: '10.00' },
            },
          ],
        };
        return Response.json(order);
      }
      if (path === '/v2/checkout/orders/ORDER123') return Response.json(order);
      if (path === '/v2/payments/captures/CAPTURE123/refund') {
        refundPosts++;
        const body = JSON.parse(init.body);
        return Response.json({
          id: 'REFUND123',
          status: 'COMPLETED',
          ...body,
          links: [
            {
              rel: 'up',
              href: 'https://api-m.sandbox.paypal.com/v2/payments/captures/CAPTURE123',
            },
          ],
        });
      }
      assert.fail('Unexpected PayPal API call');
    },
  });
  const sdk = createSapling({
    app: { id: 'paypal-test', environment: 'test' },
    providers: { store, payments: adapter },
    payments: { enabled: true, provider: 'paypal' },
  });
  try {
    const request = { amountMinor: 1000, currency: 'USD', reference: 'ref', idempotencyKey: 'one' };
    const created = await sdk.payments.createOrder(actor, request);
    assert.equal(created.id, 'ORDER123');
    assert.deepEqual(await sdk.payments.createOrder(actor, request), created);
    await assert.rejects(adapter.captureOrder({ ...actor, tenantId: 'b' }, created.id));
    await assert.rejects(adapter.captureOrder(actor, created.id), /approval required/);
    order.status = 'APPROVED';
    assert.equal((await adapter.captureOrder(actor, created.id)).processed, true);
    assert.equal((await adapter.captureOrder(actor, created.id)).duplicate, true);
    assert.equal(capturePosts, 1);
    assert.equal((await store.get('a', 'verified-payments', 'CAPTURE123')).amountMinor, 1000);
    const refund = { paymentId: 'CAPTURE123', amountMinor: 200, idempotencyKey: 'refund-one' };
    const concurrent = await Promise.allSettled([
      sdk.payments.refund(actor, refund),
      sdk.payments.refund(actor, refund),
    ]);
    assert.ok(
      concurrent.some(
        (result) => result.status === 'fulfilled' && result.value.status === 'processed',
      ),
    );
    for (const result of concurrent)
      if (result.status === 'rejected') assert.equal(result.reason.code, 'PAYMENT_PENDING');
    await sdk.payments.refund(actor, refund);
    assert.equal(refundPosts, 1);
    assert.equal((await store.get('a', 'verified-payments', 'CAPTURE123')).refundedMinor, 200);
    await assert.rejects(
      sdk.payments.refund(actor, { ...refund, amountMinor: 900, idempotencyKey: 'refund-two' }),
    );
  } finally {
    await sdk.lifecycle.close();
  }
});

test('Razorpay reconciles only captured payments matched to a tenant order and invoice', async () => {
  const store = new InMemoryStore();
  const ctx = { tenantId: 'a', actorId: 'owner', permissions: [] };
  let amount = 999;
  const gateway = new RazorpayAdapter(
    'fixture',
    'fixture',
    'https://api.razorpay.com/v1',
    async (url) => {
      if (url.endsWith('/orders/order_Example')) {
        return Response.json({
          id: 'order_Example',
          amount: 1000,
          currency: 'INR',
          status: 'paid',
          receipt: 'ref',
          notes: { tenantId: 'a' },
        });
      }
      return Response.json({
        id: 'pay_Example',
        order_id: 'order_Example',
        amount,
        currency: 'INR',
        status: 'captured',
        captured: true,
      });
    },
  );
  await store.put('a', 'payment-orders', {
    id: 'order_Example',
    provider: 'razorpay',
    amountMinor: 1000,
    currency: 'INR',
    reference: 'ref',
    invoiceId: 'invoice',
  });
  await store.put('a', 'invoices', {
    id: 'invoice',
    status: 'open',
    totalMinor: 1000,
    currency: 'INR',
  });
  await assert.rejects(gateway.reconcilePayment(store, ctx, 'order_Example', 'pay_Example'));
  assert.equal((await store.get('a', 'invoices', 'invoice')).status, 'open');
  amount = 1000;
  assert.equal(
    (await gateway.reconcilePayment(store, ctx, 'order_Example', 'pay_Example')).processed,
    true,
  );
  assert.equal(
    (await gateway.reconcilePayment(store, ctx, 'order_Example', 'pay_Example')).duplicate,
    true,
  );
  assert.equal((await store.get('a', 'invoices', 'invoice')).status, 'paid');
});
