# @saplings/collections

A dependency-free, TypeScript-first collection library inspired by Java's Collection Framework. It provides familiar data structures with generic types, iterability, predictable semantics, and no runtime dependencies.

## Included structures

| Java-inspired type | TypeScript export | Notes |
| --- | --- | --- |
| ArrayList | `ArrayList<T>` | Resizable indexed list |
| LinkedList | `LinkedList<T>` | Double-ended list operations |
| Stack | `Stack<T>` | LIFO |
| Queue | `Queue<T>` | FIFO |
| Deque | `Deque<T>` | Double-ended queue |
| HashSet | `HashSet<T>` | Unique values, insertion order |
| LinkedHashSet | `LinkedHashSet<T>` | Explicit insertion-order set name |
| TreeSet | `TreeSet<T>` | Comparator-sorted unique values |
| HashMap | `HashMap<K, V>` | Key/value map |
| LinkedHashMap | `LinkedHashMap<K, V>` | Explicit insertion-order map name |
| TreeMap | `TreeMap<K, V>` | Comparator-sorted keys |
| PriorityQueue | `PriorityQueue<T>` | Binary min-heap by default |
| Optional | `Optional<T>` | Nullable-value wrapper |

## Usage

```ts
import { ArrayList, HashMap, PriorityQueue, Queue, TreeSet } from "@saplings/collections";

const names = new ArrayList(["Ada", "Grace"]);
names.add("Linus");
console.log(names.get(0)); // Ada

const jobs = new PriorityQueue<number>((a, b) => a - b, [8, 2, 5]);
console.log(jobs.poll()); // 2

const tags = new TreeSet<string>((a, b) => a.localeCompare(b));
tags.add("typescript");
tags.add("java");

const counts = new HashMap<string, number>();
counts.set("visits", 1);
counts.set("visits", counts.getOrDefault("visits", 0) + 1);

const queue = new Queue<string>();
queue.offer("first");
console.log(queue.poll()); // first
```

## Semantics

- Iteration is supported with `for...of` on collection types.
- `HashSet` and `HashMap` use JavaScript SameValueZero key equality (object keys compare by identity).
- Sorted collections accept a comparator; the default comparator is intended for primitive, mutually comparable values.
- `PriorityQueue` iterates in priority order without mutating the original queue.
- Empty queue/stack/deque reads return `undefined`; use `Optional` when an explicit optional abstraction is preferred.
- This is a TypeScript-native API inspired by Java, not a drop-in implementation of every Java interface or concurrency contract.

## Development

```sh
pnpm --filter @saplings/collections run build
pnpm --filter @saplings/collections run typecheck
```
