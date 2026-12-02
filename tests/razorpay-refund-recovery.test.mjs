import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RazorpayAdapter } from '../packages/adapters/dist/payments/razorpay.js';

test('Razorpay recovers an ambiguous refund using only provider reads and the exact tenant marker', async () => {
  const request = {
    tenantId: 'tenant',
    paymentId: 'pay_Example',
    amountMinor: 100,
    idempotencyKey: 'refund-one',
  };
  const marker = createHash('sha256')
    .update(JSON.stringify(['razorpay-refund', 'tenant', 'refund-one']))
    .digest('hex');
  let mismatch = true;
  let calls = 0;
  const adapter = new RazorpayAdapter(
    'fixture',
    'fixture',
    'https://api.razorpay.com/v1',
    async (url, init) => {
      calls++;
      assert.equal(init.method, undefined);
      assert.match(url, /\/payments\/pay_Example\/refunds\?count=100&skip=0$/);
      return Response.json({
        items: [
          {
            id: 'rfnd_Example',
            payment_id: 'pay_Example',
            amount: mismatch ? 101 : 100,
            notes: { tenantId: 'tenant', sapling_refund: marker },
            status: 'processed',
          },
        ],
      });
    },
  );
  await assert.rejects(adapter.recoverRefund(request), /mismatch/);
  mismatch = false;
  assert.deepEqual(await adapter.recoverRefund(request), {
    id: 'rfnd_Example',
    provider: 'razorpay',
    status: 'processed',
  });
  assert.equal(calls, 2);
});
