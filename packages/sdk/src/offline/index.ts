export interface OfflineOperation<T> {
  id: string;
  payload: T;
}

export interface OfflineStore<T> {
  /** Return operations in insertion order, scoped to one authenticated account. */
  list(): Promise<readonly OfflineOperation<T>[]>;
  /** Atomically add a unique ID; duplicate IDs must reject. */
  add(operation: OfflineOperation<T>): Promise<void>;
  remove(id: string): Promise<void>;
  runExclusive?<R>(operation: () => Promise<R>, signal?: AbortSignal): Promise<R>;
}

export interface FlushResult {
  delivered: number;
  stopped: 'empty' | 'failed' | 'aborted';
  error?: unknown;
}

/** In-memory adapter for ephemeral queues and tests. Not durable across reloads. */
export function createMemoryOfflineStore<T>(maxPending = 1000): OfflineStore<T> {
  if (!Number.isSafeInteger(maxPending) || maxPending < 1) throw new Error('Invalid pending limit');
  const operations = new Map<string, OfflineOperation<T>>();
  return {
    async list() {
      return [...operations.values()].map((operation) => structuredClone(operation));
    },
    async add(operation) {
      if (operations.has(operation.id)) throw new Error('Duplicate operation ID');
      if (operations.size >= maxPending) throw new Error('Offline queue full');
      operations.set(operation.id, structuredClone(operation));
    },
    async remove(id) {
      operations.delete(id);
    },
  };
}

/** Ordered at-least-once replay. The server must deduplicate by operation ID. */
export function createOfflineQueue<T>(
  store: OfflineStore<T>,
  deliver: (operation: OfflineOperation<T>, signal?: AbortSignal) => Promise<void>,
) {
  let running: Promise<FlushResult> | undefined;
  let sequence = 0,
    run = 0,
    attempted = 0,
    acknowledged = 0,
    failures = 0,
    conflicts = 0;
  const ordinals = new Map<string, number>();
  type Outcome = 'attempt' | 'acknowledged' | 'failed' | 'conflict' | 'aborted';
  const events: { run: number; sequence: number; outcome: Outcome }[] = [];
  const increment = (n: number) => Math.min(Number.MAX_SAFE_INTEGER, n + 1);
  function record(id: string, outcome: Outcome) {
    if (!ordinals.has(id)) {
      if (ordinals.size >= 10000) ordinals.delete(ordinals.keys().next().value!);
      sequence = increment(sequence);
      ordinals.set(id, sequence);
    }
    events.push({ run, sequence: ordinals.get(id)!, outcome });
    if (events.length > 50) events.shift();
  }
  async function replay(signal?: AbortSignal): Promise<FlushResult> {
    let delivered = 0;
    run = increment(run);
    try {
      for (const operation of await store.list()) {
        if (signal?.aborted) return { delivered, stopped: 'aborted' };
        attempted = increment(attempted);
        record(operation.id, 'attempt');
        try {
          await deliver(operation, signal);
          // Acknowledged operations are removed even if cancellation races with delivery.
          await store.remove(operation.id);
          acknowledged = increment(acknowledged);
          record(operation.id, 'acknowledged');
          ordinals.delete(operation.id);
          delivered++;
        } catch (error) {
          if (signal?.aborted) record(operation.id, 'aborted');
          else {
            failures = increment(failures);
            const conflict =
              typeof error === 'object' &&
              error !== null &&
              'status' in error &&
              error.status === 409;
            if (conflict) conflicts = increment(conflicts);
            record(operation.id, conflict ? 'conflict' : 'failed');
          }
          throw error;
        }
      }
      return { delivered, stopped: signal?.aborted ? 'aborted' : 'empty' };
    } catch (error) {
      return { delivered, stopped: signal?.aborted ? 'aborted' : 'failed', error };
    }
  }
  return {
    /** Local queue-instance telemetry only; no payload, operation ID or error text is exposed. */
    async diagnostics() {
      return {
        pending: (await store.list()).length,
        running: Boolean(running),
        runs: run,
        attempted,
        acknowledged,
        failures,
        conflicts,
        events: events.map((e) => ({ ...e })),
      };
    },
    async enqueue(operation: OfflineOperation<T>) {
      if (typeof operation.id !== 'string' || !operation.id.trim() || operation.id.length > 256)
        throw new Error('Invalid operation ID');
      await store.add(operation);
    },
    flush(signal?: AbortSignal): Promise<FlushResult> {
      if (running) return running;
      running = (
        store.runExclusive
          ? store
              .runExclusive(() => replay(signal), signal)
              .catch((error) => ({
                delivered: 0,
                stopped: signal?.aborted ? ('aborted' as const) : ('failed' as const),
                error,
              }))
          : replay(signal)
      ).finally(() => {
        running = undefined;
      });
      return running;
    },
  };
}

export { createIndexedDbOfflineStore } from './indexeddb.js';
export type { IndexedDbOfflineStore } from './indexeddb.js';

export { createSecureOfflineStore, type AsyncSecureStorage } from './secure-store.js';
