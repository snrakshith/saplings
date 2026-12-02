import { createHash } from 'node:crypto';
import {
  createGenerationClient,
  createOpenAIProvider,
  type GenerationProvider,
} from '@saplings/ai';
import type { ActorContext, Store } from '@saplings/sdk';
import { RequestError } from './auth.js';

type Budget = { id: string; reserved: number; used: number };
type Reservation = {
  id: string;
  period: string;
  tokens: number;
  status: 'reserved' | 'settled';
  actual?: number;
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
  },
) {
  const { monthlyTokens, provider } = options;
  const models = [...new Set(options.models)];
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
      return {
        models,
        period,
        limit: monthlyTokens,
        used: row.used,
        reserved: row.reserved,
        remaining: Math.max(0, monthlyTokens - row.used - row.reserved),
      };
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
      const client = createGenerationClient({
        provider,
        models,
        maxPromptBytes: 4096,
        maxOutputTokens: 1024,
        timeoutMs: 15000,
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
              if (row.used + row.reserved + tokens > monthlyTokens)
                throw new RequestError('Monthly token budget exceeded.', 409);
              await tx.put(tenant, budgetCollection, { ...row, reserved: row.reserved + tokens });
              await tx.put<Reservation>(tenant, requests, {
                id,
                period,
                tokens,
                status: 'reserved',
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
              });
              await tx.put(ctx.tenantId, requests, { ...record, status: 'settled', actual });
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
  return consoleAI(store, {
    provider: createOpenAIProvider({ apiKey: () => key, maxResponseBytes: 131072 }),
    models: models.split(',').map((model) => model.trim()),
    monthlyTokens: Number(limit),
  });
}
