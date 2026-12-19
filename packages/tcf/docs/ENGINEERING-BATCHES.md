# TCF Engineering Batches

TCF is developed as one cohesive TypeScript package: `@saplings/tcf` in `packages/tcf/`. Batches are ordered to establish correctness and core complexity guarantees before adding breadth.

## Batch status

| Batch | Scope | Status |
| --- | --- | --- |
| TCF-01 | Core collection performance: linked list invariants and circular-buffer deque; end operations amortized O(1) | Implemented |
| TCF-02 | Collection algorithms: binary search, reverse, rotate, shuffle, frequency, min/max | Implemented |
| TCF-03 | Mutable Java-style ListIterator: add, set, remove, cursor/index rules, fail-fast concurrent modification detection | Next |
| TCF-04 | Complete structural contracts and reusable abstract base classes; align all concrete collections with contracts | Planned |
| TCF-05 | Ordered collections: balanced-tree TreeSet/TreeMap with logarithmic search/update and range views | Planned |
| TCF-06 | Map/set extensions: MultiMap, BiMap, ArrayDeque aliases, entry/key/value views and bulk operations | Planned |
| TCF-07 | Collection streams and optional APIs: primitive terminal helpers, collectors, partitioning, joining, robust empty/null semantics | Planned |
| TCF-08 | Quality and release readiness: property-based/randomized tests, complexity/benchmark suite, API/export audit, package build/typecheck and npm pack verification | Planned |

## Engineering acceptance criteria

- Public APIs are exported from the package root and documented with examples.
- Tests cover empty/singleton/boundary cases, duplicate values, custom comparators, and mutation during iteration.
- Complexity claims must match the actual data structure; avoid describing sorted arrays as balanced trees or snapshot iterators as mutable.
- No compatibility shim or second package is introduced for the rename: the canonical workspace directory and package identity are both TCF.
- CI must pass package build, typecheck, tests, workspace integration and npm packaging before merge. A green PR status is the source of truth; local validation must not be inferred.

## Naming

- Workspace directory: `packages/tcf`
- npm package: `@saplings/tcf`
- Public documentation title: **TCF — TypeScript Collection Framework**
