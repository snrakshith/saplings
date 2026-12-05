import type { OfflineOperation, OfflineStore } from './index.js';

export interface AsyncSecureStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

const queues = new WeakMap<AsyncSecureStorage, Map<string, Promise<unknown>>>();

/** Storage must itself provide encryption; this adapter only manages bounded JSON records. */
export function createSecureOfflineStore<T>(options: {
  storage: AsyncSecureStorage;
  key: string;
  validatePayload: (value: unknown) => value is T;
  maxPending?: number;
  maxEncodedLength?: number;
}): OfflineStore<T> & { clear(): Promise<void> } {
  const { storage, key, validatePayload, maxPending = 5, maxEncodedLength = 1500 } = options;
  if (
    !key ||
    !Number.isSafeInteger(maxPending) ||
    maxPending < 1 ||
    !Number.isSafeInteger(maxEncodedLength) ||
    maxEncodedLength < 1
  )
    throw new Error('Invalid secure queue configuration');

  const chains = queues.get(storage) ?? new Map<string, Promise<unknown>>();
  queues.set(storage, chains);
  function serialize<R>(operation: () => Promise<R>): Promise<R> {
    const next = (chains.get(key) ?? Promise.resolve()).then(operation);
    const settled = next.catch(() => undefined);
    chains.set(key, settled);
    void settled.then(() => {
      if (chains.get(key) === settled) chains.delete(key);
    });
    return next;
  }
  function valid(value: unknown): value is OfflineOperation<T> {
    if (!value || typeof value !== 'object') return false;
    const row = value as Partial<OfflineOperation<unknown>>;
    return (
      typeof row.id === 'string' &&
      /^[A-Za-z0-9_-]{1,128}$/.test(row.id) &&
      validatePayload(row.payload)
    );
  }
  async function read(): Promise<OfflineOperation<T>[]> {
    const stored = await storage.getItemAsync(key);
    if (stored === null) return [];
    if (encodeURIComponent(stored).length > maxEncodedLength)
      throw new Error('Stored queue exceeds capacity');
    const rows: unknown = JSON.parse(stored);
    if (
      !Array.isArray(rows) ||
      rows.length > maxPending ||
      !rows.every(valid) ||
      new Set(rows.map((row) => row.id)).size !== rows.length
    )
      throw new Error('Stored queue is invalid');
    return rows;
  }
  async function write(rows: OfflineOperation<T>[]) {
    if (!rows.length) return storage.deleteItemAsync(key);
    const value = JSON.stringify(rows);
    if (rows.length > maxPending || encodeURIComponent(value).length > maxEncodedLength)
      throw new Error('Secure queue full');
    await storage.setItemAsync(key, value);
  }
  return {
    list: () => serialize(read),
    add: (operation) =>
      serialize(async () => {
        if (!valid(operation)) throw new Error('Invalid operation');
        const rows = await read();
        if (rows.some((row) => row.id === operation.id)) throw new Error('Duplicate operation');
        await write([...rows, operation]);
      }),
    remove: (id) => serialize(async () => write((await read()).filter((row) => row.id !== id))),
    clear: () => serialize(() => storage.deleteItemAsync(key)),
  };
}
