/** Pure commercial plan policy. BillingService remains the persistence and metering owner. */
export type SubscriptionState = 'trial' | 'active' | 'grace' | 'suspended' | 'canceled';
export interface PlanEntitlementPolicy {
  capabilities: Readonly<Record<string, boolean>>;
  quotas: Readonly<Record<string, number>>;
}
export function evaluatePlanEntitlement(
  plan: PlanEntitlementPolicy | undefined,
  state: SubscriptionState | undefined,
  capability: string,
) {
  const allowed =
    !!plan &&
    !!state &&
    ['trial', 'active', 'grace'].includes(state) &&
    Object.hasOwn(plan.capabilities, capability) &&
    plan.capabilities[capability] === true;
  return {
    allowed,
    reason: !state
      ? 'no-subscription'
      : !plan
        ? 'missing-plan'
        : allowed
          ? 'allowed'
          : 'plan-policy',
  };
}
export function evaluatePlanQuota(
  plan: PlanEntitlementPolicy | undefined,
  metric: string,
  used: number,
) {
  if (!Number.isSafeInteger(used) || used < 0) throw new Error('Invalid usage');
  const max = plan && Object.hasOwn(plan.quotas, metric) ? plan.quotas[metric] : 0;
  if (!Number.isSafeInteger(max) || max < 0) throw new Error('Invalid quota');
  return { used, max, remaining: Math.max(0, max - used), allowed: used < max };
}
