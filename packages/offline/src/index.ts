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
  async function replay(signal?: AbortSignal): Promise<FlushResult> {
    let delivered = 0;
    try {
      for (const operation of await store.list()) {
        if (signal?.aborted) return { delivered, stopped: 'aborted' };
        await deliver(operation, signal);
        // Acknowledged operations are removed even if cancellation races with delivery.
        await store.remove(operation.id);
        delivered++;
      }
      return { delivered, stopped: signal?.aborted ? 'aborted' : 'empty' };
    } catch (error) {
      return { delivered, stopped: signal?.aborted ? 'aborted' : 'failed', error };
    }
  }
  return {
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
