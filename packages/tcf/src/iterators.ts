/** Java-style bidirectional iterator over a snapshot of a list. */
export interface ListIterator<T> extends Iterator<T> {
  hasPrevious(): boolean;
  previous(): IteratorResult<T>;
  hasNext(): boolean;
  nextIndex(): number;
  previousIndex(): number;
}
export class ArrayListIterator<T> implements ListIterator<T> {
  private cursor = 0;
  constructor(private readonly values: readonly T[], startIndex = 0) {
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex > values.length) {
      throw new RangeError(`Iterator index out of bounds: ${startIndex}`);
    }
    this.cursor = startIndex;
  }
  hasNext(): boolean { return this.cursor < this.values.length; }
  hasPrevious(): boolean { return this.cursor > 0; }
  next(): IteratorResult<T> {
    if (!this.hasNext()) return { done: true, value: undefined };
    return { done: false, value: this.values[this.cursor++]! };
  }
  previous(): IteratorResult<T> {
    if (!this.hasPrevious()) return { done: true, value: undefined };
    return { done: false, value: this.values[--this.cursor]! };
  }
  nextIndex(): number { return this.cursor; }
  previousIndex(): number { return this.cursor - 1; }
  [Symbol.iterator](): ListIterator<T> { return this; }
}
