import type {
  List,
  SetCollection,
  MapCollection,
  QueueCollection,
  DequeCollection,
} from './contracts.js';
import { MutableListIterator } from './iterators.js';
/**
 * TypeScript collection primitives inspired by Java's Collection Framework.
 * The classes use native TypeScript/JavaScript values and preserve insertion
 * order unless their contract explicitly defines a different ordering.
 */

export type Comparator<T> = (a: T, b: T) => number;
const defaultCompare = <T>(a: T, b: T): number => {
  if (a === b) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  const left = a as unknown as number;
  const right = b as unknown as number;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
};

export class ArrayList<T> implements List<T> {
  private version = 0;
  private items: T[];
  constructor(values: Iterable<T> = []) {
    this.items = Array.from(values);
  }
  get size(): number {
    return this.items.length;
  }
  get isEmpty(): boolean {
    return this.size === 0;
  }
  add(value: T): boolean {
    this.items.push(value);
    this.version++;
    return true;
  }
  addAt(index: number, value: T): void {
    this.checkInsertIndex(index);
    this.items.splice(index, 0, value);
    this.version++;
  }
  addAll(values: Iterable<T>): boolean {
    const next = Array.from(values);
    this.items.push(...next);
    if (next.length) this.version++;
    return next.length > 0;
  }
  get(index: number): T {
    this.checkIndex(index);
    return this.items[index]!;
  }
  set(index: number, value: T): T {
    this.checkIndex(index);
    const old = this.items[index]!;
    this.items[index] = value;
    this.version++;
    return old;
  }
  removeAt(index: number): T {
    this.checkIndex(index);
    const value = this.items.splice(index, 1)[0]!;
    this.version++;
    return value;
  }
  remove(value: T): boolean {
    const i = this.items.indexOf(value);
    if (i < 0) return false;
    this.items.splice(i, 1);
    this.version++;
    return true;
  }
  contains(value: T): boolean {
    return this.items.includes(value);
  }
  indexOf(value: T): number {
    return this.items.indexOf(value);
  }
  clear(): void {
    if (this.items.length) {
      this.items = [];
      this.version++;
    }
  }
  toArray(): T[] {
    return [...this.items];
  }
  forEach(callback: (value: T, index: number) => void): void {
    this.items.forEach(callback);
  }
  listIterator(startIndex = 0): MutableListIterator<T> {
    return new MutableListIterator(
      {
        size: () => this.size,
        version: () => this.version,
        get: (i) => this.get(i),
        add: (i, v) => this.addAt(i, v),
        set: (i, v) => this.set(i, v),
        remove: (i) => this.removeAt(i),
      },
      startIndex,
    );
  }
  [Symbol.iterator](): Iterator<T> {
    return this.items[Symbol.iterator]();
  }
  private checkIndex(i: number): void {
    if (!Number.isInteger(i) || i < 0 || i >= this.size)
      throw new RangeError(`Index out of bounds: ${i}`);
  }
  private checkInsertIndex(i: number): void {
    if (!Number.isInteger(i) || i < 0 || i > this.size)
      throw new RangeError(`Index out of bounds: ${i}`);
  }
}

class LinkedNode<T> {
  next?: LinkedNode<T>;
  previous?: LinkedNode<T>;
  constructor(public value: T) {}
}

