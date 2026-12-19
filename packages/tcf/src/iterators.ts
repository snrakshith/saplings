/** Mutable, fail-fast Java-style list iterator. Mutations are delegated to its backing list. */
export interface ListIterator<T> extends Iterator<T> {
  hasNext(): boolean;
  hasPrevious(): boolean;
  previous(): IteratorResult<T>;
  nextIndex(): number;
  previousIndex(): number;
  add(value: T): void;
  set(value: T): void;
  remove(): void;
}
export class MutableListIterator<T> implements ListIterator<T> {
  private cursor: number;
  private lastReturned = -1;
  private expectedVersion: number;
  constructor(
    private readonly adapter: {
      size(): number;
      version(): number;
      get(index: number): T;
      add(index: number, value: T): void;
      set(index: number, value: T): T;
      remove(index: number): T;
    },
    startIndex = 0,
  ) {
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex > adapter.size())
      throw new RangeError(`Iterator index out of bounds: ${startIndex}`);
    this.cursor = startIndex;
    this.expectedVersion = adapter.version();
  }
  private check(): void {
    if (this.expectedVersion !== this.adapter.version())
      throw new Error('Concurrent modification detected');
  }
  private changed(): void {
    this.expectedVersion = this.adapter.version();
  }
  hasNext(): boolean {
    this.check();
    return this.cursor < this.adapter.size();
  }
  hasPrevious(): boolean {
    this.check();
    return this.cursor > 0;
  }
  next(): IteratorResult<T> {
    this.check();
    if (!this.hasNext()) return { done: true, value: undefined };
    this.lastReturned = this.cursor;
    return { done: false, value: this.adapter.get(this.cursor++) };
  }
  previous(): IteratorResult<T> {
    this.check();
    if (!this.hasPrevious()) return { done: true, value: undefined };
    this.lastReturned = --this.cursor;
    return { done: false, value: this.adapter.get(this.cursor) };
  }
  nextIndex(): number {
    this.check();
    return this.cursor;
  }
  previousIndex(): number {
    this.check();
    return this.cursor - 1;
  }
  add(value: T): void {
    this.check();
    this.adapter.add(this.cursor++, value);
    this.lastReturned = -1;
    this.changed();
  }
  set(value: T): void {
    this.check();
    if (this.lastReturned < 0) throw new Error('set requires a preceding next() or previous()');
    this.adapter.set(this.lastReturned, value);
    this.changed();
  }
  remove(): void {
    this.check();
    if (this.lastReturned < 0) throw new Error('remove requires a preceding next() or previous()');
    this.adapter.remove(this.lastReturned);
    if (this.lastReturned < this.cursor) this.cursor--;
    this.lastReturned = -1;
    this.changed();
  }
  [Symbol.iterator](): ListIterator<T> {
    return this;
  }
}
/** Java-style bidirectional iterator over a snapshot of a list. */
export interface SnapshotListIterator<T> extends Iterator<T> {
  hasPrevious(): boolean;
  previous(): IteratorResult<T>;
  hasNext(): boolean;
  nextIndex(): number;
  previousIndex(): number;
}
export class ArrayListIterator<T> implements SnapshotListIterator<T> {
  private cursor = 0;
  constructor(
    private readonly values: readonly T[],
    startIndex = 0,
  ) {
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex > values.length) {
      throw new RangeError(`Iterator index out of bounds: ${startIndex}`);
    }
    this.cursor = startIndex;
  }
  hasNext(): boolean {
    return this.cursor < this.values.length;
  }
  hasPrevious(): boolean {
    return this.cursor > 0;
  }
  next(): IteratorResult<T> {
    if (!this.hasNext()) return { done: true, value: undefined };
    return { done: false, value: this.values[this.cursor++]! };
  }
  previous(): IteratorResult<T> {
    if (!this.hasPrevious()) return { done: true, value: undefined };
    return { done: false, value: this.values[--this.cursor]! };
  }
  nextIndex(): number {
    return this.cursor;
  }
  previousIndex(): number {
    return this.cursor - 1;
  }
  [Symbol.iterator](): SnapshotListIterator<T> {
    return this;
  }
}
