import type { Store } from './types.js';
import { createStoreEngine } from './store-engine.js';
export type { Store } from './types.js';

export function createStore<T>(initial: T): Store<T> {
  const engine = createStoreEngine(initial);
  return {
    getState: engine.getState,
    setState(next) {
      engine.replace(typeof next === 'function' ? (next as (previous: T) => T)(engine.getState()) : next);
    },
    subscribe: engine.subscribe,
  };
}
