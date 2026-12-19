/** Common contracts shared by the collection implementations. */
export interface IterableCollection<T> extends Iterable<T> {
  readonly size: number;
  readonly isEmpty: boolean;
  contains(value: T): boolean;
  clear(): void;
  toArray(): T[];
}
export interface List<T> extends IterableCollection<T> {
  get(index: number): T;
  set(index: number, value: T): T;
  add(value: T): boolean;
  addAt(index: number, value: T): void;
  removeAt(index: number): T;
  indexOf(value: T): number;
}
export interface SetCollection<T> extends IterableCollection<T> {
  add(value: T): boolean;
  delete(value: T): boolean;
}
export interface MapCollection<K, V> extends Iterable<[K, V]> {
  readonly size: number;
  get(key: K): V | undefined;
  set(key: K, value: V): unknown;
  has(key: K): boolean;
  delete(key: K): boolean;
  clear(): void;
}
export interface QueueCollection<T> extends IterableCollection<T> {
  offer(value: T): boolean;
  poll(): T | undefined;
  peek(): T | undefined;
}
export interface DequeCollection<T> extends QueueCollection<T> {
  offerFirst(value: T): boolean;
  offerLast(value: T): boolean;
  pollFirst(): T | undefined;
  pollLast(): T | undefined;
  peekFirst(): T | undefined;
  peekLast(): T | undefined;
}
