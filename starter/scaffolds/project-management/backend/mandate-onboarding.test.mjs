import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InMemoryStore } from '@saplings/sdk';
import { createMandateOnboarding } from './mandate-onboarding.mjs';

test('hosted mandate binds tenant, actor, customer, provider verification and exact terms', async () => {
  const store = new InMemoryStore();
  const ctx = { tenantId: 'tenant', actorId: 'owner' };
  const terms = { subscriptionId: 'sub', amountMinor: 1000, currency: 'USD', intervalDays: 30 };
  let id;
  let correct = false;
  const checkout = () => ({
    id: 'cs_test_Example',
    customer: 'cus_Example',
    mode: 'setup',
    client_reference_id: id,
    metadata: { sapling_setup: id },
    url: 'https://checkout.stripe.com/c/pay/example',
    status: 'complete',
    setup_intent: 'seti_Example',
    livemode: false,
  });
  const setup = createMandateOnboarding(store, 'tenant', {
    origin: 'https://project.example.test',
    token: async () => 'sk_test_' + 'fixture',
    customerForTenant: async () => 'cus_Example',
    async fetcher(url, options) {
      if (options.method === 'POST') {
        id = options.body.get('client_reference_id');
        assert.equal(options.body.get('customer'), 'cus_Example');
        assert.equal(options.body.get('mode'), 'setup');
        return Response.json(checkout());
      }
      if (url.includes('/checkout/')) return Response.json(checkout());
      return Response.json({
        id: 'seti_Example',
        status: 'succeeded',
        customer: correct ? 'cus_Example' : 'cus_Other',
        usage: 'off_session',
        metadata: { sapling_setup: id },
        payment_method: 'pm_Example',
        livemode: false,
      });
    },
  });
  const result = await setup.start(ctx, 'key', terms);
  assert.equal(result.id, id);
  assert.deepEqual(await setup.start(ctx, 'key', terms), result);
  await assert.rejects(setup.start(ctx, 'key', { ...terms, amountMinor: 2000 }), { status: 409 });
  await assert.rejects(setup.complete({ ...ctx, actorId: 'other' }, id, 'cs_test_Example'), {
    status: 404,
  });
  await assert.rejects(setup.complete(ctx, id, 'cs_test_Example'), { status: 409 });
  assert.equal(await setup.mandate('tenant', 'tenant'), undefined);
  correct = true;
  assert.deepEqual(await setup.complete(ctx, id, 'cs_test_Example'), { approved: true });
  assert.equal(await setup.approve(terms), true);
  assert.equal(await setup.approve({ ...terms, amountMinor: 2000 }), false);
  assert.equal(await setup.mandate('other', 'tenant'), undefined);
});
