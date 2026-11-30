import { SaplingError } from '../types.js';
import type { ActorContext, JsonRecord, Store } from '../types.js';
import { atomic, hash, now, integer, text, fail } from './primitives.js';
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}
export async function retry<T>(
  fn: (attempt: number) => Promise<T>,
  options: {
    attempts?: number;
    baseMs?: number;
    maxMs?: number;
    retryable: (e: unknown) => boolean;
  },
) {
  const attempts = integer(options.attempts ?? 3, 'attempts', 1, 10);
  for (let i = 1; ; i++) {
    try {
      return await fn(i);
    } catch (e) {
      if (i >= attempts || !options.retryable(e)) throw e;
      await sleep(
        Math.random() * Math.min(options.maxMs ?? 10000, (options.baseMs ?? 100) * 2 ** (i - 1)),
      );
    }
  }
}
export async function timeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms = 5000): Promise<T> {
  integer(ms, 'timeout', 1, 300000);
  const c = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => fn(c.signal)),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          c.abort();
          reject(new SaplingError('TIMEOUT', 'Operation timed out', 504));
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export class Bulkhead {
  private active = 0;
  constructor(readonly capacity = 20) {
    integer(capacity, 'capacity', 1, 100000);
  }
  async run<T>(fn: () => Promise<T>) {
    if (this.active >= this.capacity) throw new SaplingError('OVERLOADED', 'Bulkhead full', 503);
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
    }
  }
}
export class CircuitBreaker {
  private failures = 0;
  private until = 0;
  private probe = false;
  private generation = 0;
  constructor(
    private threshold = 5,
    private cooldown = 30000,
  ) {
    integer(threshold, 'threshold', 1);
    integer(cooldown, 'cooldown', 1);
  }
  async run<T>(fn: () => Promise<T>) {
    if (this.until > Date.now() || this.probe)
      throw new SaplingError('CIRCUIT_OPEN', 'Dependency unavailable', 503);
    const isProbe = this.until !== 0;
    if (isProbe) this.probe = true;
    const generation = this.generation;
    try {
      const result = await fn();
      if (generation === this.generation) {
        this.failures = 0;
        this.until = 0;
        if (isProbe) this.generation++;
      }
      return result;
    } catch (e) {
      if (generation === this.generation) {
        if (isProbe || ++this.failures >= this.threshold) {
          this.until = Date.now() + this.cooldown;
          this.generation++;
        }
      }
      throw e;
    } finally {
      if (isProbe) this.probe = false;
    }
  }
}
/** Only for local database effects: remote side effects require an outbox and provider idempotency. */
export async function idempotent<T>(
  store: Store,
  ctx: ActorContext,
  key: string,
  input: JsonRecord,
  fn: (tx: Store) => Promise<T>,
) {
  return atomic(store, ctx.tenantId, async (tx) => {
    const id = hash(`${ctx.actorId}:${text(key, 'key', 200)}`);
    const canonical = (v: unknown): unknown =>
      Array.isArray(v)
        ? v.map(canonical)
        : v && typeof v === 'object'
          ? Object.fromEntries(
              Object.entries(v)
                .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                .map(([k, x]) => [k, canonical(x)]),
            )
          : v;
    const fingerprint = hash(JSON.stringify(canonical(input)));
    const old = await tx.get<{ id: string; fingerprint: string; result: T }>(
      ctx.tenantId,
      'idempotency',
      id,
    );
    if (old) {
      if (old.fingerprint !== fingerprint)
        return fail('Idempotency key reused for different input', 'CONFLICT', 409);
      return old.result;
    }
    const result = await fn(tx);
    await tx.put(ctx.tenantId, 'idempotency', { id, fingerprint, result, at: now() });
    return result;
  });
}
export class Lifecycle {
  private closing = false;
  private tasks = new Set<() => Promise<void>>();
  private completion?: Promise<PromiseSettledResult<void>[]>;
  register(close: () => Promise<void>) {
    if (this.closing) throw new Error('Already closing');
    this.tasks.add(close);
    return () => this.tasks.delete(close);
  }
  get ready() {
    return !this.closing;
  }
  close(): Promise<PromiseSettledResult<void>[]> {
    if (this.completion) return this.completion;
    this.closing = true;
    const tasks = [...this.tasks];
    this.tasks.clear();
    this.completion = Promise.allSettled(tasks.map((fn) => Promise.resolve().then(fn)));
    return this.completion;
  }
}
export { RequestMetrics as Metrics } from '@saplings/observability';