/** Doubly linked list with O(1) insertion/removal at either end. */
export class LinkedList<T> implements List<T> {
  private version = 0;
  private head?: LinkedNode<T>;
  private tail?: LinkedNode<T>;
  private length = 0;
  constructor(values: Iterable<T> = []) {
    for (const value of values) this.addLast(value);
  }
  get size(): number {
    return this.length;
  }
  get isEmpty(): boolean {
    return this.length === 0;
  }
  add(value: T): boolean {
    this.addLast(value);
    return true;
  }
  addFirst(value: T): void {
    const node = new LinkedNode(value);
    node.next = this.head;
    if (this.head) this.head.previous = node;
    else this.tail = node;
    this.head = node;
    this.length++;
    this.version++;
  }
  addLast(value: T): void {
    const node = new LinkedNode(value);
    node.previous = this.tail;
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    this.length++;
    this.version++;
  }
  getFirst(): T | undefined {
    return this.head?.value;
  }
  getLast(): T | undefined {
    return this.tail?.value;
  }
  removeFirst(): T | undefined {
    if (!this.head) return undefined;
    const value = this.head.value;
    this.head = this.head.next;
    if (this.head) this.head.previous = undefined;
    else this.tail = undefined;
    this.length--;
    this.version++;
    return value;
  }
  removeLast(): T | undefined {
    if (!this.tail) return undefined;
    const value = this.tail.value;
    this.tail = this.tail.previous;
    if (this.tail) this.tail.next = undefined;
    else this.head = undefined;
    this.length--;
    this.version++;
    return value;
  }
  peek(): T | undefined {
    return this.getFirst();
  }
  poll(): T | undefined {
    return this.removeFirst();
  }
  contains(value: T): boolean {
    for (const item of this) if (Object.is(item, value) || item === value) return true;
    return false;
  }
  clear(): void {
    if (this.length) {
      this.head = undefined;
      this.tail = undefined;
      this.length = 0;
      this.version++;
    }
  }
  toArray(): T[] {
    return [...this];
  }
  listIterator(startIndex = 0): MutableListIterator<T> {
    return new MutableListIterator(
      {
        size: () => this.size,
        version: () => this.version,
        get: (i) => this.getAt(i),
        add: (i, v) => this.addAt(i, v),
        set: (i, v) => this.setAt(i, v),
        remove: (i) => this.removeAt(i),
      },
      startIndex,
    );
  }
  get(index: number): T {
    return this.getAt(index);
  }
  set(index: number, value: T): T {
    return this.setAt(index, value);
  }
  indexOf(value: T): number {
    let i = 0;
    for (const item of this) {
      if (Object.is(item, value) || item === value) return i;
      i++;
    }
    return -1;
  }
  getAt(index: number): T {
    return this.nodeAt(index).value;
  }
  setAt(index: number, value: T): T {
    const node = this.nodeAt(index);
    const old = node.value;
    node.value = value;
    this.version++;
    return old;
  }
  addAt(index: number, value: T): void {
    if (!Number.isInteger(index) || index < 0 || index > this.length)
      throw new RangeError(`Index out of bounds: ${index}`);
    if (index === 0) return this.addFirst(value);
    if (index === this.length) return this.addLast(value);
    const next = this.nodeAt(index);
    const node = new LinkedNode(value);
    const prev = next.previous;
    node.previous = prev;
    node.next = next;
    if (prev) prev.next = node;
    next.previous = node;
    this.length++;
    this.version++;
  }
  removeAt(index: number): T {
    const node = this.nodeAt(index);
    if (node === this.head) return this.removeFirst()!;
    if (node === this.tail) return this.removeLast()!;
    node.previous!.next = node.next;
    node.next!.previous = node.previous;
    this.length--;
    this.version++;
    return node.value;
  }
  private nodeAt(index: number): LinkedNode<T> {
    if (!Number.isInteger(index) || index < 0 || index >= this.length)
      throw new RangeError(`Index out of bounds: ${index}`);
    let node: LinkedNode<T> | undefined;
    if (index < this.length / 2) {
      node = this.head;
      for (let i = 0; i < index; i++) node = node!.next;
    } else {
      node = this.tail;
      for (let i = this.length - 1; i > index; i--) node = node!.previous;
    }
    return node!;
  }
  *[Symbol.iterator](): Iterator<T> {
    let node = this.head;
    while (node) {
      yield node.value;
      node = node.next;
    }
  }
}

