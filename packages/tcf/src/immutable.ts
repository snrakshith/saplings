/** Immutable collection wrappers take defensive snapshots of their inputs. */
export class ImmutableList<T> implements Iterable<T> {
  private readonly items: readonly T[];
  constructor(values: Iterable<T> = []) {
    this.items = Object.freeze(Array.from(values));
  }
  get size(): number {
    return this.items.length;
  }
  get isEmpty(): boolean {
    return this.size === 0;
  }
  get(index: number): T {
    if (!Number.isInteger(index) || index < 0 || index >= this.size)
      throw new RangeError(`Index out of bounds: ${index}`);
    return this.items[index]!;
  }
  contains(value: T): boolean {
    return this.items.includes(value);
  }
  indexOf(value: T): number {
    return this.items.indexOf(value);
  }
  toArray(): T[] {
    return [...this.items];
  }
  [Symbol.iterator](): Iterator<T> {
    return this.items[Symbol.iterator]();
  }
}
export class ImmutableSet<T> implements Iterable<T> {
  private readonly values: ReadonlySet<T>;
  constructor(values: Iterable<T> = []) {
    this.values = new Set(values);
  }
  get size(): number {
    return this.values.size;
  }
  get isEmpty(): boolean {
    return this.size === 0;
  }
  has(value: T): boolean {
    return this.values.has(value);
  }
  contains(value: T): boolean {
    return this.has(value);
  }
  toArray(): T[] {
    return [...this.values];
  }
  [Symbol.iterator](): Iterator<T> {
    return this.values[Symbol.iterator]();
  }
}
export class ImmutableMap<K, V> implements Iterable<[K, V]> {
  private readonly values: ReadonlyMap<K, V>;
  constructor(entries: Iterable<readonly [K, V]> = []) {
    this.values = new Map(entries);
  }
  get size(): number {
    return this.values.size;
  }
  get isEmpty(): boolean {
    return this.size === 0;
  }
  get(key: K): V | undefined {
    return this.values.get(key);
  }
  has(key: K): boolean {
    return this.values.has(key);
  }
  containsKey(key: K): boolean {
    return this.has(key);
  }
  keys(): IterableIterator<K> {
    return this.values.keys();
  }
  valueIterator(): IterableIterator<V> {
    return this.values.values();
  }
  entries(): IterableIterator<[K, V]> {
    return this.values.entries();
  }
  toArray(): [K, V][] {
    return [...this.values];
  }
  [Symbol.iterator](): Iterator<[K, V]> {
    return this.values[Symbol.iterator]();
  }
}
