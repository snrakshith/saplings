import { createHash } from 'node:crypto';
import {
  PaymentService,
  RecurringBilling,
  type ActorContext,
  type PaymentAdapter,
  type PaymentOrderInput,
  type RecurringGateway,
  type SaplingSDK,
  type Store,
} from '@saplings/sdk';
import type { GenerationProvider } from '@saplings/ai';
import { consoleAI } from './console-ai.js';
import { RequestError } from './auth.js';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rawHash = (value: string) => createHash('sha256').update(value).digest('hex');
type Outcome = 'paid' | 'declined' | 'requires_action' | 'pending';
const outcomes = new Set<Outcome>(['paid', 'declined', 'requires_action', 'pending']);

export function sandboxEnabled(
  profile: 'local' | 'durable',
  environment?: string,
  env = process.env,
) {
  const flag = env.SAPLINGS_SANDBOX ?? 'false';
  if (flag !== 'true' && flag !== 'false') throw Error('SAPLINGS_SANDBOX must be true or false');
  if (
    flag === 'true' &&
    ((profile === 'durable' && environment !== 'staging') ||
      (profile === 'local' && env.NODE_ENV === 'production'))
  )
    throw Error('Sandbox providers are limited to local development and durable staging');
  return flag === 'true';
}

/** Isolate mock ledgers from real tenant commerce, even when using the durable store. */
export function sandboxActor(ctx: ActorContext): ActorContext {
  return {
    tenantId: 'sandbox-' + hash([ctx.tenantId, ctx.actorId]),
    actorId: ctx.actorId,
    permissions: [],
  };
}

export function mockRecurringGateway(store: Store, outcome: Outcome): RecurringGateway {
  if (!outcomes.has(outcome)) throw Error('Invalid simulated outcome');
  return {
    async charge(request) {
      request.signal?.throwIfAborted();
      if (!request.tenantId.startsWith('sandbox-') || !store.transaction)
        throw Error('Mock charges require an isolated transactional sandbox');
      const id = hash(request.idempotencyKey);
      const fingerprint = hash([
        request.customerId,
        request.invoiceId,
        request.amountMinor,
        request.currency,
        outcome,
      ]);
      return store.transaction(request.tenantId, async (tx) => {
        const old = await tx.get<{ fingerprint: string; status: Outcome; reference: string }>(
          request.tenantId,
          'mock-charge-receipts',
          id,
        );
        if (old) {
          if (old.fingerprint !== fingerprint) throw Error('Conflicting mock charge');
          return { status: old.status, reference: old.reference };
        }
        const receipt = { id, fingerprint, status: outcome, reference: 'mock_' + id };
        await tx.put(request.tenantId, 'mock-charge-receipts', receipt);
        return { status: receipt.status, reference: receipt.reference };
      });
    },
  };
}

export const mockGeneration: GenerationProvider = {
  async generate(request, signal) {
    signal.throwIfAborted();
    if (request.model !== 'mock-extractive' || !request.tenantId.startsWith('sandbox-'))
      throw Error('Unsupported mock generation');
    const words = request.prompt.trim().split(/\s+/).filter(Boolean);
    const selected = words.slice(0, request.maxOutputTokens);
    return { text: selected.join(' '), inputTokens: words.length, outputTokens: selected.length };
  },
};

type SandboxPlan = {
  id: string;
  priceMinor: number;
  currency: string;
  fingerprint: string;
  firstDueAt: number;
};
type SandboxSchedule = { id: string; nextDueAt: number };
type SandboxInvoice = { id: string; status: string; totalMinor: number };
type SandboxAttempt = { id: string; status: string; reference?: string };

