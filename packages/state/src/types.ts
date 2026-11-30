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

export interface Store<T> {
  getState(): T;
  setState(next: T | ((previous: T) => T)): void;
  subscribe(listener: () => void): () => void;
}
export interface StateChannel {
  publish(message: string): void;
  subscribe(listener: (message: string) => void): () => void;
}
