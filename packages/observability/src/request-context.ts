import { AsyncLocalStorage } from 'node:async_hooks';

/** Application-owned correlation metadata. Never use this as an authorization source. */
export function createRequestContext<T extends object>() {
  const storage = new AsyncLocalStorage<Readonly<T>>();
  return {
    run<R>(value: T, work: () => R): R {
      return storage.run(Object.freeze({ ...value }), work);
    },
    get(): Readonly<T> | undefined {
      return storage.getStore();
    },
  };
}
