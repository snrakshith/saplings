import { createHash } from 'node:crypto';
import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { verifiedPrincipal } from '../auth/principal.js';
import { policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import { singletonHeader } from '../security/headers.js';

/** Structural SDK ActorContext: constructed only from a verified principal. */
export interface PolicyActor {
  readonly tenantId: string;
  readonly actorId: string;
  readonly roles: string[];
  readonly permissions: string[];
  readonly impersonatorId?: string;
}
export interface EntitlementPort {
  hasEntitlement(ctx: PolicyActor, feature: string): Promise<boolean>;
}
export interface SubscriptionEntitlementPort {
  subscriptionEntitlement(
    ctx: PolicyActor,
    subscriptionId: string,
    feature: string,
  ): Promise<{ allowed: boolean }>;
}
export interface FeatureFlagPort {
  evaluate(
    ctx: PolicyActor,
    key: string,
    subjectId?: string,
  ): Promise<{ enabled: boolean; variant?: string }>;
}
const keyPattern = /^[A-Za-z0-9._:/-]{1,120}$/;
function key(value: string) {
  if (!keyPattern.test(value)) throw new TypeError('Invalid policy key');
  return value;
}
const actor = (req: Request): PolicyActor => {
  const p = verifiedPrincipal(req);
  return Object.freeze({
    tenantId: p.tenantId,
    actorId: p.userId,
    roles: [...p.roles],
    permissions: [...p.permissions],
    impersonatorId: p.impersonatorId,
  });
};
const guard = (
  code: string,
  check: (ctx: PolicyActor, req: Request, signal: AbortSignal) => Promise<boolean>,
  options: PolicyBudgetOptions,
): Middleware => {
  const run = policyBudget(options);
  return async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const ctx = actor(req);
      let permitted: boolean;
      try {
        permitted = await run(req, code, (signal) => check(ctx, req, signal));
      } catch (error) {
        const reason = (error as { code?: unknown } | undefined)?.code;
        if (reason === 'FORBIDDEN' || reason === 'TENANT_FROZEN')
          throw new HttpError('FORBIDDEN', 'Access denied', 403);
        throw new HttpError('COMMERCIAL_POLICY_UNAVAILABLE', 'Commercial policy unavailable', 503);
      }
      if (permitted !== true) throw new HttpError(code, 'Access denied', 403);
    } catch (error) {
      if (!res.destroyed && !res.writableEnded) next(error);
      return;
    }
    if (!res.destroyed && !res.writableEnded) next();
  };
};
export function requireEntitlement(
  port: EntitlementPort,
  feature: string,
  options: PolicyBudgetOptions = {},
) {
  key(feature);
  return guard('ENTITLEMENT_REQUIRED', (ctx) => port.hasEntitlement(ctx, feature), options);
}
export function requireSubscriptionEntitlement(
  port: SubscriptionEntitlementPort,
  feature: string,
  resolveSubscription: (
    ctx: PolicyActor,
    req: Request,
    signal: AbortSignal,
  ) => Promise<string | undefined>,
  options: PolicyBudgetOptions = {},
) {
  key(feature);
  return guard(
    'ENTITLEMENT_REQUIRED',
    async (ctx, req, signal) => {
      const subscription = await resolveSubscription(ctx, req, signal);
      return (
        subscription !== undefined &&
        (await port.subscriptionEntitlement(ctx, subscription, feature)).allowed === true
      );
    },
    options,
  );
}
export function requireFeatureFlag(
  port: FeatureFlagPort,
  flag: string,
  options: PolicyBudgetOptions = {},
) {
  key(flag);
  return guard(
    'FEATURE_DISABLED',
    async (ctx) => (await port.evaluate(ctx, flag, ctx.actorId)).enabled === true,
    options,
  );
}

