import type { Comparator } from './index.js';
export const naturalOrder =
  <T>(): Comparator<T> =>
  (a, b) => {
    if (a === b) return 0;
    if (a == null) return -1;
    if (b == null) return 1;
    if ((a as unknown as number) < (b as unknown as number)) return -1;
    if ((a as unknown as number) > (b as unknown as number)) return 1;
    return 0;
  };
export const reverseOrder =
  <T>(compare: Comparator<T> = naturalOrder<T>()): Comparator<T> =>
  (a, b) =>
    compare(b, a);
export const comparing =
  <T, U>(selector: (value: T) => U, compare: Comparator<U> = naturalOrder<U>()): Comparator<T> =>
  (a, b) =>
    compare(selector(a), selector(b));
export const thenComparing =
  <T>(first: Comparator<T>, second: Comparator<T>): Comparator<T> =>
  (a, b) =>
    first(a, b) || second(a, b);
export const nullsFirst =
  <T>(compare: Comparator<T>): Comparator<T | null | undefined> =>
  (a, b) =>
    a == null ? (b == null ? 0 : -1) : b == null ? 1 : compare(a, b);
export const nullsLast =
  <T>(compare: Comparator<T>): Comparator<T | null | undefined> =>
  (a, b) =>
    a == null ? (b == null ? 0 : 1) : b == null ? -1 : compare(a, b);
