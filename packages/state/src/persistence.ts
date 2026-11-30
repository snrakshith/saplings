import type { Store } from './store.js';
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface PersistOptions<T> {
  storage: StorageAdapter;
  key: string;
  /** Validate and migrate parsed untrusted data before using it. */
  parse: (value: unknown) => T;
  onError?: (error: unknown) => void;
}
/** Explicit hydration avoids accessing browser globals during server rendering. */
export function persistStore<T>(store: Store<T>, options: PersistOptions<T>) {
  function hydrate(): boolean {
    try {
      const raw = options.storage.getItem(options.key);
      if (raw === null) return false;
      store.setState(options.parse(JSON.parse(raw)));
      return true;
    } catch (error) {
      options.onError?.(error);
      return false;
    }
  }
  const unsubscribe = store.subscribe(() => {
    try {
      options.storage.setItem(options.key, JSON.stringify(store.getState()));
    } catch (error) {
      options.onError?.(error);
    }
  });
  return { hydrate, dispose: unsubscribe };
}

/** Consume external updates from an application-owned channel (for example, a storage event). */
export function syncExternalState<T>(
  store: Store<T>,
  subscribe: (listener: (serialized: string) => void) => () => void,
  parse: (value: unknown) => T,
  onError?: (error: unknown) => void,
) {
  return subscribe((serialized) => {
    try {
      const value = parse(JSON.parse(serialized));
      store.setState(value);
    } catch (error) {
      onError?.(error);
    }
  });
}
