import { evaluatePlanQuota } from './entitlement-policy.js';
import { activateDuePlanMapping } from './commerce.js';
import type { Row } from '../runtime/primitives.js';
import { atomic, hash, text, now, scope, requireActiveTenant } from '../runtime/primitives.js';
import { randomUUID } from 'node:crypto';
import type { ActorContext, Store } from '../types.js';
import { SaplingError } from '../types.js';
import { AccessService } from '../kingsman/saas-access.js';
import { AuditService } from '../audit/audit.js';
interface Usage {
  id: string;
  quantity: number;
  period: string;
  updatedAt: string;
}
interface Entitlement {
  id: string;
  enabled: boolean;
  expiresAt?: string;
  revision?: number;
}
function nextEntitlementRevision(current: Entitlement | undefined): number {
  const revision = current?.revision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER)
    throw new SaplingError('CONFLICT', 'Invalid or exhausted entitlement revision', 409);
  return revision + 1;
}
interface Quota {
  id: string;
  limit: number;
  period: string;
  updatedAt: string;
  revision?: number;
}

/** Existing stored quotas without a revision start at revision zero. */
function quotaRevision(row: Quota | undefined): number | null {
  return row ? (row.revision ?? 0) : null;
}
function nextQuotaRevision(row: Quota | undefined): number {
  const revision = (quotaRevision(row) ?? 0) + 1;
  if (!Number.isSafeInteger(revision) || revision < 1)
    throw new SaplingError('CONFLICT', 'Invalid quota revision', 409);
  return revision;
}
function usageKey(period: string, metric: string): string {
  text(period, 'period', 100);
  text(metric, 'metric', 100);
  if (period.includes(':')) throw new SaplingError('INVALID_INPUT', 'Invalid billing period');
  return period + ':' + metric;
}
export class BillingService {
  constructor(
    private store: Store,
    private access: AccessService,
    private audit: AuditService,
  ) {}
  async setQuota(ctx: ActorContext, metric: string, limit: number, period = 'monthly') {
    await this.access.requireService(ctx, 'billing:write');
    if (!Number.isSafeInteger(limit) || limit < 0)
      throw new SaplingError('BAD_QUOTA', 'Quota must be a nonnegative safe integer');
    const id = usageKey(period, metric);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const current = await tx.get<Quota>(ctx.tenantId, 'quotas', id);
      const row = { id, limit, period, updatedAt: now(), revision: nextQuotaRevision(current) };
      await tx.put(ctx.tenantId, 'quotas', row);
      await this.audit.record(
        ctx,
        'quota.updated',
        'quotas',
        row.id,
        { limit, revision: row.revision },
        tx,
      );
      return row;
    });
  }
  /** Compare-and-set the limit and, when supplied, the monotonic revision in one transaction. */
  async updateQuota(
    ctx: ActorContext,
    metric: string,
    period: string,
    expected: number | null,
    limit: number,
    expectedRevision?: number | null,
  ) {
    await this.access.requireService(ctx, 'billing:write');
    if (
      !Number.isSafeInteger(limit) ||
      limit < 0 ||
      (expected !== null && (!Number.isSafeInteger(expected) || expected < 0)) ||
      (expectedRevision !== undefined &&
        expectedRevision !== null &&
        (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))
    )
      throw new SaplingError('BAD_QUOTA', 'Invalid quota limit');
    const id = usageKey(period, metric);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const current = await tx.get<Quota>(ctx.tenantId, 'quotas', id);
      if (
        (current?.limit ?? null) !== expected ||
        (expectedRevision !== undefined && quotaRevision(current) !== expectedRevision)
      )
        throw new SaplingError('CONFLICT', 'Quota changed; reload before editing', 409);
      const row = { id, limit, period, updatedAt: now(), revision: nextQuotaRevision(current) };
      await tx.put(ctx.tenantId, 'quotas', row);
      await this.audit.record(
        ctx,
        'quota.updated',
        'quotas',
        id,
        { limit, revision: row.revision },
        tx,
      );
      return row;
    });
  }

  /** Paginated union of usage counters and explicit quotas, including zero usage. */
  async usageSummary(ctx: ActorContext, after?: string) {
    await this.access.requireService(ctx, 'billing:read');
    if (after !== undefined) text(after, 'cursor', 512);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      if (!tx.page) throw new SaplingError('CONFIG_REQUIRED', 'Cursor pagination unavailable', 503);
      const [usagePage, quotaPage] = await Promise.all([
        tx.page<Usage>(ctx.tenantId, 'usage', 50, after),
        tx.page<Quota>(ctx.tenantId, 'quotas', 50, after),
      ]);
      const ids = [
        ...new Set([
          ...usagePage.items.map((row) => row.id),
          ...quotaPage.items.map((row) => row.id),
        ]),
      ].sort();
      const selected = ids.slice(0, 50);
      const items = await Promise.all(
        selected.map(async (id) => {
          const [usage, quota] = await Promise.all([
            tx.get<Usage>(ctx.tenantId, 'usage', id),
            tx.get<Quota>(ctx.tenantId, 'quotas', id),
          ]);
          const quantity = usage?.quantity ?? 0;
          return {
            id,
            period: usage?.period ?? quota?.period ?? id.slice(0, id.indexOf(':')),
            quantity,
            limit: quota?.limit ?? null,
            remaining: quota ? Math.max(0, quota.limit - quantity) : null,
            overage: quota ? Math.max(0, quantity - quota.limit) : null,
          };
        }),
      );
      return {
        items,
        next: ids.length > 50 || usagePage.next || quotaPage.next ? selected.at(-1) : undefined,
      };
    });
  }

  /** Initialize a default without overwriting a concurrently configured quota. */
  async ensureQuota(ctx: ActorContext, metric: string, limit: number, period = 'monthly') {
    await this.access.requireService(ctx, 'billing:write');
    if (!Number.isSafeInteger(limit) || limit < 0)
      throw new SaplingError('BAD_QUOTA', 'Quota must be a nonnegative safe integer');
    const id = usageKey(period, metric);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const existing = await tx.get<Quota>(ctx.tenantId, 'quotas', id);
      if (existing) return existing;
      const row = { id, limit, period, updatedAt: now(), revision: 1 };
      await tx.put(ctx.tenantId, 'quotas', row);
      await this.audit.record(
        ctx,
        'quota.updated',
        'quotas',
        id,
        { limit, revision: row.revision },
        tx,
      );
      return row;
    });
  }
  async getUsage(ctx: ActorContext, metric: string, period = 'monthly') {
    await this.access.requireService(ctx, 'billing:read');
    const id = usageKey(period, metric);
    const [usage, quota] = await Promise.all([
      this.store.get<Usage>(ctx.tenantId, 'usage', id),
      this.store.get<Quota>(ctx.tenantId, 'quotas', id),
    ]);
    return {
      metric,
      period,
      quantity: usage?.quantity ?? 0,
      limit: quota?.limit ?? null,
      remaining: quota ? Math.max(0, quota.limit - (usage?.quantity ?? 0)) : null,
    };
  }
  /** Transactional usage increment; production requires a durable serialized store. */
  async meter(
    ctx: ActorContext,
    metric: string,
    quantity = 1,
    period = 'monthly',
    eventId?: string,
  ) {
    await this.access.requireService(ctx, 'billing:meter');
    if (!Number.isSafeInteger(quantity) || quantity <= 0)
      throw new SaplingError('BAD_USAGE', 'Meter increments must be positive safe integers');
    if (eventId !== undefined) text(eventId, 'event ID', 200);
    return atomic(this.store, ctx.tenantId, (tx) =>
      this.meterInTransaction(tx, ctx, metric, quantity, period, eventId),
    );
  }

  /** All-or-nothing metering for bounded batches with mandatory replay identifiers. */
  async meterSubscription(
    ctx: ActorContext,
    subscriptionId: string,
    metric: string,
    quantity: number,
    eventId: string,
    period = 'monthly',
  ) {
    scope(ctx);
    await this.access.requireService(ctx, 'billing:meter');
    text(subscriptionId, 'subscription', 200);
    text(eventId, 'event ID', 200);
    if (!Number.isSafeInteger(quantity) || quantity < 1)
      throw new SaplingError('BAD_USAGE', 'Invalid usage increment');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const sub = await tx.get<Row>(ctx.tenantId, 'subscriptions', subscriptionId);
      if (
        !sub ||
        !['active', 'trialing'].includes(String(sub.status)) ||
        (sub.status === 'trialing' &&
          (!Number.isFinite(Date.parse(String(sub.trialEndsAt))) ||
            Date.parse(String(sub.trialEndsAt)) <= Date.now()))
      )
        throw new SaplingError('FORBIDDEN', 'Active subscription required', 403);
      const plan = await tx.get<Row>(ctx.tenantId, 'plans', text(sub.planId, 'plan', 200));
      if (!plan) throw new SaplingError('NOT_FOUND', 'Plan not found', 404);
      const quotas = plan.quotas;
      if (!quotas || typeof quotas !== 'object' || Array.isArray(quotas))
        throw new SaplingError('CONFIG_REQUIRED', 'Plan quotas required', 503);
      const limit = evaluatePlanQuota(
        { capabilities: {}, quotas: quotas as Record<string, number> },
        metric,
        0,
      ).max;
      return this.meterInTransaction(
        tx,
        ctx,
        metric,
        quantity,
        period,
        hash(JSON.stringify([subscriptionId, eventId])),
        limit,
      );
    });
  }
  async meterBatch(
    ctx: ActorContext,
    events: readonly {
      metric: string;
      quantity: number;
      period?: string;
      eventId: string;
    }[],
  ) {
    await this.access.requireService(ctx, 'billing:meter');
    if (!Array.isArray(events) || events.length < 1 || events.length > 100)
      throw new SaplingError('INVALID_INPUT', 'Expected 1–100 usage events');
    const validated = Array.from(events, (event) => {
      if (!event || typeof event !== 'object')
        throw new SaplingError('INVALID_INPUT', 'Invalid usage event');
      const { metric, quantity, eventId } = event;
      const period = event.period ?? 'monthly';
      usageKey(period, metric);
      text(eventId, 'event ID', 200);
      if (!Number.isSafeInteger(quantity) || quantity <= 0)
        throw new SaplingError('BAD_USAGE', 'Meter increments must be positive safe integers');
      return { metric, quantity, period, eventId };
    });
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const results = [];
      for (const event of validated)
        results.push(
          await this.meterInTransaction(
            tx,
            ctx,
            event.metric,
            event.quantity,
            event.period,
            event.eventId,
          ),
        );
      return results;
    });
  }

  private async meterInTransaction(
    tx: Store,
    ctx: ActorContext,
    metric: string,
    quantity: number,
    period: string,
    eventId?: string,
    planLimit?: number,
  ) {
    await requireActiveTenant(tx, ctx.tenantId);
    const id = usageKey(period, metric);
    const eventKey = eventId ? hash(JSON.stringify([metric, period, eventId])) : undefined;
    if (eventKey) {
      const old = await tx.get<{ quantity: number; increment: number; id: string }>(
        ctx.tenantId,
        'usage-events',
        eventKey,
      );
      if (old) {
        if (old.increment !== quantity)
          throw new SaplingError('CONFLICT', 'Conflicting usage event', 409);
        const quota = await tx.get<Quota>(ctx.tenantId, 'quotas', id);
        return {
          metric,
          period,
          quantity: old.quantity,
          limit:
            (planLimit === undefined
              ? quota?.limit
              : Math.min(planLimit, quota?.limit ?? planLimit)) ?? null,
          replayed: true,
        };
      }
    }
    const usage = await tx.get<Usage>(ctx.tenantId, 'usage', id);
    const quota = await tx.get<Quota>(ctx.tenantId, 'quotas', id);
    const next = (usage?.quantity ?? 0) + quantity;
    if (!Number.isSafeInteger(next)) throw new SaplingError('BAD_USAGE', 'Usage counter overflow');
    const effectiveLimit =
      planLimit === undefined ? quota?.limit : Math.min(planLimit, quota?.limit ?? planLimit);
    if (effectiveLimit !== undefined && next > effectiveLimit)
      throw new SaplingError('QUOTA_EXCEEDED', `Quota exceeded for ${metric}`, 429);
    await tx.put(ctx.tenantId, 'usage', {
      id,
      quantity: next,
      period,
      updatedAt: new Date().toISOString(),
    });
    if (eventKey)
      await tx.put(ctx.tenantId, 'usage-events', {
        id: eventKey,
        metric,
        period,
        eventId,
        increment: quantity,
        quantity: next,
        createdAt: now(),
      });
    await this.audit.record(ctx, 'usage.metered', 'usage', id, { quantity }, tx);
    return { metric, period, quantity: next, limit: effectiveLimit ?? null };
  }
  async createPlan(
    ctx: ActorContext,
    input: {
      name: string;
      priceMinor: number;
      currency: string;
      features: string[];
      quotas?: Record<string, number>;
    },
  ) {
    await this.access.requireService(ctx, 'plans:write');
    if (!Number.isSafeInteger(input.priceMinor) || input.priceMinor < 0)
      throw new SaplingError('BAD_PRICE', 'Invalid price');
    text(input.name, 'plan name', 200);
    if (typeof input.currency !== 'string' || !/^[A-Z]{3}$/.test(input.currency))
      throw new SaplingError('INVALID_INPUT', 'ISO currency code required');
    if (!Array.isArray(input.features) || input.features.length > 1000)
      throw new SaplingError('INVALID_INPUT', 'Invalid plan features');
    for (const feature of input.features) text(feature, 'feature', 200);
    const quotas = Object.fromEntries(
      Object.entries(input.quotas ?? {}).map(([metric, limit]) => {
        text(metric, 'metric', 100);
        if (!Number.isSafeInteger(limit) || limit < 0)
          throw new SaplingError('BAD_QUOTA', 'Invalid plan quota');
        return [metric, limit];
      }),
    );
    const plan = {
      id: randomUUID(),
      name: input.name,
      priceMinor: input.priceMinor,
      currency: input.currency,
      features: [...new Set(input.features)],
      ...(input.quotas === undefined ? {} : { quotas }),
      createdAt: new Date().toISOString(),
    };
    await this.store.put(ctx.tenantId, 'plans', plan);
    return plan;
  }
  /** Revision-fenced entitlement update; null expects absence, zero denotes legacy rows. */
  async updateEntitlement(
    ctx: ActorContext,
    feature: string,
    expectedRevision: number | null,
    enabled: boolean,
    expiresAt?: string,
  ) {
    await this.access.requireService(ctx, 'billing:write');
    if (
      expiresAt !== undefined &&
      (typeof expiresAt !== 'string' ||
        !Number.isFinite(Date.parse(expiresAt)) ||
        new Date(expiresAt).toISOString() !== expiresAt ||
        Date.parse(expiresAt) <= Date.now())
    )
      throw new SaplingError('INVALID_INPUT', 'Expiry must be a future UTC timestamp');
    text(feature, 'feature', 200);
    if (
      (expectedRevision !== null &&
        (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) ||
      typeof enabled !== 'boolean'
    )
      throw new SaplingError('INVALID_INPUT', 'Invalid entitlement revision or state');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const current = await tx.get<Entitlement>(ctx.tenantId, 'entitlements', feature);
      if ((current ? (current.revision ?? 0) : null) !== expectedRevision)
        throw new SaplingError('CONFLICT', 'Entitlement changed; reload before editing', 409);
      if (expiresAt !== undefined && Date.parse(expiresAt) <= Date.now())
        throw new SaplingError('INVALID_INPUT', 'Expiry has elapsed');
      const row = {
        id: feature,
        enabled,
        revision: nextEntitlementRevision(current),
        ...(expiresAt !== undefined && { expiresAt }),
      };
      await tx.put(ctx.tenantId, 'entitlements', row);
      await this.audit.record(
        ctx,
        'entitlement.changed',
        'entitlements',
        feature,
        {
          enabled,
          revision: row.revision,
          ...(expiresAt !== undefined && { expiresAt }),
        },
        tx,
      );
      return row;
    });
  }

  /** Explicit tenant override takes precedence; otherwise resolve the actual subscription plan. */
  async subscriptionEntitlement(ctx: ActorContext, subscriptionId: string, feature: string) {
    scope(ctx);
    await this.access.requireService(ctx, 'billing:read');
    text(subscriptionId, 'subscription', 200);
    text(feature, 'feature', 200);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const sub = await tx.get<Row>(ctx.tenantId, 'subscriptions', subscriptionId);
      if (!sub || !['active', 'trialing'].includes(String(sub.status)))
        return { allowed: false, reason: 'inactive-subscription' };
      if (
        sub.status === 'trialing' &&
        (typeof sub.trialEndsAt !== 'string' ||
          !Number.isFinite(Date.parse(sub.trialEndsAt)) ||
          Date.parse(sub.trialEndsAt) <= Date.now())
      )
        return { allowed: false, reason: 'expired-trial' };
      const override = await tx.get<Entitlement>(ctx.tenantId, 'entitlements', feature);
      if (
        override &&
        (override.expiresAt === undefined || Date.parse(override.expiresAt) > Date.now())
      )
        return { allowed: override.enabled, reason: 'explicit-override' };
      const planId = text(sub.planId, 'plan', 200);
      const raw = await tx.get<Row>(ctx.tenantId, 'plans', planId);
      if (!raw) return { allowed: false, reason: 'missing-plan' };
      const plan = await activateDuePlanMapping(tx, ctx, raw);
      return {
        allowed: Array.isArray(plan.features) && plan.features.includes(feature),
        reason: 'plan-policy',
      };
    });
  }
  async hasEntitlement(ctx: ActorContext, feature: string) {
    scope(ctx);
    text(feature, 'feature', 200);
    const ent = await this.store.get<{ id: string; enabled: boolean; expiresAt?: string }>(
      ctx.tenantId,
      'entitlements',
      feature,
    );
    return (
      ent?.enabled === true &&
      (ent.expiresAt === undefined || Date.parse(ent.expiresAt) > Date.now())
    );
  }
  async setEntitlement(ctx: ActorContext, feature: string, enabled: boolean) {
    await this.access.requireService(ctx, 'billing:write');
    text(feature, 'feature', 200);
    if (typeof enabled !== 'boolean')
      throw new SaplingError('INVALID_INPUT', 'Entitlement state must be boolean');
    await atomic(this.store, ctx.tenantId, async (tx) => {
      const current = await tx.get<Entitlement>(ctx.tenantId, 'entitlements', feature);
      const revision = nextEntitlementRevision(current);
      await tx.put(ctx.tenantId, 'entitlements', { id: feature, enabled, revision });
      await this.audit.record(
        ctx,
        'entitlement.changed',
        'entitlements',
        feature,
        { enabled, revision },
        tx,
      );
    });
  }
}
