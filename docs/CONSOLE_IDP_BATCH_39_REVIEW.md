# Console Batch 39 — historical closure regression review

Base: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. All 15 assigned IDs are already Closed in the canonical checklist. This change adds regression protection without counting historical tasks again or altering canonical status.

| Task IDs | Existing implementation / evidence |
| --- | --- |
| IDP-02-006, IDP-02-007, IDP-02-041 | `console/src/server/software-releases.ts`, `tests/console-software-releases.test.mjs`: revision fencing, mutation history, project scope. Added privileged wrong-project ID denial and repeat-download equality assertions. |
| IDP-02-009, IDP-02-010 | `tests/mcp-source-archive.test.mjs`: deterministic TAR and per-file SHA-256. |
| IDP-02-014, IDP-02-031, IDP-02-032, IDP-02-033, IDP-02-038, IDP-02-046 | `console/src/server/catalog-components.ts`, `tests/console-catalog-components.test.mjs`: kinds, bounded insertion-stable paging, project-local edges, cycles and URL validation. |
| IDP-03-001, IDP-03-002 | `tests/console-operator-policy.test.mjs`, `tests/developer-console.test.mjs`: foreign-project creation denied, concurrent revision fencing. |
| IDP-03-003 | `console/src/web/tenants/ConfigExport.tsx`, `tests/developer-console.test.mjs`: native pair export UI and import/validation baseline. |
| IDP-03-004 | `console/src/web/tenants/environment-comparison.ts`, `tests/console-environment-comparison.test.mjs`: key-order-independent JSON comparison at array/depth boundaries; order-sensitive arrays, 200-path output cap, values excluded. |

## Verification

- Isolated Node 22.16.0 execution of the four comparison test cases (using node:test in place of Vitest): 4 passed, 0 failed. Strict standalone TypeScript check passed.
- Repository integration and browser tests were not executed: this session cannot clone the repository into the local runtime. Existing evidence is historical; added release API assertions are unexecuted.
- No CI troubleshooting or workflow changes.

Reproduce from a prepared repository checkout:

```sh
pnpm exec vitest run --config vitest.config.mts tests/console-environment-comparison.test.mjs tests/console-software-releases.test.mjs tests/mcp-source-archive.test.mjs tests/console-catalog-components.test.mjs tests/console-operator-policy.test.mjs tests/developer-console.test.mjs
```
