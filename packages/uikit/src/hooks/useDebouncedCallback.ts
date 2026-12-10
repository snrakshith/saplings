import { useDebouncedCallback as useStandardDebouncedCallback } from '@saplings/hooks';

/** Preserve the original callable API while sharing the debounce implementation. */
export function useDebouncedCallback<A extends unknown[]>(callback: (...args: A) => void, delay = 300) {
  const { run, cancel, flush } = useStandardDebouncedCallback(callback, delay);
  return Object.assign(run, { cancel, flush });
}
