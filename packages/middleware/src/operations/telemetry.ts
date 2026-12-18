import type { PolicyEvent } from '../reliability/budget.js';

/** Structural subset of the existing Observability/OpenTelemetry meter. */
export interface PolicyMeter {
  createCounter(
    name: string,
    options?: { description?: string },
  ): { add(value: number, attributes: Record<string, string>): void };
  createHistogram(
    name: string,
    options?: { unit?: string },
  ): { record(value: number, attributes: Record<string, string>): void };
}
/** Fixed operation allowlist; unknown names collapse to 'other', never tenant/request IDs or errors. */
export function createPolicyTelemetry(meter: PolicyMeter, operations: readonly string[]) {
  if (operations.length > 128 || operations.some((op) => !/^[a-z][a-z0-9._-]{0,63}$/.test(op)))
    throw new TypeError('Invalid telemetry operations');
  const allowed = new Set(operations);
  const counter = meter.createCounter('middleware.policy.requests');
  const duration = meter.createHistogram('middleware.policy.duration', { unit: 's' });
  return (event: PolicyEvent) => {
    const attrs = {
      operation: allowed.has(event.operation) ? event.operation : 'other',
      outcome: ['success', 'error', 'timeout', 'cancelled'].includes(event.outcome)
        ? event.outcome
        : 'error',
    };
    try {
      counter.add(1, attrs);
    } catch {}
    try {
      if (Number.isFinite(event.durationMs) && event.durationMs >= 0)
        duration.record(event.durationMs / 1000, attrs);
    } catch {}
  };
}
