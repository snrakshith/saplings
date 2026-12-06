import { createHash } from 'node:crypto';
import {
  createGenerationClient,
  createOpenAIProvider,
  type GenerationProvider,
  type GenerationRate,
  estimateGenerationCost,
} from '@saplings/ai';
import type { ActorContext, Store } from '@saplings/sdk';
import { RequestError } from './auth.js';

type Budget = { id: string; reserved: number; used: number; revision?: number; limit?: number; inputTokens?: number; outputTokens?: number; completed?: number; latencyMs?: number; estimatedMicros?: number };
const policy = { maxPromptBytes: 4096, maxOutputTokens: 1024, timeoutMs: 15000, retryAmbiguous: false } as const;
type Reservation = {
  id: string;
  period: string;
  tokens: number;
  status: 'reserved' | 'settled';
  actual?: number;
  requestedBy?: string;
  createdAt?: string;
  settledAt?: string;
  reconciledBy?: string;
  evidenceRef?: string;
};
const month = () => new Date().toISOString().slice(0, 7);
const budgetCollection = 'console-ai-budgets';
const requests = 'console-ai-requests';

export function consoleAI(
  store: Store,
  options: {
    provider: GenerationProvider;
    models: readonly string[];
    monthlyTokens: number;
    providerId?: string;
    rate?: GenerationRate;
    timeoutMs?: number;
    /** Trusted host-only, non-billable readiness checks; never retry a dispatched request. */
    fallback?: { provider: GenerationProvider; id?: string; models: readonly string[]; ready: () => Promise<boolean> };
    ready?: () => Promise<boolean>;
  },
) {
  const { monthlyTokens, provider } = options;
  const models = [...new Set(options.models)];
  const timeoutMs = options.timeoutMs ?? policy.timeoutMs;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > policy.timeoutMs) throw Error('Invalid AI timeout');
  if (options.rate) estimateGenerationCost({inputTokens: 0, outputTokens: 0}, options.rate);
  if (options.fallback && (!options.ready || options.fallback.models.some(m => !models.includes(m)))) throw Error('Invalid AI fallback settings');
  // A readiness callback is host-owned and must be non-billable. Bound it even if it ignores cancellation.
  const readiness = async (check: (() => Promise<boolean>) | undefined) => {
    if (!check) return 'configured' as const;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([Promise.resolve().then(check), new Promise<boolean>(resolve => { timer=setTimeout(()=>resolve(false),Math.min(timeoutMs,1000)); })]) === true ? 'available' as const : 'unavailable' as const;
    } catch { return 'unavailable' as const; }
    finally { clearTimeout(timer); }
  };
  // A shared rate card is valid only when every configured model/provider uses those rates.
  const selectedProvider: GenerationProvider = {
    async generate(request, signal) {
      if (await readiness(options.ready) !== 'unavailable') { signal.throwIfAborted(); return provider.generate(request, signal); }
      if (!options.fallback?.models.includes(request.model) || await readiness(options.fallback.ready) !== 'available') throw Error('No compatible ready provider');
      signal.throwIfAborted();
      return options.fallback.provider.generate(request, signal);
    },
  };
  const effectiveLimit = (row: Budget) => Math.min(monthlyTokens, row.limit ?? monthlyTokens);
  if (
    !models.length ||
    models.length > 20 ||
    models.some((model) => !/^[a-zA-Z0-9_.:-]{1,200}$/.test(model)) ||
    !Number.isSafeInteger(monthlyTokens) ||
    monthlyTokens < 1 ||
    monthlyTokens > 1000000000
  )
    throw Error('Invalid console AI settings');
  async function atomic<T>(tenant: string, work: (tx: Store) => Promise<T>) {
    if (!store.transaction)
      throw new RequestError('Durable transactional budget unavailable.', 503);
    return store.transaction(tenant, work);
  }
  const read = async (tenant: string, period: string, tx = store): Promise<Budget> =>
    (await tx.get<Budget>(tenant, budgetCollection, period)) ?? {
      id: period,
      reserved: 0,
      used: 0,
    };
  return {
    async status(ctx: ActorContext) {
      const period = month();
      const row = await read(ctx.tenantId, period);
      const primaryAvailability = await readiness(options.ready);
      const alternateAvailability = options.fallback ? await readiness(options.fallback.ready) : undefined;
      return {
        models,
        period,
        limit: effectiveLimit(row),
        hostLimit: monthlyTokens,
        revision: row.revision ?? 0,
        used: row.used,
        reserved: row.reserved,
        remaining: Math.max(0, effectiveLimit(row) - row.used - row.reserved),
        catalog: [
          ...models.map(model => ({ model, provider: options.providerId ?? 'configured', availability: primaryAvailability, fallbackConfigured: options.fallback?.models.includes(model) ?? false })),
          ...(options.fallback ? options.fallback.models.map(model => ({model,provider:options.fallback?.id ?? 'fallback',availability:alternateAvailability ?? 'configured',fallbackConfigured:true})) : []),
        ],
        usage: { inputTokens: row.inputTokens ?? 0, outputTokens: row.outputTokens ?? 0, completed: row.completed ?? 0, averageLatencyMs: row.completed ? Math.round((row.latencyMs ?? 0) / row.completed) : null, estimatedCost: options.rate ? { currency: options.rate.currency, micros: row.estimatedMicros ?? 0 } : null },
        guardrails: { ...policy, timeoutMs, models, reviewRequired: true },
      };
    },
    async reviseBudget(ctx: ActorContext, input: Record<string, unknown>) {
      if (!ctx.permissions?.includes('console:ai:reconcile')) throw new RequestError('Budget reviewer required.', 403);
      const { expectedRevision, limit } = input;
      if (Object.keys(input).length !== 2 || typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > monthlyTokens) throw new RequestError('Invalid budget revision.');
      const period = month();
      return atomic(ctx.tenantId, async tx => {
        const row = await read(ctx.tenantId, period, tx);
        if ((row.revision ?? 0) !== expectedRevision || limit < row.used + row.reserved) throw new RequestError('Budget changed or below committed capacity.', 409);
        const revision = expectedRevision + 1;
        await tx.put(ctx.tenantId, budgetCollection, { ...row, revision, limit });
        await tx.put(ctx.tenantId, 'console-ai-budget-revisions', { id: period + ':' + revision, period, revision, limit, actorId: ctx.actorId, at: new Date().toISOString() });
        return { period, revision, limit };
      });
    },
    async reconcile(ctx: ActorContext, input: Record<string, unknown>) {
      if (!ctx.permissions?.includes('console:ai:reconcile'))
        throw new RequestError('Independent budget reviewer required.', 403);
      const { id, evidenceRef } = input;
      if (
        Object.keys(input).length !== 2 ||
        typeof id !== 'string' ||
        !/^[a-f0-9]{64}$/.test(id) ||
        typeof evidenceRef !== 'string' ||
        !/^[a-zA-Z0-9_.:-]{1,128}$/.test(evidenceRef)
      )
        throw new RequestError('Invalid reservation reconciliation request.');
      return atomic(ctx.tenantId, async (tx) => {
        const record = await tx.get<Reservation>(ctx.tenantId, requests, id);
        if (!record) throw new RequestError('Reservation not found.', 404);
        if (!record.requestedBy || record.requestedBy === ctx.actorId)
          throw new RequestError('Independent reviewer required.', 403);
        if (record.status === 'settled') {
          if (record.reconciledBy === ctx.actorId && record.evidenceRef === evidenceRef)
            return { id, status: 'settled', actual: record.actual };
          throw new RequestError('Reservation already settled.', 409);
        }
        if (
          !record.createdAt ||
          !Number.isFinite(Date.parse(record.createdAt)) ||
          Date.now() - Date.parse(record.createdAt) < 300000
        )
          throw new RequestError(
            'Reservation is too recent or lacks reconciliation metadata.',
            409,
          );
        const row = await read(ctx.tenantId, record.period, tx);
        if (row.reserved < record.tokens || !Number.isSafeInteger(row.used + record.tokens))
          throw new RequestError('Invalid budget ledger.', 409);
        // Conservatively charge the complete reservation. Never release unknown usage.
        await tx.put(ctx.tenantId, budgetCollection, {
          ...row,
          reserved: row.reserved - record.tokens,
          used: row.used + record.tokens,
        });
        await tx.put(ctx.tenantId, requests, {
          ...record,
          status: 'settled',
          actual: record.tokens,
          reconciledBy: ctx.actorId,
          evidenceRef,
          settledAt: new Date().toISOString(),
        });
        return { id, status: 'settled', actual: record.tokens };
      });
    },
    async generate(ctx: ActorContext, input: Record<string, unknown>) {
      if (
        Object.keys(input).length !== 4 ||
        typeof input.model !== 'string' ||
        !models.includes(input.model) ||
        typeof input.prompt !== 'string' ||
        !input.prompt.trim() ||
        Buffer.byteLength(input.prompt) > 4096 ||
        typeof input.maxOutputTokens !== 'number' ||
        !Number.isSafeInteger(input.maxOutputTokens) ||
        input.maxOutputTokens < 1 ||
        input.maxOutputTokens > 1024 ||
        typeof input.key !== 'string' ||
        !/^[a-zA-Z0-9_-]{16,128}$/.test(input.key)
      )
        throw new RequestError('Invalid AI request.');
      const period = month();
      const id = createHash('sha256')
        .update(JSON.stringify([ctx.actorId, input.key]))
        .digest('hex');
      const started = Date.now();
      const client = createGenerationClient({
        provider: selectedProvider,
        models,
        maxPromptBytes: policy.maxPromptBytes,
        maxOutputTokens: policy.maxOutputTokens,
        timeoutMs,
        authorize: (tenant) => tenant === ctx.tenantId,
        budget: {
          async reserve(tenant, tokens) {
            return atomic(tenant, async (tx) => {
              if (await tx.get(tenant, requests, id))
                throw new RequestError(
                  'Request already recorded; do not replay a potentially billable request.',
                  409,
                );
              const row = await read(tenant, period, tx);
              if (row.used + row.reserved + tokens > effectiveLimit(row))
                throw new RequestError('Monthly token budget exceeded.', 409);
              await tx.put(tenant, budgetCollection, { ...row, reserved: row.reserved + tokens });
              await tx.put<Reservation>(tenant, requests, {
                id,
                period,
                tokens,
                status: 'reserved',
                requestedBy: ctx.actorId,
                createdAt: new Date().toISOString(),
              });
              return id;
            });
          },
          async settle(reservation, usage) {
            const actual = usage.inputTokens + usage.outputTokens;
            if (!Number.isSafeInteger(actual)) throw Error('Invalid provider usage');
            await atomic(ctx.tenantId, async (tx) => {
              const record = await tx.get<Reservation>(ctx.tenantId, requests, reservation);
              if (!record) throw Error('Missing reservation');
              if (record.status === 'settled') {
                if (record.reconciledBy && record.actual !== undefined) {
                  // A late provider result may increase, but never reduce, the conservative charge.
                  if (actual <= record.actual) return;
                  const row = await read(ctx.tenantId, record.period, tx);
                  const used = row.used + actual - record.actual;
                  if (!Number.isSafeInteger(used)) throw Error('Invalid budget ledger');
                  await tx.put(ctx.tenantId, budgetCollection, { ...row, used });
                  await tx.put(ctx.tenantId, requests, {
                    ...record,
                    actual,
                    settledAt: new Date().toISOString(),
                  });
                  return;
                }
                if (record.actual !== actual) throw Error('Conflicting settlement');
                return;
              }
              const row = await read(ctx.tenantId, record.period, tx);
              if (row.reserved < record.tokens || !Number.isSafeInteger(row.used + actual))
                throw Error('Invalid budget ledger');
              await tx.put(ctx.tenantId, budgetCollection, {
                ...row,
                reserved: row.reserved - record.tokens,
                used: row.used + actual,
                inputTokens: (row.inputTokens ?? 0) + usage.inputTokens,
                outputTokens: (row.outputTokens ?? 0) + usage.outputTokens,
                completed: (row.completed ?? 0) + 1,
                latencyMs: (row.latencyMs ?? 0) + Math.max(0, Date.now() - started),
                estimatedMicros: (row.estimatedMicros ?? 0) + (options.rate ? estimateGenerationCost(usage, options.rate).micros : 0),
              });
              await tx.put(ctx.tenantId, requests, {
                ...record,
                status: 'settled',
                actual,
                settledAt: new Date().toISOString(),
              });
            });
          },
        },
      });
      try {
        return await client.generate({
          tenantId: ctx.tenantId,
          model: input.model,
          prompt: input.prompt,
          maxOutputTokens: input.maxOutputTokens,
        });
      } catch (error) {
        if (error instanceof RequestError) throw error;
        throw new RequestError(
          'Generation failed or outcome is ambiguous; reservation retained when applicable.',
          502,
        );
      }
    },
  };
}

