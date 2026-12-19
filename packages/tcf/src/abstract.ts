import type {
  DequeCollection,
  IterableCollection,
  List,
  MapCollection,
  SetCollection,
} from './contracts.js';

/** Reusable skeletal implementation for collection types. */
export abstract class AbstractCollection<T> implements IterableCollection<T> {
  abstract readonly size: number;
  get isEmpty(): boolean {
    return this.size === 0;
  }
  abstract contains(value: T): boolean;
  abstract clear(): void;
  abstract toArray(): T[];
  abstract [Symbol.iterator](): Iterator<T>;
  addAll(values: Iterable<T>): boolean {
    let changed = false;
    for (const value of values) changed = this.add(value) || changed;
    return changed;
  }
  abstract add(value: T): boolean;
  containsAll(values: Iterable<T>): boolean {
    for (const value of values) if (!this.contains(value)) return false;
    return true;
  }
  removeAll(values: Iterable<T>): boolean {
    const removals = Array.from(values);
    let changed = false;
    for (const value of removals) changed = this.remove(value) || changed;
    return changed;
  }
  abstract remove(value: T): boolean;
  retainAll(values: Iterable<T>): boolean {
    const keep = new Set(values);
    let changed = false;
    for (const value of this.toArray())
      if (!keep.has(value)) changed = this.remove(value) || changed;
    return changed;
  }
}

/** Skeletal indexed-list implementation; subclasses supply storage primitives. */
export abstract class AbstractList<T> extends AbstractCollection<T> implements List<T> {
  abstract get(index: number): T;
  abstract set(index: number, value: T): T;
  abstract addAt(index: number, value: T): void;
  abstract removeAt(index: number): T;
  abstract indexOf(value: T): number;
  add(value: T): boolean {
    this.addAt(this.size, value);
    return true;
  }
  remove(value: T): boolean {
    const index = this.indexOf(value);
    if (index < 0) return false;
    this.removeAt(index);
    return true;
  }
  contains(value: T): boolean {
    return this.indexOf(value) >= 0;
  }
}

/** Skeletal set implementation with uniqueness supplied by concrete storage. */
export abstract class AbstractSet<T> extends AbstractCollection<T> implements SetCollection<T> {
  abstract add(value: T): boolean;
  abstract delete(value: T): boolean;
  remove(value: T): boolean {
    return this.delete(value);
  }
  contains(value: T): boolean {
    return this.has(value);
  }
  abstract has(value: T): boolean;
}

/** Skeletal map implementation for key/value stores. */
export abstract class AbstractMap<K, V> implements MapCollection<K, V> {
  abstract readonly size: number;
  get isEmpty(): boolean {
    return this.size === 0;
  }
  abstract get(key: K): V | undefined;
  abstract set(key: K, value: V): unknown;
  abstract has(key: K): boolean;
  abstract delete(key: K): boolean;
  abstract clear(): void;
  abstract [Symbol.iterator](): Iterator<[K, V]>;
  containsKey(key: K): boolean {
    return this.has(key);
  }
  getOrDefault(key: K, fallback: V): V {
    return this.has(key) ? this.get(key)! : fallback;
  }
  forEach(callback: (value: V, key: K) => void): void {
    for (const [key, value] of this) callback(value, key);
  }
}

/** Queue/deque contracts are available for concrete queue families. */
export type AbstractDequeContract<T> = DequeCollection<T>;
