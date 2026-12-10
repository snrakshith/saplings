/** Shared synchronous store core; adapters preserve notification and update contracts. */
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
        // The replacement store's listener API intentionally receives no arguments.
        for (const listener of [...listeners]) (listener as () => void)();
      } else {
        listeners.forEach((listener) => listener(state, previous));
      }
    },
    subscribe(listener: (next: T, previous: T) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      listeners.clear();
    },
  };
}
