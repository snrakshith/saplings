import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { PayPalAdapter } from '../packages/adapters/dist/payments/paypal.js';

test('PayPal verifies webhook signature before reading provider order and committing capture', async () => {
  const store = new InMemoryStore();
  const actor = { tenantId: 'a', actorId: 'webhook', permissions: [] };
  const custom = createHash('sha256')
    .update(JSON.stringify(['a', 'ref', 100, 'USD']))
    .digest('hex');
  await store.put('a', 'payment-orders', {
    id: 'ORDER',
    provider: 'paypal',
    amountMinor: 100,
    currency: 'USD',
    reference: 'ref',
  });
  let valid = false;
  let reads = 0;
  const adapter = new PayPalAdapter({
    store,
    webhookId: 'configured-webhook',
    accessToken: () => 'fixture',
    authorizeCapture: () => false,
    fetch: async (url, init) => {
      if (url.endsWith('/verify-webhook-signature')) {
        assert.equal(JSON.parse(init.body).webhook_id, 'configured-webhook');
        return Response.json({ verification_status: valid ? 'SUCCESS' : 'FAILURE' });
      }
      reads++;
      assert.ok(url.endsWith('/orders/ORDER'));
      return Response.json({
        id: 'ORDER',
        intent: 'CAPTURE',
        status: 'COMPLETED',
        purchase_units: [
          {
            custom_id: custom,
            amount: { currency_code: 'USD', value: '1.00' },
            payments: {
              captures: [
                {
                  id: 'CAPTURE',
                  status: 'COMPLETED',
                  final_capture: true,
                  amount: { currency_code: 'USD', value: '1.00' },
                },
              ],
            },
          },
        ],
      });
    },
  });
  const headers = new Headers({
    'paypal-auth-algo': 'SHA256withRSA',
    'paypal-cert-url': 'https://provider.example.test/cert',
    'paypal-transmission-id': 'transmission',
    'paypal-transmission-sig': 'fixture',
    'paypal-transmission-time': new Date().toISOString(),
  });
  const raw = Buffer.from(
    JSON.stringify({
      id: 'event-1',
      event_type: 'PAYMENT.CAPTURE.COMPLETED',
      resource: { id: 'CAPTURE', supplementary_data: { related_ids: { order_id: 'ORDER' } } },
    }),
  );
  await assert.rejects(adapter.receiveWebhook(actor, raw, headers), /signature rejected/);
  assert.equal(reads, 0);
  valid = true;
  assert.equal((await adapter.receiveWebhook(actor, raw, headers)).processed, true);
  assert.equal((await adapter.receiveWebhook(actor, raw, headers)).duplicate, true);
  await assert.rejects(adapter.receiveWebhook({ ...actor, tenantId: 'b' }, raw, headers));
  assert.equal((await store.get('a', 'verified-payments', 'CAPTURE')).amountMinor, 100);
});
