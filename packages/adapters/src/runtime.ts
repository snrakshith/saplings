/** Host-owned readiness and bounded provider operations. Never retry ambiguous effects. */
export type AdapterFailure = 'timeout' | 'overloaded' | 'unavailable' | 'closed';
export class AdapterError extends Error {
  constructor(readonly code: AdapterFailure) {
    super('Adapter operation ' + code);
    this.name = 'AdapterError';
  }
}
export interface AdapterRuntimeOptions {
  health: (signal: AbortSignal) => Promise<void>;
  timeoutMs?: number;
  maxConcurrent?: number;
  close?: () => Promise<void>;
}
export function createAdapterRuntime(options: AdapterRuntimeOptions) {
  const timeoutMs = options.timeoutMs ?? 10000;
  const maxConcurrent = options.maxConcurrent ?? 16;
  if (
    typeof options.health !== 'function' ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120000 ||
    !Number.isSafeInteger(maxConcurrent) ||
    maxConcurrent < 1 ||
    maxConcurrent > 1024
  )
    throw new Error('Invalid adapter runtime settings');
  let closed = false;
  let closing: Promise<void> | undefined;
  const pending = new Set<Promise<unknown>>();
  async function run<T>(work: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal) {
    if (closed) throw new AdapterError('closed');
    if (pending.size >= maxConcurrent) throw new AdapterError('overloaded');
    if (signal?.aborted) throw new AdapterError('timeout');
    const deadline = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    const operation = Promise.resolve().then(() => work(combined));
    pending.add(operation);
    void operation.then(
      () => pending.delete(operation),
      () => pending.delete(operation),
    );
    let abort!: () => void;
    const timeout = new Promise<never>((_, reject) => {
      abort = () => reject(new AdapterError('timeout'));
      combined.addEventListener('abort', abort, { once: true });
      if (combined.aborted) abort();
    });
    try {
      return await Promise.race([operation, timeout]);
    } catch {
      throw new AdapterError(combined.aborted ? 'timeout' : 'unavailable');
    } finally {
      combined.removeEventListener('abort', abort);
    }
  }
  return {
    run,
    async health() {
      try {
        await run(options.health);
        return { ready: true as const };
      } catch (error) {
        return { ready: false as const, reason: (error as AdapterError).code };
      }
    },
    get active() {
      return pending.size;
    },
    close() {
      closed = true;
      closing ??= Promise.allSettled([...pending]).then(async () => {
        await options.close?.();
      });
      return closing;
    },
  };
}
