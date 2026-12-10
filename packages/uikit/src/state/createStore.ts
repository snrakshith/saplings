import { createStoreEngine } from './store-engine.js';

export type StoreListener<T> = (state: T, previousState: T) => void;
export interface StoreApi<T> {
  getState(): T;
  setState(update: Partial<T> | T | ((state: T) => Partial<T> | T)): void;
  subscribe(listener: StoreListener<T>): () => void;
  destroy(): void;
}

export function createStore<T extends object>(initialState: T): StoreApi<T> {
  const engine = createStoreEngine(initialState, false);
  return {
    getState: engine.getState,
    setState(update) {
      const current = engine.getState();
      const next = typeof update === 'function' ? (update as (s: T) => Partial<T> | T)(current) : update;
      engine.replace({ ...engine.getState(), ...next });
    },
    subscribe: engine.subscribe,
    destroy: engine.destroy,
  };
}
