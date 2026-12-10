/** Shared synchronous store core; adapters choose update and listener semantics. */
export function createStoreEngine<T>(initial: T, snapshotListeners = true) {
  let state = initial;
  const listeners = new Set<(next: T, previous: T) => void>();
  return {
    getState: () => state,
    replace(next: T) {
      if (Object.is(next, state)) return;
      const previous = state;
      state = next;
      if (snapshotListeners) {
        for (const listener of [...listeners]) listener(state, previous);
      } else {
        listeners.forEach((listener) => listener(state, previous));
      }
    },
    subscribe(listener: (next: T, previous: T) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    destroy() { listeners.clear(); },
  };
}
