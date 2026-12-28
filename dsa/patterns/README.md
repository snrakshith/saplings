# Pattern Library

Use these recognition cues to generate candidate approaches. They are starting points, not rigid rules.

| Pattern | Common signals | Core question |
| --- | --- | --- |
| Hash map / set | Fast membership, complements, counts, duplicates | What information makes a repeated scan unnecessary? |
| Two pointers | Sorted arrays, pairs, palindromes, linked-list cycle | Can two positions move monotonically toward the answer? |
| Sliding window | Contiguous range with a constraint | Can the window expand/contract while maintaining an invariant? |
| Stack / monotonic stack | Nested structure, next greater/smaller, delimiters | What unresolved candidates should remain in order? |
| Binary search | Sorted data or monotonic feasibility | Can one half of the search space be discarded safely? |
| Fast & slow pointers | Cycle detection, middle node | Can different traversal speeds reveal structure? |
| Tree DFS / BFS | Hierarchical data, paths, levels | Is the answer recursive or level-by-level? |
| Heap | Repeated min/max, top K, streaming selection | Do I need efficient access to one extreme? |
| Backtracking | Combinations, permutations, valid configurations | What choices are available, and how do I undo one? |
| Graph traversal | Connectivity, reachability, components | What are the vertices, edges, and visited rules? |
| Topological sort | Directed dependencies | Which nodes have no remaining prerequisites? |
| Union-Find | Dynamic connectivity / merging | Can connected components be maintained as sets? |
| 1-D DP | Best answer over a prefix or sequence | What smaller state determines the current state? |
| 2-D DP | Two sequences, grids, interval/state pairs | What do the indices represent, and what are transitions? |
| Greedy | Local choice with a global objective | Can I prove the local choice is safe? |
| Intervals | Overlapping ranges, scheduling | What ordering makes overlap decisions local? |
| Bit manipulation | Parity, subsets, XOR, bit flags | Can binary representation encode the needed state? |

## Reusable explanation template

1. **Signal:** Which words or constraints suggest this pattern?
2. **State:** What variables/data structures represent current knowledge?
3. **Invariant:** What must remain true after each step?
4. **Transition:** How does state change?
5. **Termination:** Why does the algorithm stop and why is the result complete?
6. **Cost:** How much time and extra memory are used?

Keep explanations language-independent and provide paired JavaScript and Python code for every completed lesson.