/** A bounded integration exercise using actual SDK subscription, invoice and recurring billing services. */
export async function simulateSubscription(
  sdk: SaplingSDK,
  actor: ActorContext,
  input: Record<string, unknown>,
) {
  const { key, outcome } = input;
  if (
    Object.keys(input).length !== 2 ||
    typeof key !== 'string' ||
    !/^[a-zA-Z0-9_-]{16,128}$/.test(key) ||
    typeof outcome !== 'string' ||
    !outcomes.has(outcome as Outcome)
  )
    throw new RequestError('Invalid simulation request.');
  const ctx = sandboxActor(actor);
  const store = sdk.store;
  if (!store.transaction) throw new RequestError('Transactional sandbox unavailable.', 503);
  const planId = hash(['simulation', key]);
  const fingerprint = hash(outcome);
  const plan = await store.transaction(ctx.tenantId, async (tx) => {
    const old = await tx.get<SandboxPlan>(ctx.tenantId, 'plans', planId);
    if (old) {
      if (old.fingerprint !== fingerprint) throw new RequestError('Simulation key conflict.', 409);
      return old;
    }
    if ((await tx.list(ctx.tenantId, 'plans')).length >= 100)
      throw new RequestError('Sandbox simulation limit reached.', 429);
    const row = {
      id: planId,
      name: 'Sandbox monthly plan',
      priceMinor: 1200,
      currency: 'USD',
      features: [],
      fingerprint,
      firstDueAt: Date.now(),
      createdAt: new Date().toISOString(),
    };
    await tx.put(ctx.tenantId, 'plans', row);
    return row;
  });
  const sub = await sdk.commerce.subscribe(ctx, {
    planId,
    customerId: ctx.actorId,
    idempotencyKey: key,
  });
  if (sub.status === 'pending') {
    try {
      await sdk.commerce.transition(ctx, sub.id, 'active');
    } catch (error) {
      const latest = await store.get<{ status: string }>(ctx.tenantId, 'subscriptions', sub.id);
      if (!latest || !['active', 'past_due'].includes(latest.status)) throw error;
    }
  }
  const recurring = new RecurringBilling(store, {
    gateway: mockRecurringGateway(store, outcome as Outcome),
  });
  if (!(await store.get<SandboxSchedule>(ctx.tenantId, 'billing-schedules', sub.id))) {
    try {
      await recurring.schedule(ctx, {
        id: sub.id,
        intervalDays: 30,
        firstDueAt: new Date(plan.firstDueAt).toISOString(),
      });
    } catch (error) {
      if (!(await store.get<SandboxSchedule>(ctx.tenantId, 'billing-schedules', sub.id)))
        throw error;
    }
  }
  const invoiceId = rawHash('renewal:' + sub.id + ':' + plan.firstDueAt);
  if (!(await store.get(ctx.tenantId, 'invoices', invoiceId)))
    await recurring.issueDue(ctx, sub.id, plan.firstDueAt);
  await recurring.chargeDue(ctx, invoiceId);
  const invoice = await store.get<SandboxInvoice>(ctx.tenantId, 'invoices', invoiceId);
  const attempt = await store.get<SandboxAttempt>(ctx.tenantId, 'billing-attempts', invoiceId);
  if (!invoice || !attempt) throw new RequestError('Simulation incomplete.', 503);
  const current = await store.get<{ status: string }>(ctx.tenantId, 'subscriptions', sub.id);
  return {
    mode: 'mock',
    subscriptionId: sub.id,
    subscriptionStatus: current?.status,
    invoiceId,
    invoiceStatus: invoice.status,
    amountMinor: invoice.totalMinor,
    attemptStatus: attempt.status,
    reference: attempt.reference ?? null,
  };
}

export function sandboxAI(store: Store) {
  return consoleAI(store, {
    provider: mockGeneration,
    models: ['mock-extractive'],
    monthlyTokens: 10000,
  });
}

export function mockCheckoutAdapter(store: Store): PaymentAdapter {
  async function order(input: PaymentOrderInput, recover: boolean) {
    if (!input.tenantId.startsWith('sandbox-') || !store.transaction || !input.idempotencyKey)
      throw Error('Mock checkout requires an isolated transactional sandbox and key');
    const id = 'mock_' + hash(input.idempotencyKey);
    const fingerprint = hash([input.amountMinor, input.currency, input.reference]);
    return store.transaction(input.tenantId, async (tx) => {
      const old = await tx.get<{ fingerprint: string; id: string }>(
        input.tenantId,
        'mock-checkout-receipts',
        id,
      );
      if (old && old.fingerprint !== fingerprint)
        throw new RequestError('Checkout key conflict.', 409);
      if (!old && recover) throw new RequestError('Mock checkout not found.', 404);
      if (!old) await tx.put(input.tenantId, 'mock-checkout-receipts', { id, fingerprint });
      return { id, status: 'created', provider: 'mock' };
    });
  }
  return {
    name: 'mock',
    createOrder: (input) => order(input, false),
    recoverOrder: (input) => order(input, true),
    async refund() {
      throw Error('Mock checkout does not capture money; no refund is possible');
    },
  };
}

export async function simulateCheckout(
  sdk: SaplingSDK,
  actor: ActorContext,
  input: Record<string, unknown>,
) {
  const { key, amountMinor, recover } = input;
  if (
    Object.keys(input).some((field) => !['key', 'amountMinor', 'recover'].includes(field)) ||
    typeof key !== 'string' ||
    !/^[a-zA-Z0-9_-]{16,128}$/.test(key) ||
    typeof amountMinor !== 'number' ||
    !Number.isSafeInteger(amountMinor) ||
    amountMinor < 1 ||
    amountMinor > 10000000 ||
    (recover !== undefined && typeof recover !== 'boolean')
  )
    throw new RequestError('Invalid simulated checkout.');
  const ctx = { ...sandboxActor(actor), permissions: ['payments:write'] };
  const payments = new PaymentService(
    mockCheckoutAdapter(sdk.store),
    sdk.audit,
    sdk.store,
    sdk.access,
    'mock',
  );
  const request = { amountMinor, currency: 'USD', reference: key, idempotencyKey: key };
  const result = recover
    ? await payments.recoverOrder(ctx, request)
    : await payments.createOrder(ctx, request);
  return { ...result, mode: 'mock', captured: false };
}