export class Stack<T> implements Iterable<T> {
  private readonly items: T[] = [];
  get size(): number {
    return this.items.length;
  }
  get isEmpty(): boolean {
    return !this.size;
  }
  push(value: T): number {
    return this.items.push(value);
  }
  pop(): T | undefined {
    return this.items.pop();
  }
  peek(): T | undefined {
    return this.items.at(-1);
  }
  clear(): void {
    this.items.length = 0;
  }
  toArray(): T[] {
    return [...this.items];
  }
  [Symbol.iterator](): Iterator<T> {
    return this.items[Symbol.iterator]();
  }
}

export class Queue<T> implements QueueCollection<T> {
  private readonly items: T[] = [];
  private head = 0;
  get size(): number {
    return this.items.length - this.head;
  }
  get isEmpty(): boolean {
    return this.size === 0;
  }
  enqueue(value: T): number {
    return this.items.push(value);
  }
  offer(value: T): boolean {
    this.enqueue(value);
    return true;
  }
  dequeue(): T | undefined {
    if (this.isEmpty) return undefined;
    const value = this.items[this.head++];
    if (this.head > 64 && this.head * 2 >= this.items.length) {
      this.items.splice(0, this.head);
      this.head = 0;
    }
    return value;
  }
  poll(): T | undefined {
    return this.dequeue();
  }
  peek(): T | undefined {
    return this.items[this.head];
  }
  contains(value: T): boolean {
    for (const item of this) if (Object.is(item, value) || item === value) return true;
    return false;
  }
  clear(): void {
    this.items.length = 0;
    this.head = 0;
  }
  toArray(): T[] {
    return this.items.slice(this.head);
  }
  *[Symbol.iterator](): Iterator<T> {
    for (let i = this.head; i < this.items.length; i++) yield this.items[i]!;
  }
}

/** Circular-buffer deque. Both-end insertion and removal are amortized O(1). */
export class Deque<T> implements DequeCollection<T> {
  private buffer: (T | undefined)[] = new Array(16);
  private head = 0;
  private length = 0;
  get size(): number {
    return this.length;
  }
  get isEmpty(): boolean {
    return this.length === 0;
  }
  addFirst(value: T): void {
    this.ensureCapacity();
    this.head = (this.head - 1 + this.buffer.length) % this.buffer.length;
    this.buffer[this.head] = value;
    this.length++;
  }
  addLast(value: T): void {
    this.ensureCapacity();
    this.buffer[(this.head + this.length) % this.buffer.length] = value;
    this.length++;
  }
  offer(value: T): boolean {
    this.addLast(value);
    return true;
  }
  poll(): T | undefined {
    return this.removeFirst();
  }
  peek(): T | undefined {
    return this.peekFirst();
  }
  pollFirst(): T | undefined {
    return this.removeFirst();
  }
  pollLast(): T | undefined {
    return this.removeLast();
  }
  contains(value: T): boolean {
    for (const item of this) if (Object.is(item, value) || item === value) return true;
    return false;
  }
  offerFirst(value: T): boolean {
    this.addFirst(value);
    return true;
  }
  offerLast(value: T): boolean {
    this.addLast(value);
    return true;
  }
  removeFirst(): T | undefined {
    if (!this.length) return undefined;
    const value = this.buffer[this.head];
    this.buffer[this.head] = undefined;
    this.head = (this.head + 1) % this.buffer.length;
    this.length--;
    if (!this.length) this.head = 0;
    return value;
  }
  removeLast(): T | undefined {
    if (!this.length) return undefined;
    const index = (this.head + this.length - 1) % this.buffer.length;
    const value = this.buffer[index];
    this.buffer[index] = undefined;
    this.length--;
    if (!this.length) this.head = 0;
    return value;
  }
  peekFirst(): T | undefined {
    return this.length ? this.buffer[this.head] : undefined;
  }
  peekLast(): T | undefined {
    return this.length
      ? this.buffer[(this.head + this.length - 1) % this.buffer.length]
      : undefined;
  }
  clear(): void {
    this.buffer = new Array(16);
    this.head = 0;
    this.length = 0;
  }
  toArray(): T[] {
    return Array.from(
      { length: this.length },
      (_, i) => this.buffer[(this.head + i) % this.buffer.length] as T,
    );
  }
  *[Symbol.iterator](): Iterator<T> {
    for (let i = 0; i < this.length; i++)
      yield this.buffer[(this.head + i) % this.buffer.length] as T;
  }
  private ensureCapacity(): void {
    if (this.length < this.buffer.length) return;
    const next: (T | undefined)[] = new Array(this.buffer.length * 2);
    for (let i = 0; i < this.length; i++)
      next[i] = this.buffer[(this.head + i) % this.buffer.length];
    this.buffer = next;
    this.head = 0;
  }
}

