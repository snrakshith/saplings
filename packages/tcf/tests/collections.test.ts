import { describe, expect, it } from 'vitest';
import {
  ArrayList,
  Deque,
  HashMap,
  HashSet,
  LinkedList,
  Optional,
  PriorityQueue,
  Queue,
  Stack,
  TreeMap,
  TreeSet,
} from '../src/index.js';

describe('@saplings/tcf', () => {
  it('supports indexed ArrayList operations and bounds checks', () => {
    const list = new ArrayList([1, 3]);
    list.addAt(1, 2);
    expect(list.toArray()).toEqual([1, 2, 3]);
    expect(list.removeAt(1)).toBe(2);
    expect(() => list.get(9)).toThrow(RangeError);
  });
  it('supports linked-list and deque ends', () => {
    const list = new LinkedList([2]);
    list.addFirst(1);
    list.addLast(3);
    expect([list.removeFirst(), list.removeLast()]).toEqual([1, 3]);
    const deque = new Deque<number>();
    deque.addFirst(2);
    deque.addLast(3);
    deque.addFirst(1);
    expect(deque.toArray()).toEqual([1, 2, 3]);
  });
  it('implements stack and FIFO queue semantics', () => {
    const stack = new Stack<number>();
    stack.push(1);
    stack.push(2);
    expect([stack.pop(), stack.pop()]).toEqual([2, 1]);
    const queue = new Queue<number>();
    queue.offer(1);
    queue.offer(2);
    expect([queue.poll(), queue.poll()]).toEqual([1, 2]);
  });
  it('supports unique and sorted sets', () => {
    const set = new HashSet([1, 1, 2]);
    expect(set.toArray()).toEqual([1, 2]);
    const sorted = new TreeSet<number>((a, b) => a - b, [3, 1, 2, 1]);
    expect(sorted.toArray()).toEqual([1, 2, 3]);
  });
  it('supports maps and sorted keys', () => {
    const map = new HashMap<string, number>();
    map.set('a', 1);
    expect(map.getOrDefault('missing', 4)).toBe(4);
    const sorted = new TreeMap<number, string>(
      (a, b) => a - b,
      [
        [2, 'b'],
        [1, 'a'],
      ],
    );
    expect(sorted.keys()).toEqual([1, 2]);
    expect([...sorted]).toEqual([
      [1, 'a'],
      [2, 'b'],
    ]);
  });
  it('polls a priority queue in comparator order without mutating iteration source', () => {
    const queue = new PriorityQueue<number>((a, b) => a - b, [5, 1, 3]);
    expect([...queue]).toEqual([1, 3, 5]);
    expect(queue.poll()).toBe(1);
  });
  it('models optional values', () => {
    expect(
      Optional.of(2)
        .map((v) => v * 3)
        .get(),
    ).toBe(6);
    expect(Optional.empty<number>().orElse(7)).toBe(7);
    expect(Optional.ofNullable(null).isEmpty).toBe(true);
  });
});

describe('extended collection APIs', () => {
  it('supports bidirectional snapshot iteration', async () => {
    const { ArrayListIterator } = await import('../src/index.js');
    const iterator = new ArrayListIterator([10, 20, 30], 2);
    expect(iterator.previous()).toEqual({ done: false, value: 20 });
    expect(iterator.next()).toEqual({ done: false, value: 20 });
    expect(iterator.nextIndex()).toBe(2);
  });
  it('provides defensive immutable collection snapshots', async () => {
    const { ImmutableList, ImmutableSet, ImmutableMap } = await import('../src/index.js');
    const source = [1, 2];
    const list = new ImmutableList(source);
    source.push(3);
    expect(list.toArray()).toEqual([1, 2]);
    expect(new ImmutableSet([1, 1, 2]).toArray()).toEqual([1, 2]);
    expect(new ImmutableMap([['a', 1]]).get('a')).toBe(1);
  });
  it('runs lazy single-use stream pipelines', async () => {
    const { stream } = await import('../src/index.js');
    expect(
      stream([1, 2, 2, 3, 4])
        .filter((n) => n % 2 === 0)
        .distinct()
        .map((n) => n * 10)
        .toArray(),
    ).toEqual([20, 40]);
    expect(stream([1, 2, 3]).reduce((sum, n) => sum + n, 0)).toBe(6);
    expect(
      stream(['ant', 'ape', 'bee'])
        .groupBy((v) => v[0])
        .get('a'),
    ).toEqual(['ant', 'ape']);
  });
  it('composes comparators', async () => {
    const { comparing, thenComparing } = await import('../src/index.js');
    const compare = thenComparing(
      comparing<{ name: string; age: number }, string>((x) => x.name),
      comparing(
        (x) => x.age,
        (a, b) => a - b,
      ),
    );
    expect(
      [
        { name: 'Ada', age: 40 },
        { name: 'Ada', age: 30 },
      ]
        .sort(compare)
        .map((x) => x.age),
    ).toEqual([30, 40]);
  });
  it('rejects reuse of consumed streams', async () => {
    const { stream } = await import('../src/index.js');
    const values = stream([1, 2]);
    expect(values.toArray()).toEqual([1, 2]);
    expect(() => values.toArray()).toThrow('Stream has already been consumed');
  });
});

