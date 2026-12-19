import { describe, expect, it } from "vitest";
import { ArrayList, Deque, HashMap, HashSet, LinkedList, Optional, PriorityQueue, Queue, Stack, TreeMap, TreeSet } from "../src/index.js";

describe("@saplings/collections", () => {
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
