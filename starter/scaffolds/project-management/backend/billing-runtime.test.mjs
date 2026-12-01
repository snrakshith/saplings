import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { createSapling, defineSaplingConfig, InMemoryStore } from '@saplings/sdk';
import { createProjectBilling } from './billing-runtime.mjs';

test('recurring schedule is tenant-bound, mandate-gated, idempotent and cancellable', async () => {
  const store = new InMemoryStore();
  const sdk = createSapling(
    defineSaplingConfig({
      app: { id: 'project-billing', environment: 'development' },
      providers: { store },
    }),
  );
  let approved = false;
  const signingSecret = randomBytes(32).toString('hex');
  const billing = createProjectBilling(store, 'a', {
    token: async () => {
      throw new Error('Unexpected live provider call');
    },
    mandate: async () => ({
      customer: 'cus_Example',
      paymentMethod: 'pm_Example',
      offSessionApproved: approved,
    }),
    webhookSecret: signingSecret,
  });
  const ctx = { tenantId: 'a', actorId: 'owner', permissions: ['plans:write'] };
  const plan = await sdk.billing.createPlan(ctx, {
    name: 'Paid trial',
    priceMinor: 1000,
    currency: 'USD',
    features: ['projects'],
  });
  const sub = await sdk.commerce.subscribe(ctx, {
    planId: plan.id,
    customerId: 'a',
    trialDays: 14,
  });
  await assert.rejects(billing.schedule(sdk, ctx, sub.id), { status: 403 });
  approved = true;
  await assert.rejects(billing.schedule(sdk, { ...ctx, tenantId: 'b' }, sub.id), { status: 404 });
  const first = await billing.schedule(sdk, ctx, sub.id);
  assert.deepEqual(await billing.schedule(sdk, ctx, sub.id), first);
  const row = await store.get('a', 'billing-schedules', sub.id);
  assert.equal(row.amountMinor, 1000);
  assert.ok(row.nextDueAt >= Date.parse(sub.trialEndsAt));
  assert.equal((await billing.cancel(sdk, ctx, sub.id)).status, 'cancelled');
  assert.equal((await billing.cancel(sdk, ctx, sub.id)).status, 'cancelled');
  await assert.rejects(billing.schedule(sdk, ctx, sub.id), { status: 409 });

  // The signed raw payload is accepted without making an outbound payment request.
  const raw = JSON.stringify({ id: 'evt_Example', type: 'unrelated.event' });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', signingSecret)
    .update(timestamp + '.' + raw)
    .digest('hex');
  const request = (header) => ({
    headers: { 'content-type': 'application/json', 'stripe-signature': header },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(raw);
    },
  });
  await assert.rejects(billing.receive(request('t=' + timestamp + ',v1=' + '0'.repeat(64))));
  assert.deepEqual(await billing.receive(request('t=' + timestamp + ',v1=' + signature)), {
    processed: false,
    reason: 'unsupported',
  });
  await sdk.lifecycle.close();
});
