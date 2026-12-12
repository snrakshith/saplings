import type { ActorContext, Store } from '../types.js';
import { atomic, scope, text, hash } from '../runtime/primitives.js';
export interface CostRecord {
  id: string;
  tenantId: string;
  projectId: string;
  service: string;
  environment: string;
  currency: string;
  amountMinor: number;
  start: string;
  end: string;
  source: string;
}
export interface Budget {
  tenantId: string;
  currency: string;
  limitMinor: number;
}
function currencyCode(value: string) {
  if (!/^[A-Z]{3}$/.test(value)) throw new Error('Invalid currency');
}
function amount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid amount');
}
/** Provisional cost accounting, not invoicing. Trusted server host must authorize operations. */
export class CostLedger {
  constructor(private readonly store: Store) {}
  async record(ctx: ActorContext, input: Omit<CostRecord, 'tenantId'>) {
    scope(ctx);
    amount(input.amountMinor);
    currencyCode(input.currency);
    for (const v of [input.id, input.projectId, input.service, input.environment, input.source])
      text(v, 'cost metadata', 200);
    const start = Date.parse(input.start),
      end = Date.parse(input.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end)
      throw new Error('Invalid cost interval');
    const row = { ...input, tenantId: ctx.tenantId };
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const previous = await tx.get<CostRecord>(ctx.tenantId, 'finops-costs', row.id);
      if (previous) {
        const fields: (keyof CostRecord)[] = [
          'id',
          'tenantId',
          'projectId',
          'service',
          'environment',
          'currency',
          'amountMinor',
          'start',
          'end',
          'source',
        ];
        if (fields.some((k) => previous[k] !== row[k])) throw new Error('Conflicting cost event');
        return false;
      }
      await tx.put(ctx.tenantId, 'finops-costs', row);
      return true;
    });
  }
  async setBudget(ctx: ActorContext, input: Omit<Budget, 'tenantId'>) {
    scope(ctx);
    amount(input.limitMinor);
    currencyCode(input.currency);
    await this.store.put(ctx.tenantId, 'finops-budgets', {
      ...input,
      tenantId: ctx.tenantId,
      id: input.currency,
    });
  }
  async summary(ctx: ActorContext, currency: string) {
    scope(ctx);
    currencyCode(currency);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const rows = (await tx.list<CostRecord>(ctx.tenantId, 'finops-costs')).filter(
        (r) => r.currency === currency,
      );
      const actualMinor = rows.reduce((total, row) => total + row.amountMinor, 0);
      amount(actualMinor);
      const limitMinor = (await tx.get<Budget>(ctx.tenantId, 'finops-budgets', currency))
        ?.limitMinor;
      return {
        tenantId: ctx.tenantId,
        currency,
        actualMinor,
        limitMinor,
        exceeded: limitMinor !== undefined && actualMinor > limitMinor,
        provisional: true as const,
      };
    });
  }
}

export interface CostProvider {
  id: string;
  read(
    ctx: ActorContext,
    cursor?: string,
    signal?: AbortSignal,
  ): Promise<{ items: readonly Omit<CostRecord, 'tenantId' | 'source'>[]; next?: string }>;
}
/** Replay-safe provider page ingestion. Provider must return stable source IDs and authorized tenant costs. */
export async function ingestCostPage(
  store: Store,
  ctx: ActorContext,
  provider: CostProvider,
  authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  cursor?: string,
  signal?: AbortSignal,
) {
  scope(ctx);
  await authorize(ctx, 'finops:write');
  text(provider.id, 'provider', 100);
  const page = await provider.read(ctx, cursor, signal);
  signal?.throwIfAborted();
  if (!Array.isArray(page.items) || page.items.length > 500) throw Error('Invalid cost page');
  return atomic(store, ctx.tenantId, async (tx) => {
    const ledger = new CostLedger(tx);
    let recorded = 0;
    for (const item of page.items) {
      if (
        await ledger.record(ctx, {
          ...item,
          id: JSON.stringify([provider.id, item.id]),
          source: provider.id,
        })
      )
        recorded++;
    }
    return { recorded, next: page.next };
  });
}