describe('linked list node invariants', () => {
  it('maintains correct head and tail through mixed operations', () => {
    const list = new LinkedList<number>([2, 3]);
    list.addFirst(1);
    list.addLast(4);
    expect(list.getFirst()).toBe(1);
    expect(list.getLast()).toBe(4);
    expect(list.removeFirst()).toBe(1);
    expect(list.removeLast()).toBe(4);
    expect(list.toArray()).toEqual([2, 3]);
    list.clear();
    expect(list.isEmpty).toBe(true);
    expect(list.getFirst()).toBeUndefined();
  });
  it('exposes bidirectional iterator snapshots from list types', () => {
    const list = new LinkedList([4, 5, 6]);
    const iterator = list.listIterator(2);
    expect(iterator.previous().value).toBe(5);
    expect(iterator.next().value).toBe(5);
    const array = new ArrayList([7, 8]);
    expect(array.listIterator(1).previous().value).toBe(7);
  });
});

describe('TCF ring-buffer deque', () => {
  it('preserves order across wraparound, growth and both-end removals', () => {
    const deque = new Deque<number>();
    for (let i = 0; i < 40; i++) deque.addLast(i);
    for (let i = 0; i < 17; i++) expect(deque.removeFirst()).toBe(i);
    for (let i = 40; i < 70; i++) deque.addLast(i);
    for (let i = 16; i >= 0; i--) deque.addFirst(-i - 1);
    expect(deque.peekFirst()).toBe(-17);
    expect(deque.peekLast()).toBe(69);
    expect(deque.toArray()).toHaveLength(70);
    expect(deque.removeLast()).toBe(69);
    expect(deque.removeFirst()).toBe(-17);
  });
});

describe('TCF mutable fail-fast list iterators', () => {
  it('supports cursor-aware add, set and remove on ArrayList', () => {
    const list = new ArrayList([1, 2, 3]);
    const it = list.listIterator(1);
    expect(it.next().value).toBe(2);
    it.set(20);
    it.add(25);
    expect(it.previous().value).toBe(25);
    it.remove();
    expect(list.toArray()).toEqual([1, 20, 3]);
    expect(it.nextIndex()).toBe(2);
  });
  it('mutates LinkedList nodes through its iterator', () => {
    const list = new LinkedList([1, 3]);
    const it = list.listIterator(1);
    it.add(2);
    expect(it.previous().value).toBe(2);
    it.set(22);
    expect(it.next().value).toBe(22);
    it.remove();
    expect(list.toArray()).toEqual([1, 3]);
  });
  it('rejects illegal iterator mutation and external structural changes', () => {
    const list = new ArrayList([1, 2]);
    const it = list.listIterator();
    expect(() => it.remove()).toThrow();
    it.next();
    list.add(3);
    expect(() => it.next()).toThrow('Concurrent modification detected');
  });
});

describe('TCF abstract collection foundations', () => {
  it('provides reusable bulk operations through an abstract list', async () => {
    const { AbstractList } = await import('../src/index.js');
    class TinyList<T> extends AbstractList<T> {
      private values: T[] = [];
      get size() {
        return this.values.length;
      }
      get(index: number) {
        if (index < 0 || index >= this.size) throw new RangeError();
        return this.values[index]!;
      }
      set(index: number, value: T) {
        const old = this.get(index);
        this.values[index] = value;
        return old;
      }
      addAt(index: number, value: T) {
        this.values.splice(index, 0, value);
      }
      removeAt(index: number) {
        return this.values.splice(index, 1)[0]!;
      }
      indexOf(value: T) {
        return this.values.indexOf(value);
      }
      clear() {
        this.values = [];
      }
      toArray() {
        return [...this.values];
      }
      [Symbol.iterator]() {
        return this.values[Symbol.iterator]();
      }
    }
    const values = new TinyList<number>();
    values.addAll([1, 2, 3]);
    expect(values.containsAll([1, 3])).toBe(true);
    values.retainAll([2, 3]);
    expect(values.toArray()).toEqual([2, 3]);
    values.removeAll([2]);
    expect(values.toArray()).toEqual([3]);
  });
});

