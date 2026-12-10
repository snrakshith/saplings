import type { Store } from './store.js';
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