/** Narrow AWS Cost Explorer aggregate-client boundary (inject credentials and SDK client in the host).
 * Import only finalized nonnegative USD daily costs; refunds/adjustments need separate reconciliation.
 */
export interface CostExplorerClient {
  getCostAndUsage(
    input: {
      TimePeriod: { Start: string; End: string };
      Granularity: 'DAILY';
      Metrics: string[];
      GroupBy: { Type: 'DIMENSION'; Key: 'SERVICE' }[];
      Filter: { Tags: { Key: string; Values: string[] } };
      NextPageToken?: string;
    },
    options?: { abortSignal?: AbortSignal },
  ): Promise<{
    NextPageToken?: string;
    ResultsByTime?: {
      TimePeriod?: { Start?: string; End?: string };
      Estimated?: boolean;
      Groups?: { Keys?: string[]; Metrics?: Record<string, { Amount?: string; Unit?: string }> }[];
    }[];
  }>;
}
export function createAwsCostProvider(
  client: CostExplorerClient,
  binding: {
    tenantId: string;
    projectId: string;
    environment: string;
    tagKey: string;
    tagValue: string;
    start: string;
    end: string;
  },
): CostProvider {
  const fixed = { ...binding };
  for (const v of [
    fixed.tenantId,
    fixed.projectId,
    fixed.environment,
    fixed.tagKey,
    fixed.tagValue,
  ])
    text(v, 'cost binding', 200);
  const date = (v: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v;
  if (
    !date(fixed.start) ||
    !date(fixed.end) ||
    fixed.start >= fixed.end ||
    fixed.end > new Date().toISOString().slice(0, 10)
  )
    throw Error('Invalid finalized cost window');
  const minor = (v: string) => {
    if (!/^\d{1,18}(?:\.\d{1,20})?$/.test(v)) throw Error('Unsupported cost amount');
    const [whole, frac = ''] = v.split('.');
    const cents =
      BigInt(whole) * 100n +
      BigInt((frac + '00').slice(0, 2)) +
      (Number(frac[2] ?? 0) >= 5 ? 1n : 0n);
    const n = Number(cents);
    amount(n);
    return n;
  };
  return {
    id: 'aws-cost-explorer',
    async read(ctx, cursor, signal) {
      scope(ctx);
      if (ctx.tenantId !== fixed.tenantId) throw Error('Cost provider tenant mismatch');
      signal?.throwIfAborted();
      const response = await client.getCostAndUsage(
        {
          TimePeriod: { Start: fixed.start, End: fixed.end },
          Granularity: 'DAILY',
          Metrics: ['UnblendedCost'],
          GroupBy: [{ Type: 'DIMENSION', Key: 'SERVICE' }],
          Filter: { Tags: { Key: fixed.tagKey, Values: [fixed.tagValue] } },
          ...(cursor ? { NextPageToken: cursor } : {}),
        },
        { abortSignal: signal },
      );
      signal?.throwIfAborted();
      const items: Omit<CostRecord, 'tenantId' | 'source'>[] = [];
      for (const day of response.ResultsByTime ?? []) {
        const start = day.TimePeriod?.Start,
          end = day.TimePeriod?.End;
        if (
          day.Estimated !== false ||
          !start ||
          !end ||
          !date(start) ||
          !date(end) ||
          start < fixed.start ||
          end > fixed.end ||
          end <= start
        )
          throw Error('Unfinalized or invalid cost period');
        for (const group of day.Groups ?? []) {
          const service = text(group.Keys?.[0], 'AWS service', 200),
            metric = group.Metrics?.UnblendedCost;
          if (metric?.Unit !== 'USD' || typeof metric.Amount !== 'string')
            throw Error('Unsupported cost currency or amount');
          const id = JSON.stringify([
            fixed.projectId,
            fixed.environment,
            fixed.tagKey,
            fixed.tagValue,
            start,
            end,
            service,
          ]);
          // Source identity must be stable across overlapping import windows.
          items.push({
            id: hash(id),
            projectId: fixed.projectId,
            service,
            environment: fixed.environment,
            currency: 'USD',
            amountMinor: minor(metric.Amount),
            start,
            end,
          });
        }
      }
      if (items.length > 500) throw Error('Cost page exceeds import limit; narrow the window');
      return { items, next: response.NextPageToken };
    },
  };
}
