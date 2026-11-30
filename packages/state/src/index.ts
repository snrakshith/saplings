export interface Store<T> {
  getState(): T;
  setState(next: T | ((previous: T) => T)): void;
  subscribe(listener: () => void): () => void;
}
export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    setState(next) {
      const value = typeof next === 'function' ? (next as (previous: T) => T)(state) : next;
      if (Object.is(state, value)) return;
      state = value;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export function subscribeSelector<T, S>(
  store: Store<T>,
  select: (value: T) => S,
  listener: (value: S) => void,
  equal: (a: S, b: S) => boolean = Object.is,
) {
  let last = select(store.getState());
  return store.subscribe(() => {
    const next = select(store.getState());
    if (!equal(last, next)) {
      last = next;
      listener(next);
    }
  });
}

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