export class HashSet<T> implements SetCollection<T> {
  protected readonly values: Set<T>;
  constructor(items: Iterable<T> = []) {
    this.values = new Set(items);
  }
  get size(): number {
    return this.values.size;
  }
  get isEmpty(): boolean {
    return !this.size;
  }
  add(value: T): boolean {
    const n = this.size;
    this.values.add(value);
    return this.size !== n;
  }
  delete(value: T): boolean {
    return this.values.delete(value);
  }
  remove(value: T): boolean {
    return this.delete(value);
  }
  has(value: T): boolean {
    return this.values.has(value);
  }
  contains(value: T): boolean {
    return this.has(value);
  }
  clear(): void {
    this.values.clear();
  }
  toArray(): T[] {
    return [...this.values];
  }
  [Symbol.iterator](): Iterator<T> {
    return this.values[Symbol.iterator]();
  }
}
export class LinkedHashSet<T> extends HashSet<T> {}

/** AVL tree-backed ordered map. Search, insert and delete are O(log n). */
export class AvlTreeMap<K, V> implements Iterable<[K, V]> {
  private root?: Node<K, V>;
  private count = 0;
  constructor(
    private readonly compare: Comparator<K>,
    entries: Iterable<readonly [K, V]> = [],
  ) {
    for (const [k, v] of entries) this.set(k, v);
  }
  get size(): number {
    return this.count;
  }
  get(key: K): V | undefined {
    let node = this.root;
    while (node) {
      const c = this.compare(key, node.key);
      if (c === 0) return node.value;
      node = c < 0 ? node.left : node.right;
    }
    return undefined;
  }
  has(key: K): boolean {
    let node = this.root;
    while (node) {
      const c = this.compare(key, node.key);
      if (c === 0) return true;
      node = c < 0 ? node.left : node.right;
    }
    return false;
  }
  set(key: K, value: V): this {
    let inserted = false;
    this.root = this.insert(this.root, key, value, () => {
      inserted = true;
    });
    if (inserted) this.count++;
    return this;
  }
  delete(key: K): boolean {
    let removed = false;
    this.root = this.remove(this.root, key, () => {
      removed = true;
    });
    if (removed) this.count--;
    return removed;
  }
  clear(): void {
    this.root = undefined;
    this.count = 0;
  }
  keys(): K[] {
    return [...this.entries()].map(([key]) => key);
  }
  entries(): [K, V][] {
    const out: [K, V][] = [];
    const walk = (n?: Node<K, V>) => {
      if (!n) return;
      walk(n.left);
      out.push([n.key, n.value]);
      walk(n.right);
    };
    walk(this.root);
    return out;
  }
  firstKey(): K | undefined {
    let n = this.root;
    if (!n) return undefined;
    while (n.left) n = n.left;
    return n.key;
  }
  lastKey(): K | undefined {
    let n = this.root;
    if (!n) return undefined;
    while (n.right) n = n.right;
    return n.key;
  }
  [Symbol.iterator](): Iterator<[K, V]> {
    return this.entries()[Symbol.iterator]();
  }
  private height(n?: Node<K, V>): number {
    return n?.height ?? 0;
  }
  private refresh(n: Node<K, V>): void {
    n.height = 1 + Math.max(this.height(n.left), this.height(n.right));
  }
  private rotateRight(y: Node<K, V>): Node<K, V> {
    const x = y.left!;
    const t = x.right;
    x.right = y;
    y.left = t;
    this.refresh(y);
    this.refresh(x);
    return x;
  }
  private rotateLeft(x: Node<K, V>): Node<K, V> {
    const y = x.right!;
    const t = y.left;
    y.left = x;
    x.right = t;
    this.refresh(x);
    this.refresh(y);
    return y;
  }
  private balance(n: Node<K, V>): Node<K, V> {
    this.refresh(n);
    const b = this.height(n.left) - this.height(n.right);
    if (b > 1) {
      if (this.height(n.left!.left) < this.height(n.left!.right)) n.left = this.rotateLeft(n.left!);
      return this.rotateRight(n);
    }
    if (b < -1) {
      if (this.height(n.right!.right) < this.height(n.right!.left))
        n.right = this.rotateRight(n.right!);
      return this.rotateLeft(n);
    }
    return n;
  }
  private insert(n: Node<K, V> | undefined, key: K, value: V, onInsert: () => void): Node<K, V> {
    if (!n) {
      onInsert();
      return { key, value, height: 1 };
    }
    const c = this.compare(key, n.key);
    if (c === 0) n.value = value;
    else if (c < 0) n.left = this.insert(n.left, key, value, onInsert);
    else n.right = this.insert(n.right, key, value, onInsert);
    return this.balance(n);
  }
  private remove(n: Node<K, V> | undefined, key: K, onRemove: () => void): Node<K, V> | undefined {
    if (!n) return undefined;
    const c = this.compare(key, n.key);
    if (c < 0) n.left = this.remove(n.left, key, onRemove);
    else if (c > 0) n.right = this.remove(n.right, key, onRemove);
    else {
      onRemove();
      if (!n.left) return n.right;
      if (!n.right) return n.left;
      let successor = n.right;
      while (successor.left) successor = successor.left;
      n.key = successor.key;
      n.value = successor.value;
      n.right = this.removeSuccessor(n.right, successor.key);
    }
    return this.balance(n);
  }
  private removeSuccessor(n: Node<K, V>, key: K): Node<K, V> | undefined {
    const c = this.compare(key, n.key);
    if (c < 0) n.left = this.removeSuccessor(n.left!, key);
    else if (c > 0) n.right = this.removeSuccessor(n.right!, key);
    else return n.right;
    return this.balance(n);
  }
}
interface Node<K, V> {
  key: K;
  value: V;
  height: number;
  left?: Node<K, V>;
  right?: Node<K, V>;
}
export class TreeSet<T> implements SetCollection<T> {
  private readonly tree: AvlTreeMap<T, true>;
  constructor(
    private readonly compare: Comparator<T> = defaultCompare,
    items: Iterable<T> = [],
  ) {
    this.tree = new AvlTreeMap(compare);
    for (const item of items) this.add(item);
  }
  get size(): number {
    return this.tree.size;
  }
  get isEmpty(): boolean {
    return !this.size;
  }
  add(value: T): boolean {
    if (this.has(value)) return false;
    this.tree.set(value, true);
    return true;
  }
  has(value: T): boolean {
    return this.tree.has(value);
  }
  contains(value: T): boolean {
    return this.has(value);
  }
  delete(value: T): boolean {
    return this.tree.delete(value);
  }
  first(): T | undefined {
    return this.tree.firstKey();
  }
  last(): T | undefined {
    return this.tree.lastKey();
  }
  clear(): void {
    this.tree.clear();
  }
  toArray(): T[] {
    return this.tree.keys();
  }
  range(from: T, to: T): T[] {
    return this.toArray().filter(
      (value) => this.compare(value, from) >= 0 && this.compare(value, to) <= 0,
    );
  }
  [Symbol.iterator](): Iterator<T> {
    return this.toArray()[Symbol.iterator]();
  }
}

