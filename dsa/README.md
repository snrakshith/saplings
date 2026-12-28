# Data Structures & Algorithms

A focused, self-paced DSA curriculum built around the **Blind 75** interview problem set. JavaScript (ES6+ / ES modules) is the default implementation track, with Python 3 available as the alternate.

## Language selection

- **JavaScript is the default active language.** Start with the JavaScript solution.
- Switch to **Python** whenever you want to practise the same problem in Python.
- A language switch should change only code and language-specific notes; shared problem explanations and learner progress remain the same.
- If rendered in a learning UI later, implement mutually exclusive language tabs with JavaScript selected initially.

## Learning path

1. Read the [study guide](./STUDY-GUIDE.md).
2. Work through the [Blind 75 index](./blind-75/README.md) in topic order.
3. Attempt each problem before opening the [JavaScript solution](./blind-75/solutions/javascript/README.md) or its [Python equivalent](./blind-75/solutions/python/README.md).
4. Learn reusable techniques in [Patterns](./patterns/README.md).
5. Refer to the [JavaScript guide](./languages/javascript/README.md) or [Python guide](./languages/python/README.md).

## Structure

- `blind-75/` — problem checklist, machine-readable catalog, and reference solutions for all 75 problems in both languages.
- `blind-75/solutions/javascript/` — dependency-free ES-module JavaScript implementations and complexity reference.
- `patterns/` — reusable algorithmic techniques and recognition cues.
- `languages/` — language-specific conventions and implementation guidance.
- `STUDY-GUIDE.md` — repeatable problem-solving workflow and suggested schedule.

## Scope and attribution

Blind 75 is a curated set of interview practice problems. This folder provides an independent study guide and problem references; it is not affiliated with or endorsed by the original list's author or any interview platform. Problem titles are references, not reproduced proprietary problem statements. Use your preferred coding-practice platform for full prompts.

## Contribution convention

The JavaScript solutions are centralized in `blind-75/solutions/javascript/index.mjs` so learners can run them from one entry point. Keep shared explanations and complexity notes separate from language implementations. Keep both language implementations aligned in algorithm choice, edge-case behavior, and problem coverage.
