import { StripeRecurringGateway, StripeRecurringWebhook } from '@saplings/sdk';
import { createMandateOnboarding } from './mandate-onboarding.mjs';

const error = (message, status) => Object.assign(new Error(message), { status });
const validId = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
export function createProjectBilling(
  store,
  tenantId,
  { token, mandate, onboarding, webhookSecret, intervalDays = 30 },
) {
  if (
    typeof token !== 'function' ||
    (!onboarding && typeof mandate !== 'function') ||
    typeof webhookSecret !== 'string' ||
    webhookSecret.length < 16 ||
    !Number.isInteger(intervalDays) ||
    intervalDays < 1 ||
    intervalDays > 366
  )
    throw new Error(
      'Stripe recurring gateway, verified mandate, webhook secret and interval required',
    );
  const setup = onboarding
    ? createMandateOnboarding(store, tenantId, { ...onboarding, token })
    : undefined;
  const resolveMandate = setup ? setup.mandate.bind(setup) : mandate;
  const providerToken = async () => {
    const value = await token();
    if (
      setup &&
      (typeof value !== 'string' ||
        !(onboarding.allowLive === true ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(value))
    )
      throw error('Provider mode not approved', 503);
    return value;
  };
  const stripe = new StripeRecurringGateway(
    store,
    providerToken,
    async (...args) => (await resolveMandate(...args)) ?? { offSessionApproved: false },
  );
  const gateway = setup
    ? {
        async charge(request) {
          if (request.tenantId !== tenantId || request.customerId !== tenantId)
            throw error('Charge tenant mismatch', 403);
          const invoice = await store.get(tenantId, 'invoices', request.invoiceId);
          const schedule =
            invoice && (await store.get(tenantId, 'billing-schedules', invoice.subscriptionId));
          if (
            !invoice ||
            !schedule ||
            !(await setup.approve({
              subscriptionId: invoice.subscriptionId,
              amountMinor: request.amountMinor,
              currency: request.currency,
              intervalDays: schedule.intervalDays,
            }))
          )
            throw error('Charge does not match approved mandate terms', 403);
          return stripe.charge(request);
        },
      }
    : stripe;
  const webhook = new StripeRecurringWebhook(store, webhookSecret);
  const subscription = async (ctx, id) => {
    if (ctx.tenantId !== tenantId || !validId(id)) throw error('Subscription not found', 404);
    const sub = await store.get(tenantId, 'subscriptions', id);
    if (!sub || sub.customerId !== tenantId) throw error('Subscription not found', 404);
    return sub;
  };
  const termsFor = async (ctx, id) => {
    const sub = await subscription(ctx, id);
    if (!['trialing', 'active'].includes(sub.status)) throw error('Subscription not billable', 409);
    const plan = await store.get(tenantId, 'plans', sub.planId);
    if (!plan || !Number.isSafeInteger(plan.priceMinor) || plan.priceMinor < 1)
      throw error('Paid plan required', 409);
    return {
      subscriptionId: id,
      amountMinor: plan.priceMinor,
      currency: plan.currency,
      intervalDays,
    };
  };
  return {
    gateway,
    onboardingEnabled: Boolean(setup),
    terms: termsFor,
    async startMandate(ctx, input, key) {
      if (!setup) throw error('Mandate onboarding disabled', 503);
      if (input.consent !== true) throw error('Explicit payment consent required', 400);
      const terms = await termsFor(ctx, input.id);
      if (
        input.amountMinor !== terms.amountMinor ||
        input.currency !== terms.currency ||
        input.intervalDays !== terms.intervalDays
      )
        throw error('Billing terms changed', 409);
      return setup.start(ctx, key, terms);
    },
    async completeMandate(ctx, input) {
      if (!setup) throw error('Mandate onboarding disabled', 503);
      return setup.complete(ctx, input.id, input.session);
    },
    async schedule(sdk, ctx, id) {
      const sub = await subscription(ctx, id);
      if (!['trialing', 'active'].includes(sub.status))
        throw error('Subscription not billable', 409);
      const plan = await store.get(tenantId, 'plans', sub.planId);
      if (!plan || !Number.isSafeInteger(plan.priceMinor) || plan.priceMinor < 1)
        throw error('Paid plan required', 409);
      if (setup && !(await setup.approve(await termsFor(ctx, id))))
        throw error('Approved mandate must match subscription terms', 403);
      const consent = await resolveMandate(tenantId, sub.customerId);
      if (
        !consent?.offSessionApproved ||
        !/^cus_[A-Za-z0-9]+$/.test(consent.customer) ||
        !/^pm_[A-Za-z0-9]+$/.test(consent.paymentMethod)
      )
        throw error('Verified payment mandate required', 403);
      const existing = await store.get(tenantId, 'billing-schedules', id);
      if (existing) {
        if (existing.status !== 'active' || existing.intervalDays !== intervalDays)
          throw error('Schedule conflict', 409);
        return { id, status: existing.status };
      }
      const firstDueAt = new Date(
        Math.max(Date.now(), Date.parse(sub.trialEndsAt) || 0),
      ).toISOString();
      try {
        const schedule = await sdk.recurring.schedule(ctx, { id, intervalDays, firstDueAt });
        return { id, status: schedule.status };
      } catch (cause) {
        const current = await store.get(tenantId, 'billing-schedules', id);
        if (current?.status === 'active' && current.intervalDays === intervalDays)
          return { id, status: current.status };
        throw cause;
      }
    },
    async cancel(sdk, ctx, id) {
      const sub = await subscription(ctx, id);
      // Stop future billing even if marking the schedule cancelled is interrupted.
      if (sub.status !== 'cancelled') {
        try {
          await sdk.commerce.transition(ctx, id, 'cancelled');
        } catch (cause) {
          if ((await subscription(ctx, id)).status !== 'cancelled') throw cause;
        }
      }
      if (await store.get(tenantId, 'billing-schedules', id)) await sdk.recurring.cancel(ctx, id);
      return { id, status: 'cancelled' };
    },
    async receive(req) {
      if (
        req.headers['content-type']?.split(';')[0] !== 'application/json' ||
        (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity')
      )
        throw error('Raw JSON required', 415);
      const signature = req.headers['stripe-signature'];
      if (typeof signature !== 'string' || !signature || signature.length > 2048)
        throw error('Signature required', 401);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 262144) throw error('Webhook too large', 413);
        chunks.push(chunk);
      }
      let raw;
      try {
        raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          Buffer.concat(chunks),
        );
      } catch {
        throw error('Invalid UTF-8', 400);
      }
      try {
        return await webhook.receive(tenantId, raw, signature);
      } catch (cause) {
        if (cause instanceof SyntaxError) throw error('Invalid webhook JSON', 400);
        throw cause;
      }
    },
  };
}