export class HashMap<K, V> implements MapCollection<K, V> {
  protected readonly values: Map<K, V>;
  constructor(entries: Iterable<readonly [K, V]> = []) {
    this.values = new Map(entries);
  }
  get size(): number {
    return this.values.size;
  }
  get isEmpty(): boolean {
    return !this.size;
  }
  set(key: K, value: V): this {
    this.values.set(key, value);
    return this;
  }
  put(key: K, value: V): V | undefined {
    const old = this.values.get(key);
    this.values.set(key, value);
    return old;
  }
  get(key: K): V | undefined {
    return this.values.get(key);
  }
  getOrDefault(key: K, fallback: V): V {
    return this.values.has(key) ? this.values.get(key)! : fallback;
  }
  has(key: K): boolean {
    return this.values.has(key);
  }
  containsKey(key: K): boolean {
    return this.has(key);
  }
  delete(key: K): boolean {
    return this.values.delete(key);
  }
  remove(key: K): V | undefined {
    const old = this.values.get(key);
    this.values.delete(key);
    return old;
  }
  keys(): IterableIterator<K> {
    return this.values.keys();
  }
  valuesIterator(): IterableIterator<V> {
    return this.values.values();
  }
  entries(): IterableIterator<[K, V]> {
    return this.values.entries();
  }
  forEach(callback: (value: V, key: K) => void): void {
    this.values.forEach((v, k) => callback(v, k));
  }
  clear(): void {
    this.values.clear();
  }
  [Symbol.iterator](): Iterator<[K, V]> {
    return this.values[Symbol.iterator]();
  }
}
export class LinkedHashMap<K, V> extends HashMap<K, V> {}

