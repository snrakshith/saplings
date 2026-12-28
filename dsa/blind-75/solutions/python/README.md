# Python solutions (alternate language)

All 75 Blind 75 problems have reference implementations in `solutions.py`.

- Runtime: Python 3.9+
- Dependencies: Python standard library only
- API: LeetCode-style function signatures and design-problem classes
- Complexity reference: [COMPLEXITY.md](./COMPLEXITY.md)

## Usage

```python
from solutions import twoSum, lengthOfLIS, Trie

print(twoSum([2, 7, 11, 15], 9))  # [0, 1]
print(lengthOfLIS([10, 9, 2, 5, 3, 7, 101, 18]))  # 4

trie = Trie()
trie.insert("sapling")
print(trie.search("sapling"))  # True
```

## Implementation notes

- Inputs follow common LeetCode conventions. Linked-list, tree, and graph node objects are supplied by the caller.
- The Python `Trie`, `WordDictionary`, and `MedianFinder` classes implement the design-problem APIs.
- Some algorithms intentionally mutate input structures where that is the standard problem contract, including `reorderList`, `numIslands`, `rotate`, `exist`, and `findWords`.
- Only Python's standard library is used.
