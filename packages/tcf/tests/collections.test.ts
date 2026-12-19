import { describe, expect, it } from "vitest";
import { ArrayList, Deque, HashMap, HashSet, LinkedList, Optional, PriorityQueue, Queue, Stack, TreeMap, TreeSet } from "../src/index.js";

describe("@saplings/tcf", () => {
  it("supports indexed ArrayList operations and bounds checks", () => {
    const list = new ArrayList([1, 3]);
    list.addAt(1, 2);
    expect(list.toArray()).toEqual([1, 2, 3]);
    expect(list.removeAt(1)).toBe(2);
    expect(() => list.get(9)).toThrow(RangeError);
  });
  it("supports linked-list and deque ends", () => {
    const list = new LinkedList([2]);
    list.addFirst(1); list.addLast(3);
    expect([list.removeFirst(), list.removeLast()]).toEqual([1, 3]);
    const deque = new Deque<number>();
    deque.addFirst(2); deque.addLast(3); deque.addFirst(1);
    expect(deque.toArray()).toEqual([1, 2, 3]);
  });
  it("implements stack and FIFO queue semantics", () => {
    const stack = new Stack<number>(); stack.push(1); stack.push(2);
    expect([stack.pop(), stack.pop()]).toEqual([2, 1]);
    const queue = new Queue<number>(); queue.offer(1); queue.offer(2);
    expect([queue.poll(), queue.poll()]).toEqual([1, 2]);
  });
  it("supports unique and sorted sets", () => {
    const set = new HashSet([1, 1, 2]);
    expect(set.toArray()).toEqual([1, 2]);
    const sorted = new TreeSet<number>((a, b) => a - b, [3, 1, 2, 1]);
    expect(sorted.toArray()).toEqual([1, 2, 3]);
  });
  it("supports maps and sorted keys", () => {
    const map = new HashMap<string, number>(); map.set("a", 1);
    expect(map.getOrDefault("missing", 4)).toBe(4);
    const sorted = new TreeMap<number, string>((a, b) => a - b, [[2, "b"], [1, "a"]]);
    expect(sorted.keys()).toEqual([1, 2]);
    expect([...sorted]).toEqual([[1, "a"], [2, "b"]]);
  });
  it("polls a priority queue in comparator order without mutating iteration source", () => {
    const queue = new PriorityQueue<number>((a, b) => a - b, [5, 1, 3]);
    expect([...queue]).toEqual([1, 3, 5]);
    expect(queue.poll()).toBe(1);
  });
  it("models optional values", () => {
    expect(Optional.of(2).map(v => v * 3).get()).toBe(6);
    expect(Optional.empty<number>().orElse(7)).toBe(7);
    expect(Optional.ofNullable(null).isEmpty).toBe(true);
  });
});

describe("extended collection APIs", () => {
  it("supports bidirectional snapshot iteration", async () => {
    const { ArrayListIterator } = await import("../src/index.js");
    const iterator = new ArrayListIterator([10, 20, 30], 2);
    expect(iterator.previous()).toEqual({ done: false, value: 20 });
    expect(iterator.next()).toEqual({ done: false, value: 20 });
    expect(iterator.nextIndex()).toBe(2);
  });
  it("provides defensive immutable collection snapshots", async () => {
    const { ImmutableList, ImmutableSet, ImmutableMap } = await import("../src/index.js");
    const source = [1, 2];
    const list = new ImmutableList(source);
    source.push(3);
    expect(list.toArray()).toEqual([1, 2]);
    expect(new ImmutableSet([1, 1, 2]).toArray()).toEqual([1, 2]);
    expect(new ImmutableMap([["a", 1]]).get("a")).toBe(1);
  });
  it("runs lazy single-use stream pipelines", async () => {
    const { stream } = await import("../src/index.js");
    expect(stream([1, 2, 2, 3, 4]).filter(n => n % 2 === 0).distinct().map(n => n * 10).toArray()).toEqual([20, 40]);
    expect(stream([1, 2, 3]).reduce((sum, n) => sum + n, 0)).toBe(6);
    expect(stream(["ant", "ape", "bee"]).groupBy(v => v[0]).get("a")).toEqual(["ant", "ape"]);
  });
  it("composes comparators", async () => {
    const { comparing, thenComparing } = await import("../src/index.js");
    const compare = thenComparing(comparing<{ name: string; age: number }, string>(x => x.name), comparing(x => x.age, (a, b) => a - b));
    expect([{ name: "Ada", age: 40 }, { name: "Ada", age: 30 }].sort(compare).map(x => x.age)).toEqual([30, 40]);
  });
  it("rejects reuse of consumed streams", async () => {
    const { stream } = await import("../src/index.js");
    const values = stream([1, 2]);
    expect(values.toArray()).toEqual([1, 2]);
    expect(() => values.toArray()).toThrow("Stream has already been consumed");
  });
});

describe("linked list node invariants", () => {
  it("maintains correct head and tail through mixed operations", () => {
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
  it("exposes bidirectional iterator snapshots from list types", () => {
    const list = new LinkedList([4, 5, 6]);
    const iterator = list.listIterator(2);
    expect(iterator.previous().value).toBe(5);
    expect(iterator.next().value).toBe(5);
    const array = new ArrayList([7, 8]);
    expect(array.listIterator(1).previous().value).toBe(7);
  });
});


describe("TCF ring-buffer deque", () => {
  it("preserves order across wraparound, growth and both-end removals", () => {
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
