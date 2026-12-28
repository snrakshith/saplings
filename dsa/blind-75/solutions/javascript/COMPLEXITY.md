# JavaScript complexity reference

The bounds below describe the standard implementations in \`index.js\`. Let \(n\) be the number of input elements, \(m\) a second input length, \(V\) vertices, \(E\) edges, \(R \times C\) a grid, and \(W\) the total number of characters across dictionary words. Auxiliary space excludes returned output unless noted.

| # | Problem | Time | Auxiliary space |
|---:|---|---:|---:|
| 1 | Two Sum | O(n) average | O(n) |
| 2 | Contains Duplicate | O(n) average | O(n) |
| 3 | Valid Anagram | O(n) | O(1) for lowercase alphabet |
| 4 | Group Anagrams | O(n · k) | O(n · k) |
| 5 | Top K Frequent Elements | O(n log n) | O(n) |
| 6 | Product of Array Except Self | O(n) | O(1) extra (output excluded) |
| 7 | Valid Sudoku | O(1) for 9×9 board | O(1) |
| 8 | Encode and Decode Strings | O(total characters) | O(total characters) |
| 9 | Longest Consecutive Sequence | O(n) average | O(n) |
| 10 | Valid Palindrome | O(n) | O(1) |
| 11 | 3Sum | O(n²) | O(n) sorting copy, excluding output |
| 12 | Container With Most Water | O(n) | O(1) |
| 13 | Best Time to Buy and Sell Stock | O(n) | O(1) |
| 14 | Longest Substring Without Repeating Characters | O(n) | O(min(n, alphabet)) |
| 15 | Longest Repeating Character Replacement | O(n) | O(1) for fixed alphabet |
| 16 | Minimum Window Substring | O(n + m) | O(m) |
| 17 | Valid Parentheses | O(n) | O(n) |
| 18 | Find Minimum in Rotated Sorted Array | O(log n) | O(1) |
| 19 | Search in Rotated Sorted Array | O(log n) | O(1) |
| 20 | Reverse Linked List | O(n) | O(1) |
| 21 | Linked List Cycle | O(n) | O(1) |
| 22 | Merge Two Sorted Lists | O(n + m) | O(1) |
| 23 | Merge K Sorted Lists | O(N log k) | O(k) |
| 24 | Remove Nth Node From End of List | O(n) | O(1) |
| 25 | Reorder List | O(n) | O(1) |
| 26 | Maximum Depth of Binary Tree | O(n) | O(h) recursion |
| 27 | Same Tree | O(n) | O(h) recursion |
| 28 | Invert Binary Tree | O(n) | O(h) recursion |
| 29 | Subtree of Another Tree | O(n · m) worst case | O(h) recursion |
| 30 | Lowest Common Ancestor of a Binary Tree | O(n) | O(h) recursion |
| 31 | Binary Tree Level Order Traversal | O(n) | O(n) |
| 32 | Binary Tree Right Side View | O(n) | O(n) |
| 33 | Count Good Nodes in Binary Tree | O(n) | O(h) recursion |
| 34 | Validate Binary Search Tree | O(n) | O(h) recursion |
| 35 | Kth Smallest Element in a BST | O(h + k) | O(h) |
| 36 | Construct Binary Tree from Preorder and Inorder | O(n) | O(n) |
| 37 | Binary Tree Maximum Path Sum | O(n) | O(h) recursion |
| 38 | Implement Trie | O(L) per operation | O(total inserted characters) |
| 39 | Design Add and Search Words | O(L) add; O(26^L) worst-case wildcard search | O(total inserted characters) |
| 40 | Word Search II | O(R·C·4^L) worst case, pruned by trie | O(W + L) |
| 41 | Find Median from Data Stream | O(log n) add; O(1) median | O(n) |
| 42 | Task Scheduler | O(n + u) | O(u) |
| 43 | Combination Sum | O(2^n) worst case | O(target/minCandidate) recursion, excluding output |
| 44 | Word Search | O(R·C·4^L) | O(L) |
| 45 | Palindrome Partitioning | O(n·2^n) worst case | O(n) recursion, excluding output |
| 46 | Letter Combinations of a Phone Number | O(4^n · n) | O(n) recursion, excluding output |
| 47 | Number of Islands | O(R·C) | O(R·C) worst-case recursion |
| 48 | Clone Graph | O(V + E) | O(V) |
| 49 | Pacific Atlantic Water Flow | O(R·C) | O(R·C) |
| 50 | Course Schedule | O(V + E) | O(V + E) |
| 51 | Course Schedule II | O(V + E) | O(V + E) |
| 52 | Graph Valid Tree | O(V + E·α(V)) | O(V) |
| 53 | Number of Connected Components | O(V + E·α(V)) | O(V) |
| 54 | Alien Dictionary | O(C + U + A) | O(U + A) |
| 55 | Reconstruct Itinerary | O(E log E) | O(E) |
| 56 | Min Cost to Connect All Points | O(V²) | O(V) |
| 57 | Climbing Stairs | O(n) | O(1) |
| 58 | Coin Change | O(amount · coins) | O(amount) |
| 59 | Longest Increasing Subsequence | O(n log n) | O(n) |
| 60 | Longest Common Subsequence | O(n·m) | O(m) |
| 61 | Word Break | O(n²) substring checks (plus slicing costs) | O(n + dictionary) |
| 62 | Combination Sum IV | O(target · n) | O(target) |
| 63 | House Robber | O(n) | O(1) |
| 64 | House Robber II | O(n) | O(1) |
| 65 | Decode Ways | O(n) | O(1) |
| 66 | Jump Game | O(n) | O(1) |
| 67 | Gas Station | O(n) | O(1) |
| 68 | Insert Interval | O(n) | O(n) output |
| 69 | Merge Intervals | O(n log n) | O(n) |
| 70 | Non-overlapping Intervals | O(n log n) | O(n) sorting copy |
| 71 | Meeting Rooms | O(n log n) | O(n) sorting copy |
| 72 | Meeting Rooms II | O(n log n) | O(n) |
| 73 | Rotate Image | O(n²) | O(1) |
| 74 | Spiral Matrix | O(R·C) | O(1) excluding output |
| 75 | Number of 1 Bits / Counting Bits | O(1) per 32-bit value / O(n) | O(1) / O(n) output |

Here \(k\) is the number of lists, \(N\) their total number of nodes, \(h\) tree height, \(L\) word length, \(u\) distinct task types, \(C\) total input characters, \(U\) unique graph symbols, and \(A\) graph precedence edges. Bounds assume the usual problem constraints (for example, lowercase English letters where the problem specifies them).
