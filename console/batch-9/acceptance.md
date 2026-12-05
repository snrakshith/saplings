# Batch 9 — isolated coordinator handoff

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. Scope: IDP-06-018, 019–025, 031–033, 035–038 only. Shared entry points are not edited in this branch; apply `console/batch-9/integration.patch` from the repository root after inspecting conflicts with other batches. The patch includes the existing scaffold preview, catalog workspace, authorization/store/router and MCP server registration. Generated plans remain data; no shell commands execute.

## Evidence and disposition

| ID | Implementation | Independent evidence | Closure |
|---|---|---|---|
| 018 | Existing canonical source archive reused; exact displayed plan, digest-checked browser download | Archive regression added, not executed | pending |
| 019 | SQLite immutable version snapshots, optimistic revision | domain case passed | partial |
| 020 | Admin-only draft approval | domain case passed | partial |
| 021 | Approved → deprecated → retired | domain case passed | partial |
| 022 | Actual package manifest requirements against snapshot; exact/workspace/missing/review-required | domain case passed | partial |
| 023 | Existing canonical reference bundles/foundation selection | domain case passed | partial |
| 024 | Schema-driven form, strict server validation | domain case passed | partial |
| 025 | Bounded plain-text docs | domain case passed | partial |
| 031 | Guidance and file/package differences | domain case passed | partial |
| 032 | Search and tag intersection | domain case passed | partial |
| 033 | Durable aggregate version preview/download counters, no arguments | domain case passed | partial |
| 035 | Host-only confirmation of exact mutation arguments, one-use gate primitive | domain + Node guard tests passed | partial |
| 036 | Count/concurrency/deadline budgets, cooperative cancellation | domain + Node guard tests passed | partial |
| 037 | Untrusted template output cannot authorize an executing tool | domain + Node guard tests passed | partial |
| 038 | Actual transitive Saplings dependency graph incl. cycles/missing nodes | domain case passed | partial |

14 domain cases ran directly in the isolated JavaScript execution environment using the same function definitions serialized into core.mjs and the same test cases serialized into batch-9.test.mjs. 14 passed, 0 failed. Four Node v22.16.0 tests ran locally against the copied new MCP guard (git blob 650c068e1515b22eec345021eee4ba786def513b): 4 passed, 0 failed. Local GitHub DNS was unavailable; full repository checkout, pnpm build, SQLite route integration, browser tests, MCP transport cancellation and archive test against built package were not run. No tracker closure is claimed.

## Coordinator checks

- Inspect and apply integration patch; reconcile shared anchors with other batches rather than overwriting them.
- Run `node --test console/fixtures/batch-9.test.mjs` and `node --experimental-strip-types --test console/fixtures/batch-9-mcp.test.mjs`.
- Build the existing MCP package, then run `node --test console/fixtures/batch-9-archive.test.mjs` and the existing Console typecheck/build; exercise all 15 flows via HTTP/browser and verify persistence across restart.
- Validate actual MCP SDK callback cancellation signal and provide a trusted host confirmation callback for local executing tools; the default denies. A provider ignoring abort cannot be forcibly stopped by this guard. Existing providers' signal propagation and actual transport cancellation remain unverified.
- Compatibility is intentionally conservative, not a general semver solver. Registered versions preserve exact reviewed source, not arbitrary re-parameterization of historical versions. Usage counts successful server-side preview/download responses, not confirmed browser saves.
- Verify the Console build/deployment retains `console/batch-9/core.mjs` alongside the server output. No manifest/workflow or canonical tracker changes.
