# JavaScript solutions (default)

This directory contains executable JavaScript reference implementations for all 75 problems in the Blind 75 catalog.

- Entry point: \`index.js\`
- Runtime: Node.js (CommonJS; no third-party dependencies)
- API: named functions and data-structure classes exported from \`module.exports\`
- Signatures: standard LeetCode-style function signatures; linked-list, tree, and graph node objects are supplied by the caller.

## Usage

\`\`\`js
const { twoSum, lengthOfLIS, Trie } = require('./index');

console.log(twoSum([2, 7, 11, 15], 9)); // [0, 1]
console.log(lengthOfLIS([10, 9, 2, 5, 3, 7, 101, 18])); // 4

const trie = new Trie();
trie.insert('sapling');
console.log(trie.search('sapling')); // true
\`\`\`

## Implementation notes

- Array inputs are not mutated unless the problem convention is explicitly in-place. The in-place problems are \`rotate\`, \`reorderList\`, \`numIslands\`, \`exist\`, and \`findWords\` (the latter two restore the board after search).
- \`merge\`, \`insert\`, and interval scheduling functions work on copied/sorted interval arrays and do not mutate the caller's interval list.
- \`cloneGraph\` returns cloned node objects with \`val\` and \`neighbors\` fields.
- \`buildTree\` returns plain \`{ val, left, right }\` objects. This is compatible with common judge TreeNode shapes.
- \`MedianFinder\` and \`Trie\` / \`WordDictionary\` expose the methods expected by their corresponding design problems.
- JavaScript bitwise operations use signed 32-bit semantics; \`hammingWeight\` normalizes the input to an unsigned 32-bit value.

## Complexity

Each solution includes an adjacent problem reference in the catalog. Time and space complexity depend on the input dimensions and are discussed in the per-problem learning notes as those are expanded. The implementation choices use standard optimal or commonly accepted approaches (hashing, two pointers, sliding windows, heaps, graph traversal, union-find, greedy, and dynamic programming).