export function configuredConsoleAI(store: Store, env = process.env) {
  const key = env.SAPLINGS_CONSOLE_AI_API_KEY;
  const models = env.SAPLINGS_CONSOLE_AI_MODELS;
  const limit = env.SAPLINGS_CONSOLE_AI_MONTHLY_TOKENS;
  if (!key && !models && !limit) return undefined;
  if (!key || !models || !limit) throw Error('All console AI settings are required.');
  const rateCurrency=env.SAPLINGS_CONSOLE_AI_RATE_CURRENCY;
  const inputRate=env.SAPLINGS_CONSOLE_AI_INPUT_MICROS_PER_MILLION;
  const outputRate=env.SAPLINGS_CONSOLE_AI_OUTPUT_MICROS_PER_MILLION;
  const hasRate=rateCurrency!==undefined||inputRate!==undefined||outputRate!==undefined;
  if(hasRate&&(!rateCurrency||!inputRate||!outputRate||!/^\d+$/.test(inputRate)||!/^\d+$/.test(outputRate)))throw Error('Incomplete AI rate card');
  const rate=hasRate?{currency:rateCurrency!,inputMicrosPerMillion:Number(inputRate),outputMicrosPerMillion:Number(outputRate)}:undefined;
  return consoleAI(store, {
    ...(rate&&{rate}),
    provider: createOpenAIProvider({ apiKey: () => key, maxResponseBytes: 131072 }),
    providerId: 'openai',
    models: models.split(',').map((model) => model.trim()),
    monthlyTokens: Number(limit),
  });
}
