import type { AsyncStorageAdapter } from './async-persistence.js';

/** Single-writer JSON document repository. Publish changes only after durable storage succeeds. */
export function createAsyncDocumentStore<T>(options: {
  storage: AsyncStorageAdapter;
  key: string;
  seed: T;
  parse: (value: unknown) => T;
  maxLength?: number;
}) {
  const maxLength = options.maxLength ?? 262144;
  if (!options.key || !Number.isSafeInteger(maxLength) || maxLength < 1)
    throw new Error('Invalid document store configuration');
  let current: T | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  function serialize<R>(work: () => Promise<R>): Promise<R> {
    const next = tail.then(work);
    tail = next.catch(() => undefined);
    return next;
  }
  function decode(raw: string): T {
    if (raw.length > maxLength) throw new Error('Document too large');
    return options.parse(JSON.parse(raw));
  }
  function encode(value: T) {
    const raw = JSON.stringify(value);
    if (raw.length > maxLength) throw new Error('Document too large');
    return raw;
  }
  function publish(value: T) {
    current = value;
    for (const listener of listeners) listener();
    return value;
  }
  return {
    getSnapshot: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: () =>
      serialize(async () => {
        if (current !== undefined) return current;
        const raw = await options.storage.getItem(options.key);
        return publish(decode(raw === null ? encode(options.seed) : raw));
      }),
    update: (change: (value: T) => T) =>
      serialize(async () => {
        if (current === undefined) throw new Error('Load document before editing');
        const raw = encode(change(decode(encode(current))));
        const next = decode(raw);
        await options.storage.setItem(options.key, raw);
        return publish(next);
      }),
  };
}
