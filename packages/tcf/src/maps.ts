/** One key can map to multiple unique values. */
export class MultiMap<K, V> implements Iterable<[K, V]> {
  private readonly data = new Map<K, Set<V>>();
  get size(): number {
    let count = 0;
    for (const values of this.data.values()) count += values.size;
    return count;
  }
  get keySize(): number {
    return this.data.size;
  }
  add(key: K, value: V): boolean {
    let values = this.data.get(key);
    if (!values) {
      values = new Set<V>();
      this.data.set(key, values);
    }
    const before = values.size;
    values.add(value);
    return values.size !== before;
  }
  get(key: K): V[] {
    return [...(this.data.get(key) ?? [])];
  }
  has(key: K, value?: V): boolean {
    return value === undefined ? this.data.has(key) : (this.data.get(key)?.has(value) ?? false);
  }
  delete(key: K, value?: V): boolean {
    if (value === undefined) return this.data.delete(key);
    const values = this.data.get(key);
    if (!values || !values.delete(value)) return false;
    if (!values.size) this.data.delete(key);
    return true;
  }
  keys(): K[] {
    return [...this.data.keys()];
  }
  entries(): [K, V][] {
    const result: [K, V][] = [];
    for (const [key, values] of this.data) for (const value of values) result.push([key, value]);
    return result;
  }
  clear(): void {
    this.data.clear();
  }
  *[Symbol.iterator](): Iterator<[K, V]> {
    yield* this.entries();
  }
}

/** Two-way map enforcing unique values as well as unique keys. */
export class BiMap<K, V> implements Iterable<[K, V]> {
  private readonly forward = new Map<K, V>();
  private readonly reverse = new Map<V, K>();
  get size(): number {
    return this.forward.size;
  }
  set(key: K, value: V): this {
    const owner = this.reverse.get(value);
    if (this.reverse.has(value) && !Object.is(owner, key))
      throw new Error('BiMap value already belongs to another key');
    if (this.forward.has(key)) this.reverse.delete(this.forward.get(key)!);
    this.forward.set(key, value);
    this.reverse.set(value, key);
    return this;
  }
  get(key: K): V | undefined {
    return this.forward.get(key);
  }
  getKey(value: V): K | undefined {
    return this.reverse.get(value);
  }
  has(key: K): boolean {
    return this.forward.has(key);
  }
  hasValue(value: V): boolean {
    return this.reverse.has(value);
  }
  delete(key: K): boolean {
    if (!this.forward.has(key)) return false;
    this.reverse.delete(this.forward.get(key)!);
    this.forward.delete(key);
    return true;
  }
  deleteValue(value: V): boolean {
    const key = this.reverse.get(value);
    if (key === undefined && !this.reverse.has(value)) return false;
    return this.delete(key as K);
  }
  clear(): void {
    this.forward.clear();
    this.reverse.clear();
  }
  entries(): [K, V][] {
    return [...this.forward];
  }
  [Symbol.iterator](): Iterator<[K, V]> {
    return this.forward[Symbol.iterator]();
  }
}
