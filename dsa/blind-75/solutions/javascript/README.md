# JavaScript solutions (default)

This directory contains JavaScript reference implementations for all 75 problems in the Blind 75 catalog.

- Entry point: \`index.js\`
- Runtime: Node.js (CommonJS; no third-party dependencies)
- API: named functions and data-structure classes exported from \`module.exports\`
- Signatures: standard LeetCode-style function signatures; linked-list, tree, and graph node objects are supplied by the caller.
- Complexity reference: [COMPLEXITY.md](./COMPLEXITY.md)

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

- All 75 catalog entries point to their JavaScript export(s) in \`index.js\`.
- Array inputs are not mutated unless the problem convention is explicitly in-place. In-place operations include \`rotate\`, \`reorderList\`, \`numIslands\`, \`exist\`, and \`findWords\`; the backtracking board searches restore their temporary marks.
- \`merge\`, \`insert\`, and interval scheduling functions work on copied/sorted interval arrays and do not mutate the caller's interval list.
- \`cloneGraph\` returns cloned node objects with \`val\` and \`neighbors\` fields.
- \`buildTree\` returns plain \`{ val, left, right }\` objects, compatible with common judge TreeNode shapes.
- \`MedianFinder\`, \`Trie\`, and \`WordDictionary\` expose the methods expected by their design problems.
- JavaScript bitwise operations use signed 32-bit semantics; \`hammingWeight\` normalizes its input to an unsigned 32-bit value.