export interface MeterReceipt {
  readonly metric: string;
  readonly period: string;
  readonly quantity: number;
  readonly limit: number | null;
  readonly replayed?: boolean;
}
export interface MeterPort {
  meter(
    ctx: PolicyActor,
    metric: string,
    quantity: number,
    period: string,
    eventId: string,
  ): Promise<MeterReceipt>;
}
export interface SubscriptionMeterPort {
  meterSubscription(
    ctx: PolicyActor,
    subscription: string,
    metric: string,
    quantity: number,
    eventId: string,
    period: string,
  ): Promise<MeterReceipt>;
}
export interface MeterOptions extends PolicyBudgetOptions {
  operation: string;
  metric: string;
  quantity?: number;
  period?: string;
}
const receipts = new WeakMap<Request, MeterReceipt>();
export const getMeterReceipt = (req: Request) => receipts.get(req);
type Debit = (
  ctx: PolicyActor,
  req: Request,
  metric: string,
  quantity: number,
  period: string,
  event: string,
  signal: AbortSignal,
) => Promise<MeterReceipt>;
function admission(debit: Debit, options: MeterOptions): Middleware {
  const operation = key(options.operation),
    metric = key(options.metric),
    period = key(options.period ?? 'monthly');
  const quantity = options.quantity ?? 1;
  if (!Number.isSafeInteger(quantity) || quantity < 1)
    throw new TypeError('Invalid metering quantity');
  const run = policyBudget(options);
  return async (req, res, next) => {
    receipts.delete(req);
    res.setHeader('Cache-Control', 'no-store');
    try {
      const ctx = actor(req);
      const id = singletonHeader(req, 'idempotency-key');
      if (!id || !/^[A-Za-z0-9._:-]{1,128}$/.test(id))
        throw new HttpError('IDEMPOTENCY_KEY_REQUIRED', 'Valid idempotency key required', 400);
      // SDK atomically checks the quota and event receipt; never use a check-then-increment or retry an ambiguous debit.
      const event = createHash('sha256')
        .update(JSON.stringify([ctx.tenantId, ctx.actorId, operation, id]))
        .digest('hex');
      let receipt: MeterReceipt;
      try {
        receipt = await run(req, 'meter-admission', (signal) =>
          debit(ctx, req, metric, quantity, period, event, signal),
        );
      } catch (error) {
        const code = (error as { code?: unknown } | undefined)?.code;
        if (code === 'QUOTA_EXCEEDED') throw new HttpError('QUOTA_EXCEEDED', 'Quota exceeded', 429);
        if (code === 'CONFLICT') throw new HttpError('CONFLICT', 'Conflicting metering event', 409);
        if (code === 'FORBIDDEN' || code === 'TENANT_FROZEN')
          throw new HttpError('FORBIDDEN', 'Access denied', 403);
        throw new HttpError('METER_UNAVAILABLE', 'Metering unavailable', 503);
      }
      if (
        !receipt ||
        receipt.metric !== metric ||
        receipt.period !== period ||
        !Number.isSafeInteger(receipt.quantity) ||
        receipt.quantity < quantity ||
        (receipt.limit !== null && (!Number.isSafeInteger(receipt.limit) || receipt.limit < 0))
      )
        throw new HttpError('METER_UNAVAILABLE', 'Metering unavailable', 503);
      receipts.set(
        req,
        Object.freeze({
          metric,
          period,
          quantity: receipt.quantity,
          limit: receipt.limit,
          replayed: receipt.replayed === true,
        }),
      );
    } catch (error) {
      if (!res.destroyed && !res.writableEnded) next(error);
      return;
    }
    if (!res.destroyed && !res.writableEnded) next();
  };
}
/** Explicit billable admission, not a general response observer. Writes still require domain idempotency. */
export function meterQuota(port: MeterPort, options: MeterOptions) {
  return admission(
    (ctx, _req, metric, quantity, period, event) =>
      port.meter(ctx, metric, quantity, period, event),
    options,
  );
}
export function meterSubscriptionQuota(
  port: SubscriptionMeterPort,
  resolveSubscription: (
    ctx: PolicyActor,
    req: Request,
    signal: AbortSignal,
  ) => Promise<string | undefined>,
  options: MeterOptions,
) {
  return admission(async (ctx, req, metric, quantity, period, event, signal) => {
    const subscription = await resolveSubscription(ctx, req, signal);
    if (!subscription) throw new HttpError('FORBIDDEN', 'Access denied', 403);
    if (signal.aborted) throw signal.reason;
    return port.meterSubscription(ctx, subscription, metric, quantity, event, period);
  }, options);
}
