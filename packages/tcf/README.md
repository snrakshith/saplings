# @saplings/tcf

TCF — TypeScript Collection Framework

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
import { ArrayList, HashMap, PriorityQueue, Queue, TreeSet } from "@saplings/tcf";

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

## Install

```sh
pnpm add @saplings/tcf
```

For npm users:

```sh
npm install @saplings/tcf
```

## Development

```sh
pnpm --filter @saplings/tcf run build
pnpm --filter @saplings/tcf run typecheck
```

## Extended APIs

### Contracts and iterators

The package exports structural contracts: `IterableCollection`, `List`, `SetCollection`, `MapCollection`, `QueueCollection`, and `DequeCollection`, plus reusable `AbstractCollection`, `AbstractList`, `AbstractSet`, and `AbstractMap` base classes. `ArrayListIterator` provides bidirectional traversal over a supplied array snapshot. `ArrayList.listIterator()` and `LinkedList.listIterator()` provide mutable, fail-fast iterators with `add`, `set`, and `remove`:

```ts
import { ArrayListIterator } from "@saplings/tcf";
const iterator = new ArrayListIterator(["a", "b", "c"], 2);
iterator.previous(); // "b"
iterator.next();     // "b"
```

### Immutable snapshots

`ImmutableList`, `ImmutableSet`, and `ImmutableMap` expose read-only operations and copy their input at construction. They do not deep-freeze objects stored as values; object references remain the caller's objects.

### Stream pipelines

`stream(iterable)` creates a lazy, single-use pipeline. Intermediate operations include `map`, `filter`, `flatMap`, `distinct`, `sorted`, `take`, and `skip`. Terminal operations include `toArray`, `toSet`, `toMap`, `partition`, `joining`, `min`, `max`, `reduce`, `forEach`, `findFirst`, `anyMatch`, `allMatch`, `count`, and `groupBy`.

```ts
import { stream } from "@saplings/tcf";
const total = stream([1, 2, 2, 3, 4])
  .filter(value => value % 2 === 0)
  .distinct()
  .map(value => value * 10)
  .reduce((sum, value) => sum + value, 0); // 60
```

A stream is consumed once. Calling another terminal operation on the same stream throws, preventing accidental reuse of exhausted iterators.

### Comparator helpers

`naturalOrder`, `reverseOrder`, `comparing`, `thenComparing`, `nullsFirst`, and `nullsLast` help compose deterministic sort rules. Supply explicit comparators for domain objects and values that do not share JavaScript's primitive ordering semantics.

`MultiMap<K, V>` stores unique values per key; `BiMap<K, V>` enforces unique values and supports reverse lookup with `getKey`. `TreeMap.subMap` and `TreeSet.range` return inclusive range snapshots.

## Complexity and semantic notes

- Array-backed list insertion/removal at arbitrary positions is O(n).
- Queue head removal is amortized O(1); the deque uses a circular buffer with amortized O(1) operations at both ends. The linked list uses doubly linked nodes with O(1) end operations.
- Hash-based collections delegate equality and key semantics to native `Map`/`Set` (SameValueZero; object keys use identity).
- TreeSet and TreeMap use AVL trees, providing O(log n) lookup, insertion and deletion while retaining comparator-sorted iteration. Range queries currently return snapshots rather than live backed views.
- Immutable wrappers protect collection structure, not nested objects.
- Streams are lazy between intermediate operations and single-use; `sorted` and `groupBy` necessarily materialize data.
