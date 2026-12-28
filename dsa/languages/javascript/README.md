# JavaScript track (default)

Examples target modern Node.js and use clear, interview-friendly syntax.

| Need | JavaScript |
| --- | --- |
| Key/value lookup | `Map` |
| Unique values / membership | `Set` |
| Stack | Array with `push` / `pop` |
| Queue | Array with a head index; avoid repeated `shift()` in large loops |
| Priority queue | Binary heap when no runtime/library implementation is available |
| Numeric sorting | `array.sort((a, b) => a - b)` |
| Character frequency | `Map` or a fixed-size array for constrained alphabets |

## Interview reminders

- `Array.prototype.sort()` is lexicographic by default; provide a numeric comparator.
- `Map` and `Set` provide expected O(1) lookup.
- Strings are immutable. Build output with arrays and `join('')` when appropriate.
- Use `Number.POSITIVE_INFINITY` / `Number.NEGATIVE_INFINITY` as suitable sentinels.
- Prefer a queue head index over `shift()` to avoid O(n) front-removal.
- Integers are safely represented only through `Number.MAX_SAFE_INTEGER`.

Use named functions, descriptive variables, and comments for invariants rather than narrating every line. State whether the solution mutates its input.
