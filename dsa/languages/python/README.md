# Python track

Python is the alternate implementation language. Use it to compare concise syntax and built-in data structures with the default JavaScript track.

| Need | Python |
| --- | --- |
| Key/value lookup | `dict` |
| Unique values / membership | `set` |
| Stack | `list` with `append` / `pop` |
| Queue | `collections.deque` |
| Priority queue | `heapq` (min-heap) |
| Sorting | `sorted(values)` or `values.sort()` |
| Character frequency | `collections.Counter` or a dictionary |

## Interview reminders

- Use `collections.deque` for efficient queue operations at both ends.
- `heapq` is a min-heap; negate priorities or store tuples for max-heap behavior.
- Prefer dictionary/set membership for expected O(1) lookup.
- Python integers have arbitrary precision; still respect problem constraints.
- Recursion depth can be a practical limitation for deep traversals; consider iterative traversal.
- Slicing and many collection constructors create copies.

Use type hints where they improve clarity, standard-library imports only when needed, and descriptive names. Keep the algorithm equivalent to the JavaScript version.
