import type { Comparator } from './index.js';

/** Lazy, single-use pipeline over an iterable source. */
export class CollectionStream<T> implements Iterable<T> {
  private consumed = false;
  constructor(private readonly source: Iterable<T>) {}
  private iterate(): IterableIterator<T> {
    if (this.consumed) throw new Error('Stream has already been consumed');
    this.consumed = true;
    return (function* (source: Iterable<T>) {
      yield* source;
    })(this.source);
  }
  [Symbol.iterator](): Iterator<T> {
    return this.iterate();
  }
  map<U>(fn: (value: T, index: number) => U): CollectionStream<U> {
    const source = this.iterate();
    return new CollectionStream(
      (function* () {
        let i = 0;
        for (const value of source) yield fn(value, i++);
      })(),
    );
  }
  filter(predicate: (value: T, index: number) => boolean): CollectionStream<T> {
    const source = this.iterate();
    return new CollectionStream(
      (function* () {
        let i = 0;
        for (const value of source) if (predicate(value, i++)) yield value;
      })(),
    );
  }
  flatMap<U>(fn: (value: T, index: number) => Iterable<U>): CollectionStream<U> {
    const source = this.iterate();
    return new CollectionStream(
      (function* () {
        let i = 0;
        for (const value of source) yield* fn(value, i++);
      })(),
    );
  }
  distinct<K = T>(keySelector: (value: T) => K = (v) => v as unknown as K): CollectionStream<T> {
    const source = this.iterate();
    return new CollectionStream(
      (function* () {
        const seen = new Set<K>();
        for (const value of source) {
          const key = keySelector(value);
          if (!seen.has(key)) {
            seen.add(key);
            yield value;
          }
        }
      })(),
    );
  }
  sorted(compare?: Comparator<T>): CollectionStream<T> {
    const source = this.iterate();
    return new CollectionStream(Array.from(source).sort(compare));
  }
  take(count: number): CollectionStream<T> {
    if (!Number.isInteger(count) || count < 0)
      throw new RangeError('take count must be a non-negative integer');
    const source = this.iterate();
    return new CollectionStream(
      (function* () {
        let n = 0;
        for (const value of source) {
          if (n++ >= count) break;
          yield value;
        }
      })(),
    );
  }
  skip(count: number): CollectionStream<T> {
    if (!Number.isInteger(count) || count < 0)
      throw new RangeError('skip count must be a non-negative integer');
    const source = this.iterate();
    return new CollectionStream(
      (function* () {
        let n = 0;
        for (const value of source) if (n++ >= count) yield value;
      })(),
    );
  }
  forEach(fn: (value: T, index: number) => void): void {
    let i = 0;
    for (const value of this.iterate()) fn(value, i++);
  }
  reduce<U>(fn: (accumulator: U, value: T, index: number) => U, initial: U): U {
    let result = initial,
      i = 0;
    for (const value of this.iterate()) result = fn(result, value, i++);
    return result;
  }
  findFirst(predicate: (value: T) => boolean = () => true): T | undefined {
    for (const value of this.iterate()) if (predicate(value)) return value;
    return undefined;
  }
  anyMatch(predicate: (value: T) => boolean): boolean {
    for (const value of this.iterate()) if (predicate(value)) return true;
    return false;
  }
  allMatch(predicate: (value: T) => boolean): boolean {
    for (const value of this.iterate()) if (!predicate(value)) return false;
    return true;
  }
  count(): number {
    let n = 0;
    for (const _ of this.iterate()) n++;
    return n;
  }
  toArray(): T[] {
    return Array.from(this.iterate());
  }
  toSet(): Set<T> {
    return new Set(this.iterate());
  }
  toMap<K, V>(keySelector: (value: T) => K, valueSelector: (value: T) => V): Map<K, V> {
    const result = new Map<K, V>();
    for (const value of this.iterate()) result.set(keySelector(value), valueSelector(value));
    return result;
  }
  partition(predicate: (value: T) => boolean): [T[], T[]] {
    const yes: T[] = [];
    const no: T[] = [];
    for (const value of this.iterate()) (predicate(value) ? yes : no).push(value);
    return [yes, no];
  }
  joining(separator = '', prefix = '', suffix = ''): string {
    return prefix + Array.from(this.iterate(), (value) => String(value)).join(separator) + suffix;
  }
  min(compare: Comparator<T>): T | undefined {
    let found = false;
    let result: T | undefined;
    for (const value of this.iterate())
      if (!found || compare(value, result as T) < 0) {
        found = true;
        result = value;
      }
    return result;
  }
  max(compare: Comparator<T>): T | undefined {
    let found = false;
    let result: T | undefined;
    for (const value of this.iterate())
      if (!found || compare(value, result as T) > 0) {
        found = true;
        result = value;
      }
    return result;
  }
  groupBy<K>(keySelector: (value: T) => K): Map<K, T[]> {
    const groups = new Map<K, T[]>();
    for (const value of this.iterate()) {
      const key = keySelector(value);
      const group = groups.get(key) ?? [];
      group.push(value);
      groups.set(key, group);
    }
    return groups;
  }
}
export const stream = <T>(source: Iterable<T>): CollectionStream<T> => new CollectionStream(source);