export class TreeMap<K, V> implements MapCollection<K, V> {
  private readonly tree: AvlTreeMap<K, V>;
  constructor(
    private readonly compare: Comparator<K> = defaultCompare,
    entries: Iterable<readonly [K, V]> = [],
  ) {
    this.tree = new AvlTreeMap(compare, entries);
  }
  get size(): number {
    return this.tree.size;
  }
  get isEmpty(): boolean {
    return !this.size;
  }
  set(key: K, value: V): this {
    this.tree.set(key, value);
    return this;
  }
  put(key: K, value: V): V | undefined {
    const old = this.get(key);
    this.set(key, value);
    return old;
  }
  get(key: K): V | undefined {
    return this.tree.get(key);
  }
  has(key: K): boolean {
    return this.tree.has(key);
  }
  delete(key: K): boolean {
    return this.tree.delete(key);
  }
  firstKey(): K | undefined {
    return this.tree.firstKey();
  }
  lastKey(): K | undefined {
    return this.tree.lastKey();
  }
  keys(): K[] {
    return this.tree.keys();
  }
  entries(): [K, V][] {
    return this.tree.entries();
  }
  subMap(from: K, to: K): [K, V][] {
    if (this.compare(from, to) > 0) throw new RangeError('from key must not exceed to key');
    return this.entries().filter(
      ([key]) => this.compare(key, from) >= 0 && this.compare(key, to) <= 0,
    );
  }
  clear(): void {
    this.tree.clear();
  }
  [Symbol.iterator](): Iterator<[K, V]> {
    return this.tree[Symbol.iterator]();
  }
}