describe('TCF ordered AVL collections', () => {
  it('keeps sorted order and supports replacement and deletion', () => {
    const map = new TreeMap<number, string>((a, b) => a - b);
    for (const key of [40, 20, 60, 10, 30, 50, 70, 25, 35, 45, 55]) map.set(key, String(key));
    expect(map.keys()).toEqual([10, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70]);
    expect(map.put(30, 'thirty')).toBe('30');
    expect(map.delete(40)).toBe(true);
    expect(map.keys()).toEqual([10, 20, 25, 30, 35, 45, 50, 55, 60, 70]);
    expect(map.firstKey()).toBe(10);
    expect(map.lastKey()).toBe(70);
  });
  it('keeps TreeSet unique and comparator ordered', () => {
    const set = new TreeSet<number>((a, b) => a - b, [9, 2, 7, 1, 8, 3, 2]);
    expect(set.toArray()).toEqual([1, 2, 3, 7, 8, 9]);
    expect(set.delete(7)).toBe(true);
    expect(set.toArray()).toEqual([1, 2, 3, 8, 9]);
  });
});
describe('TCF map extensions', () => {
  it('supports MultiMap value sets and key cleanup', async () => {
    const { MultiMap } = await import('../src/index.js');
    const map = new MultiMap<string, number>();
    map.add('a', 1);
    map.add('a', 2);
    map.add('a', 2);
    expect(map.get('a')).toEqual([1, 2]);
    expect(map.delete('a', 1)).toBe(true);
    expect(map.delete('a', 2)).toBe(true);
    expect(map.has('a')).toBe(false);
  });
  it('enforces BiMap reverse uniqueness', async () => {
    const { BiMap } = await import('../src/index.js');
    const map = new BiMap<string, number>();
    map.set('one', 1).set('two', 2);
    expect(map.getKey(2)).toBe('two');
    expect(() => map.set('three', 2)).toThrow('BiMap value already belongs to another key');
    map.set('one', 3);
    expect(map.getKey(1)).toBeUndefined();
    expect(map.getKey(3)).toBe('one');
  });
});
describe('TCF stream collectors', () => {
  it('supports partition, map, set, joining and extrema terminals', async () => {
    const { stream } = await import('../src/index.js');
    expect(stream([1, 2, 3, 4]).partition((n) => n % 2 === 0)).toEqual([
      [2, 4],
      [1, 3],
    ]);
    expect([
      ...stream(['a', 'bb']).toMap(
        (v) => v.length,
        (v) => v,
      ),
    ]).toEqual([
      [1, 'a'],
      [2, 'bb'],
    ]);
    expect([...stream([1, 1, 2]).toSet()]).toEqual([1, 2]);
    expect(stream(['a', 'b']).joining(',', '[', ']')).toBe('[a,b]');
    expect(stream([4, 2, 9]).min((a, b) => a - b)).toBe(2);
    expect(stream([4, 2, 9]).max((a, b) => a - b)).toBe(9);
  });
});

describe('TCF Optional completion', () => {
  it('supports filter, flatMap, or, stream and typed throw', () => {
    expect(
      Optional.of(4)
        .filter((v) => v > 2)
        .get(),
    ).toBe(4);
    expect(Optional.of(4).filter((v) => v > 5).isEmpty).toBe(true);
    expect(
      Optional.of(4)
        .flatMap((v) => Optional.of(String(v)))
        .get(),
    ).toBe('4');
    expect(
      Optional.empty<number>()
        .or(() => Optional.of(9))
        .get(),
    ).toBe(9);
    expect([...Optional.of('x').stream()]).toEqual(['x']);
    expect(() => Optional.empty().orElseThrow(() => new TypeError('missing'))).toThrow(TypeError);
  });
});
describe('TCF randomized AVL consistency', () => {
  it('matches sorted native Map state through deterministic insert/delete cycles', () => {
    const tree = new TreeMap<number, number>((a, b) => a - b);
    const reference = new Map<number, number>();
    let seed = 71;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed;
    };
    for (let i = 0; i < 600; i++) {
      const key = random() % 130;
      if (random() % 3 === 0) {
        tree.delete(key);
        reference.delete(key);
      } else {
        tree.set(key, i);
        reference.set(key, i);
      }
      expect(tree.keys()).toEqual([...reference.keys()].sort((a, b) => a - b));
    }
  });
});
