import type { Store } from './store.js';

export interface AsyncStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/** Explicit hydration; serialized writes; never overwrite unreadable persisted state. */
export function persistAsyncStore<T>(
  store: Store<T>,
  options: {
    storage: AsyncStorageAdapter;
    key: string;
    parse: (value: unknown) => T;
    onError?: (error: unknown) => void;
  },
) {
  let revision = 0;
  let disposed = false;
  let hydrating = false;
  let enabled = false;
  let pending: Promise<void> = Promise.resolve();
  let loading: Promise<boolean> | undefined;
  const unsubscribe = store.subscribe(() => {
    if (hydrating || disposed) return;
    revision++;
    if (!enabled) return;
    try {
      const value = JSON.stringify(store.getState());
      pending = pending
        .then(() => options.storage.setItem(options.key, value))
        .catch((error) => options.onError?.(error));
    } catch (error) {
      options.onError?.(error);
    }
  });
  async function hydrate(): Promise<boolean> {
    if (disposed) return false;
    if (loading) return loading;
    if (enabled) return true;
    const started = revision;
    loading = (async () => {
      try {
        const raw = await options.storage.getItem(options.key);
        if (disposed || revision !== started) return false;
        if (raw !== null) {
          const value = options.parse(JSON.parse(raw));
          hydrating = true;
          try {
            store.setState(value);
          } finally {
            hydrating = false;
          }
        }
        enabled = true;
        return raw !== null;
      } catch (error) {
        options.onError?.(error);
        return false;
      }
    })();
    try {
      return await loading;
    } finally {
      loading = undefined;
    }
  }
  return {
    hydrate,
    flush: () => pending,
    dispose() {
      disposed = true;
      unsubscribe();
    },
  };
}
