import type { Request } from '../core/contracts.js';

export type PolicyOutcome = 'success' | 'error' | 'timeout' | 'cancelled';
export interface PolicyEvent {
  readonly operation: string;
  readonly outcome: PolicyOutcome;
  readonly durationMs: number;
}
export interface PolicyBudgetOptions {
  /** Hard wait bound (not a guarantee that the underlying provider stops). */
  timeoutMs?: number;
  /** Trusted low-cardinality instrumentation; never receives tokens, keys or errors. */
  onPolicyEvent?: (event: PolicyEvent) => void;
}
export class PolicyBudgetError extends Error {
  constructor(readonly outcome: 'timeout' | 'cancelled') {
    super(outcome === 'timeout' ? 'Policy deadline exceeded' : 'Policy cancelled');
  }
}
export function boundedInteger(value: number, maximum: number, name: string, minimum = 1) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new TypeError('Invalid ' + name);
  return value;
}
/** Snapshots policy options at middleware construction. No provider retries, even on timeout. */
export function policyBudget(options: PolicyBudgetOptions = {}, fallback = 5_000) {
  const timeout = boundedInteger(options.timeoutMs ?? fallback, 300_000, 'policy timeout');
  const observe = options.onPolicyEvent;
  if (observe !== undefined && typeof observe !== 'function')
    throw new TypeError('Invalid policy observer');
  return <T>(
    req: Pick<Request, 'saplingSignal'>,
    operation: string,
    work: (signal: AbortSignal) => T | Promise<T>,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const started = performance.now();
      const parent = req.saplingSignal;
      const controller = new AbortController();
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (outcome: PolicyOutcome, value: unknown) => {
        if (settled) return;
        if (
          outcome !== 'cancelled' &&
          outcome !== 'timeout' &&
          performance.now() - started >= timeout
        ) {
          outcome = 'timeout';
          value = new PolicyBudgetError('timeout');
        }
        settled = true;
        if (timer) clearTimeout(timer);
        parent?.removeEventListener('abort', cancelled);
        if (outcome === 'timeout' || outcome === 'cancelled') controller.abort(value);
        try {
          observe?.(Object.freeze({ operation, outcome, durationMs: performance.now() - started }));
        } catch {}
        if (outcome === 'success') resolve(value as T);
        else reject(value);
      };
      const cancelled = () => finish('cancelled', new PolicyBudgetError('cancelled'));
      if (parent?.aborted) return cancelled();
      parent?.addEventListener('abort', cancelled, { once: true });
      timer = setTimeout(() => finish('timeout', new PolicyBudgetError('timeout')), timeout);
      // The HTTP response remains alive while this bound is pending. Late rejections are observed.
      Promise.resolve()
        .then(() => {
          if (controller.signal.aborted) throw controller.signal.reason;
          return work(controller.signal);
        })
        .then(
          (value) => finish('success', value),
          (error) => finish('error', error),
        );
    });
}