export class PriorityQueue<T> implements Iterable<T> {
  private heap: T[] = [];
  constructor(
    private readonly compare: Comparator<T> = defaultCompare,
    values: Iterable<T> = [],
  ) {
    for (const v of values) this.offer(v);
  }
  get size(): number {
    return this.heap.length;
  }
  get isEmpty(): boolean {
    return !this.size;
  }
  offer(value: T): boolean {
    this.heap.push(value);
    this.up(this.size - 1);
    return true;
  }
  add(value: T): boolean {
    return this.offer(value);
  }
  peek(): T | undefined {
    return this.heap[0];
  }
  poll(): T | undefined {
    if (!this.size) return undefined;
    const top = this.heap[0]!;
    const last = this.heap.pop()!;
    if (this.size) {
      this.heap[0] = last;
      this.down(0);
    }
    return top;
  }
  clear(): void {
    this.heap = [];
  }
  toArray(): T[] {
    return [...this.heap];
  }
  *[Symbol.iterator](): Iterator<T> {
    const copy = new PriorityQueue(this.compare, this.heap);
    while (!copy.isEmpty) yield copy.poll()!;
  }
  private up(i: number): void {
    while (i > 0) {
      const p = Math.floor((i - 1) / 2);
      if (this.compare(this.heap[i]!, this.heap[p]!) >= 0) break;
      [this.heap[i], this.heap[p]] = [this.heap[p]!, this.heap[i]!];
      i = p;
    }
  }
  private down(i: number): void {
    for (;;) {
      let s = i;
      const l = i * 2 + 1,
        r = l + 1;
      if (l < this.size && this.compare(this.heap[l]!, this.heap[s]!) < 0) s = l;
      if (r < this.size && this.compare(this.heap[r]!, this.heap[s]!) < 0) s = r;
      if (s === i) return;
      [this.heap[i], this.heap[s]] = [this.heap[s]!, this.heap[i]!];
      i = s;
    }
  }
}

export class Optional<T> {
  private constructor(private readonly value: T | undefined) {}
  static of<T>(value: T): Optional<T> {
    if (value == null) throw new TypeError('Optional.of requires a non-null value');
    return new Optional(value);
  }
  static ofNullable<T>(value: T | null | undefined): Optional<T> {
    return new Optional(value ?? undefined);
  }
  static empty<T>(): Optional<T> {
    return new Optional<T>(undefined);
  }
  get isPresent(): boolean {
    return this.value !== undefined;
  }
  get isEmpty(): boolean {
    return !this.isPresent;
  }
  get(): T {
    if (!this.isPresent) throw new Error('No value present');
    return this.value as T;
  }
  orElse(other: T): T {
    return this.value === undefined ? other : this.value;
  }
  orElseGet(factory: () => T): T {
    return this.value === undefined ? factory() : this.value;
  }
  map<U>(fn: (value: T) => U): Optional<U> {
    return this.value === undefined ? Optional.empty() : Optional.ofNullable(fn(this.value));
  }
  ifPresent(fn: (value: T) => void): void {
    if (this.value !== undefined) fn(this.value);
  }
  filter(predicate: (value: T) => boolean): Optional<T> {
    return this.value === undefined || predicate(this.value) ? this : Optional.empty<T>();
  }
  flatMap<U>(fn: (value: T) => Optional<U>): Optional<U> {
    return this.value === undefined ? Optional.empty<U>() : fn(this.value);
  }
  or(supplier: () => Optional<T>): Optional<T> {
    return this.value === undefined ? supplier() : this;
  }
  orElseThrow<E extends Error>(factory: () => E = () => new Error('No value present') as E): T {
    if (this.value === undefined) throw factory();
    return this.value;
  }
  stream(): Iterable<T> {
    return this.value === undefined ? [] : [this.value];
  }
}

export type {
  IterableCollection,
  List,
  SetCollection,
  MapCollection,
  QueueCollection,
  DequeCollection,
} from './contracts.js';
export { CollectionAlgorithms } from './algorithms.js';
export { AbstractCollection, AbstractList, AbstractSet, AbstractMap } from './abstract.js';
export type { AbstractDequeContract } from './abstract.js';
export { ArrayListIterator, MutableListIterator } from './iterators.js';
export type { ListIterator, SnapshotListIterator } from './iterators.js';
export { ImmutableList, ImmutableSet, ImmutableMap } from './immutable.js';
export { CollectionStream, stream } from './stream.js';
export {
  naturalOrder,
  reverseOrder,
  comparing,
  thenComparing,
  nullsFirst,
  nullsLast,
} from './comparators.js';
export { MultiMap, BiMap } from './maps.js';
