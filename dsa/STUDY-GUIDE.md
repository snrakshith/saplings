# DSA Study Guide

## The problem-solving loop

1. **Restate the problem.** Identify inputs, outputs, constraints, and whether input may be empty, duplicated, sorted, or mutated.
2. **Work a small example by hand.** Include a normal case, a boundary case, and an adversarial case.
3. **Start with brute force.** State its time and space complexity to establish a correctness baseline.
4. **Look for structure.** Ask whether hashing, two pointers, a sliding window, a stack, binary search, traversal, a heap, or dynamic programming fits.
5. **Explain the invariant.** Describe what remains true after each loop iteration or recursive call.
6. **Implement in JavaScript first.** JavaScript is the default language in this curriculum. Switch to Python to compare when useful.
7. **Test deliberately.** Cover empty/minimum input, one element, duplicates, negative values, boundaries, and large inputs where relevant.
8. **Analyze complexity.** Include sorting, recursion, and auxiliary data structures.
9. **Re-implement from memory.** Revisit after one day, one week, and one month.

## Suggested 6-week schedule

| Week | Focus | Target |
| --- | --- | --- |
| 1 | Arrays & hashing, two pointers | Maps, sets, sorting, pointer invariants |
| 2 | Sliding window, stack, binary search | Contiguous ranges and monotonic search spaces |
| 3 | Linked lists, trees, tries | Pointer manipulation, recursion, traversal |
| 4 | Heap, backtracking, graphs | Frontier structures and state-space exploration |
| 5 | Advanced graphs, 1-D and 2-D DP | Dependencies, subproblems, state transitions |
| 6 | Greedy, intervals, math, bit manipulation | Consolidation and timed reviews |

The schedule is a guide, not a deadline. Spend longer on a pattern when you cannot explain its invariant without notes.

## A strong solution explanation

- Key observation that makes the optimized approach possible.
- Why the selected data structure fits the required operations.
- Short walkthrough showing state changes.
- Correctness argument (invariant or induction).
- Time and auxiliary-space complexity.
- Edge cases and common implementation mistakes.
- Equivalent JavaScript and Python implementations.

## Review checklist

- [ ] I can explain the approach without reading the solution.
- [ ] I can derive it from the constraints.
- [ ] I can state and defend the loop/recursion invariant.
- [ ] I can implement it in JavaScript independently.
- [ ] I can switch to Python and explain meaningful syntax differences.
- [ ] I tested boundaries and can justify complexity.
