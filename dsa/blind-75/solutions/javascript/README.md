# JavaScript solutions (default)

All 75 Blind 75 problems have reference implementations using modern JavaScript (ES6+) and native ES modules.

- Entry point: `index.mjs`
- Runtime: Node.js 18+ (ES modules; no third-party dependencies)
- API: named exports for functions and design-problem classes
- Signatures: standard LeetCode-style function signatures; linked-list, tree, and graph node objects are supplied by the caller.
- Complexity reference: [COMPLEXITY.md](./COMPLEXITY.md)

## Usage

```js
import { twoSum, lengthOfLIS, Trie } from './index.mjs';

console.log(twoSum([2, 7, 11, 15], 9)); // [0, 1]
console.log(lengthOfLIS([10, 9, 2, 5, 3, 7, 101, 18])); // 4

const trie = new Trie();
trie.insert('sapling');
console.log(trie.search('sapling')); // true
```

## Implementation notes

- All 75 catalog entries map to named ES-module exports in `index.mjs`.
- Uses `const`/`let`, arrow functions where appropriate, destructuring, spread syntax, and native collection types; no CommonJS `require` or `module.exports`.
- Array inputs are not mutated unless the problem convention is explicitly in-place. In-place operations include `rotate`, `reorderList`, `numIslands`, `exist`, and `findWords`; board searches restore temporary marks.
- `MedianFinder`, `Trie`, and `WordDictionary` expose the methods expected by their design problems.
- JavaScript bitwise operations use signed 32-bit semantics; `hammingWeight` normalizes its input to an unsigned 32-bit value.
