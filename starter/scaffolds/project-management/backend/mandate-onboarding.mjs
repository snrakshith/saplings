import { createHash } from 'node:crypto';

const error = (message, status) => Object.assign(new Error(message), { status });
const customerId = (value) => typeof value === 'string' && /^cus_[A-Za-z0-9]+$/.test(value);
const setupId = (value) => typeof value === 'string' && /^seti_[A-Za-z0-9]+$/.test(value);
const sessionId = (value) =>
  typeof value === 'string' && /^cs_(test|live)_[A-Za-z0-9]+$/.test(value);
const collection = 'project-mandate-setups';
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const termKey = (terms) => [
  terms.subscriptionId,
  terms.amountMinor,
  terms.currency,
  terms.intervalDays,
];

// Hosted setup only. The browser never supplies a customer or payment-method identifier.
export function createMandateOnboarding(
  store,
  tenantId,
  { token, origin, customerForTenant, allowLive = false, fetcher = fetch },
) {
  if (
    typeof origin !== 'string' ||
    new URL(origin).origin !== origin ||
    new URL(origin).protocol !== 'https:' ||
    typeof token !== 'function' ||
    typeof customerForTenant !== 'function' ||
    typeof allowLive !== 'boolean'
  )
    throw new Error('Trusted HTTPS origin and Stripe customer resolver required');

  async function request(path, params, key) {
    const credential = await token();
    if (
      typeof credential !== 'string' ||
      !/^(sk|rk)_(test|live)_/.test(credential) ||
      !(allowLive ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/).test(credential)
    )
      throw error('Provider mode not approved', 503);
    const response = await fetcher('https://api.stripe.com/v1' + path, {
      method: params ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: {
        authorization: 'Bearer ' + credential,
        ...(params ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
        ...(key ? { 'idempotency-key': key } : {}),
      },
      ...(params ? { body: new URLSearchParams(params) } : {}),
    });
    if (!response.ok || !response.body) throw error('Provider request failed', 503);
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 1000000) throw error('Provider response too large', 503);
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  async function customer() {
    const result = await customerForTenant(tenantId);
    if (!customerId(result)) throw error('Verified provider customer required', 503);
    return result;
  }
  function scope(ctx) {
    if (ctx.tenantId !== tenantId || !ctx.actorId) throw error('Forbidden', 403);
  }
  return {
    async start(ctx, key, terms) {
      scope(ctx);
      if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(key))
        throw error('Stable idempotency key required', 400);
      const id = digest([tenantId, ctx.actorId, key]);
      const expected = await customer();
      const fingerprint = digest([expected, termKey(terms)]);
      const claimed = await store.transaction(tenantId, async (tx) => {
        const previous = await tx.get(tenantId, collection, id);
        if (previous) {
          if (previous.fingerprint !== fingerprint || previous.actorId !== ctx.actorId)
            throw error('Setup key conflict', 409);
          if (previous.url && previous.expiresAt > Date.now() && !previous.completed)
            return { previous };
          throw error('Setup already used or requires reconciliation', 409);
        }
        await tx.put(tenantId, collection, {
          id,
          actorId: ctx.actorId,
          customer: expected,
          fingerprint,
          terms,
          consentAt: new Date().toISOString(),
          expiresAt: Date.now() + 86400000,
        });
        return {};
      });
      if (claimed.previous) return { id, url: claimed.previous.url };
      const checkout = await request(
        '/checkout/sessions',
        {
          mode: 'setup',
          customer: expected,
          'payment_method_types[0]': 'card',
          client_reference_id: id,
          'metadata[sapling_setup]': id,
          'setup_intent_data[metadata][sapling_setup]': id,
          success_url: origin + '/?billing_setup=' + id + '&session_id={CHECKOUT_SESSION_ID}',
          cancel_url: origin + '/',
        },
        id,
      );
      const url = new URL(checkout.url);
      if (
        !sessionId(checkout.id) ||
        checkout.customer !== expected ||
        checkout.mode !== 'setup' ||
        checkout.client_reference_id !== id ||
        checkout.metadata?.sapling_setup !== id ||
        url.origin !== 'https://checkout.stripe.com' ||
        url.username ||
        url.password ||
        checkout.livemode !== allowLive
      )
        throw error('Provider setup mismatch', 409);
      await store.transaction(tenantId, async (tx) => {
        const row = await tx.get(tenantId, collection, id);
        if (!row || row.fingerprint !== fingerprint) throw error('Setup conflict', 409);
        await tx.put(tenantId, collection, {
          ...row,
          session: checkout.id,
          url: url.href,
        });
      });
      return { id, url: url.href };
    },
    async complete(ctx, id, session) {
      scope(ctx);
      if (!/^[a-f0-9]{64}$/.test(id) || !sessionId(session))
        throw error('Invalid setup reference', 400);
      const row = await store.get(tenantId, collection, id);
      if (!row || row.actorId !== ctx.actorId || row.session !== session)
        throw error('Setup not found', 404);
      if (row.completed) return { approved: true };
      if (row.expiresAt <= Date.now() || row.customer !== (await customer()))
        throw error('Setup expired or customer changed', 409);
      const checkout = await request('/checkout/sessions/' + encodeURIComponent(session));
      if (
        checkout.id !== session ||
        checkout.status !== 'complete' ||
        checkout.mode !== 'setup' ||
        checkout.customer !== row.customer ||
        checkout.client_reference_id !== id ||
        checkout.metadata?.sapling_setup !== id ||
        !setupId(checkout.setup_intent) ||
        checkout.livemode !== allowLive
      )
        throw error('Payment setup not verified', 409);
      const intent = await request('/setup_intents/' + encodeURIComponent(checkout.setup_intent));
      if (
        intent.id !== checkout.setup_intent ||
        intent.status !== 'succeeded' ||
        intent.usage !== 'off_session' ||
        intent.customer !== row.customer ||
        intent.metadata?.sapling_setup !== id ||
        typeof intent.payment_method !== 'string' ||
        !/^pm_[A-Za-z0-9]+$/.test(intent.payment_method) ||
        intent.livemode !== allowLive
      )
        throw error('Payment mandate not verified', 409);
      await store.transaction(tenantId, async (tx) => {
        const current = await tx.get(tenantId, collection, id);
        if (!current || current.session !== session || current.expiresAt <= Date.now())
          throw error('Setup expired', 409);
        if (current.completed) return;
        const active = await tx.get(tenantId, 'project-mandates', 'current');
        if (active && active.consentAt >= current.consentAt)
          throw error('Newer payment setup already approved', 409);
        await tx.put(tenantId, 'project-mandates', {
          id: 'current',
          customer: row.customer,
          paymentMethod: intent.payment_method,
          offSessionApproved: true,
          terms: row.terms,
          consentAt: row.consentAt,
          verifiedAt: new Date().toISOString(),
          setupIntent: intent.id,
          livemode: allowLive,
        });
        const { url: _url, ...receipt } = current;
        await tx.put(tenantId, collection, { ...receipt, completed: true });
      });
      return { approved: true };
    },
    async mandate(tenant, customerKey) {
      if (tenant !== tenantId || customerKey !== tenantId) return undefined;
      const row = await store.get(tenantId, 'project-mandates', 'current');
      if (
        !row ||
        row.customer !== (await customer()) ||
        !row.offSessionApproved ||
        row.livemode !== allowLive
      )
        return undefined;
      return row;
    },
    matches(mandate, terms) {
      return Boolean(
        mandate?.offSessionApproved &&
          mandate.terms &&
          digest(termKey(mandate.terms)) === digest(termKey(terms)),
      );
    },
    async approve(terms) {
      const mandate = await this.mandate(tenantId, tenantId);
      return this.matches(mandate, terms);
    },
  };
}
