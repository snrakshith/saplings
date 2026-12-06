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

## PR #99 follow-up — Batch 09 review identity and cancellation

Implementation checkpoint: `64d63866f19e8c69f80fa503eb84c208e180d769`.

- New catalog builds capture a Git checkout commit only if the source tree is clean; missing/dirty checkout is explicitly unknown. The snapshot SHA-256 pins the actual input catalog. This is build metadata, not a signed provenance attestation. New versions store immutable runtime requirements, package compatibility and dependency graph with the review digest. Approval requires current revision and exact review digest, and known source commit. The existing single-local-admin registry authority is intentionally preserved; two-person approval is not claimed. Older versions remain readable/downloadable under the existing authorization rules but are excluded from the new reviewed-candidate filter; there is no fabricated retroactive provenance. A dirty/exported source build cannot approve new versions; rebuild from a clean checkout. No automatic legacy re-registration.
- New `GET /api/batch-9/versions?purpose=golden-path` filters approved, provenance-bound and exact-review-approved versions. UI exposes this filter. The existing application wizard still binds published software releases, not template registry versions; connecting the two is a remaining acceptance/integration gate. No existing software release or installation path removed.
- `POST /api/batch-9/source` now requires `expectedDigest` for the supplied plan; the client verifies exact displayed plan and manifest hash. This is a safe data archive, not a host installation authorization. New draft registration requires `expectedReviewSha256` in addition to `expectedDigest`, and approval requires `details.reviewSha256`. Existing callers must use the new request fields. Lifecycle successor checks are transactionally fenced. Missing Node/pnpm declarations are shown as not declared, not inferred support. Package compatibility remains conservative and does not solve arbitrary semver or prove runtime compatibility.
- MCP cancellation races asynchronous host work against abort, rejects late confirmation/changed arguments and retains concurrency until the underlying operation actually settles. A host ignoring abort may still finish a side effect; synchronous CPU-bound operations cannot be preempted by this in-process guard. No mutation gets authority from retrieved documents. Budgets remain per server instance; transport-level acceptance is pending.

| Task | Current implementation / isolated evidence | Remaining acceptance |
|---|---|---|
| IDP-06-018 | Exact displayed plan canonicalized; source digest required, browser validates archive hash and manifest plan hash; registered and unregistered downloads retained | Built archive tests and HTTP/browser download, extraction, tampered manifest handling |
| IDP-06-019 | New registry snapshots pin profile, clean-checkout source commit when known, actual catalog digest, plan digest and review evidence; legacy snapshots retained | Live SQLite restart/migration/immutable snapshot checks; trusted build provenance validation |
| IDP-06-020 | Explicit digest-bound admin approval; current revision CAS, reviewed-only candidate query; rejects unknown checkout provenance and legacy evidence | Full HTTP tests and actual golden-path wizard consumption of candidate versions; independent reviewer policy if required by deployment |
| IDP-06-021 | Deprecation guidance and successor visible; successor must be reviewed-approved; transactional lineage and no deprecation of a version still referenced by deprecated versions | SQLite concurrent transition and browser warnings; migration path acceptance |
| IDP-06-022 | Actual manifest Node/pnpm/packageManager declarations and saved exact/workspace/missing/review-required matrix | Build generated profiles on supported runtime matrix; semver resolution and dependency locks |
| IDP-06-023 | Required scaffold packages exposed alongside optional reference bundles; category foundation choice preserved | Category required packages shown after preview; browser capability and compatibility acceptance |
| IDP-06-024 | Strict canonical names, known foundation/reference values and safe allowlisted validation errors | HTTP and accessibility form tests |
| IDP-06-025 | Existing bounded plain-text README/migration/docs previews retained; injection inert | Browser and setup instructions check across all profiles |
| IDP-06-031 | Existing file/package migration diff and explicit successor guidance; invalid/unreviewed replacement blocked for new deprecation | HTTP and real generated old-to-new upgrade rehearsal |
| IDP-06-032 | Existing search/tags plus required package capability tags; malformed query rejected | Browser search/filter scenarios and catalog scale |
| IDP-06-033 | Existing aggregate template/version/action counters only; preview counted after successful view construction | Persistence/restart and no source/secret audit check |
| IDP-06-035 | Host-only confirmation for executing tools, exact tool/argument digest, reject argument changes and late confirmation | Actual MCP stdio/CLI transport acceptance and host callback integration |
| IDP-06-036 | Prompt deadline/cancel response even for noncooperative async work, concurrency retained until actual settlement, bounded budgets | Real transport cancellation; process isolation for blocking or noncooperative hosts |
| IDP-06-037 | Existing hostile docs inert, default-deny host gate, late confirmation cannot dispatch | Actual MCP transport/prompt injection regression |
| IDP-06-038 | Existing manifest-only transitive Saplings graph; pinned graph in saved review evidence | Actual generated profile manifests, large graph and browser evidence; external dependency graph out of current scope |

Fresh exact-source tests on Node v22.16.0: **26/26 passed**, zero failed or skipped (14 existing domain, 4 existing MCP guard and 8 new review/cancellation cases). Reconstructed the following six files locally and verified each against the exact Git blob before running; no workspace mocks or dependency substitution in these suites:
- `console/batch-9/core.mjs`: `e9a1c369e71529d91ef725bfbfb6a7c6da4c8f8a`.
- `console/fixtures/batch-9.test.mjs`: `a65cac5c737e7afb7fd9fbea37dec3eca84e91b0`.
- `packages/mcp/src/batch-9-guard.ts`: `2b5f9c1c083ba96df6adb4a0c6847ec503b57ad0`.
- `console/fixtures/batch-9-mcp.test.mjs`: `995452baa3f932d180a4b240f4507f3a126b8645`.
- `console/batch-9/review-evidence.mjs`: `d88604be86604382c5ba5fd768439fba4e8bc906`.
- `console/test/batch-9-reviewed-evidence.test.mjs`: `6055ad92595d708046615f67916191b423ec8d41`.

Command from repository root: `node --experimental-strip-types --test console/fixtures/batch-9.test.mjs console/fixtures/batch-9-mcp.test.mjs console/test/batch-9-reviewed-evidence.test.mjs`.

The six exact-source files are the tested boundary. Node 22.16.0 is available locally, but the repository declares a newer Node version, pnpm is unavailable, and git ls-remote fails GitHub DNS resolution. Workspace compilation, archive test against built MCP, SQLite route/lifecycle integration, HTTP, browser, and actual MCP transport cancellation remain unexecuted. No new canonical task closure or CI change claimed.

Batch 09 canonical disposition: 15 Open, 0 Closed (12 P0, 3 P2; 60 original estimated hours). All 15 task requirements reviewed, 26 isolated cases passed, not 26 task closures. Run workspace acceptance after dependencies/build: `pnpm run build:mcp`, `pnpm --filter @saplings/console run typecheck`, `pnpm exec vitest run tests/console-batch-9-integration.test.mjs packages/mcp/tests/regression.test.mjs`, and `node --test console/fixtures/batch-9-archive.test.mjs`. Use a clean source checkout so source commit approval path is actually exercised. The integration fixture explicitly checks rejection in builds with unknown provenance rather than pretending to verify successful approval.

## PR #100 — compatibility, capability projection and process isolation

- IDP-06-022: PR #100 d16fa93: stable Node/pnpm and catalog package range checks in active template workspace; undeclared and unsupported syntax reported explicitly. 15 isolated logic assertions across compatibility and capability cases passed using the serialized function definitions. Full workspace/browser, generated profile build and general semver acceptance pending.
- IDP-06-023: PR #100 d16fa93: active template workspace projects required, optional and development packages from exact generated manifests for selected profile/foundation/references; existing selectors preserved. Isolated manifest classification assertion passed; browser and generated category acceptance pending.
- IDP-06-036: PR #100 a79c190: opt-in trusted host child-process runner wired to scan, quality and plugin tools; cancellation/deadline kills child and retains concurrency until close. Four exact-source isolated Node 22.16.0 tests passed after transpilation. Real MCP transport cancellation, per-request/session budget semantics and remote/descendant side-effect fencing remain.

Four exact-source isolated process tests passed in Node v22.16.0. Reconstructed source and fixture Git blob hashes: runner `3e11e4b306794c8d38b0d90b17212d3ddcecb967`, worker `224017a395754e0fde3068e3e6d39c97ed590097`, guard `2b5f9c1c083ba96df6adb4a0c6847ec503b57ad0`, test `59a0270c7d89ffb2d12a9f7b59c097e4403ee2d4`. Transpiled three TypeScript files with TypeScript transpileModule and ran `node --test console/fixtures/batch-9-isolated-host.test.mjs` in the reconstructed directory. No dependency-aware typecheck or real MCP transport test. The 15 compatibility/capability logic assertions ran in an isolated JS runtime against functions serialized into the new module, not the built Console. Process termination does not roll back external effects or kill arbitrary descendants. Existing in-process callbacks remain compatible and require cooperative cancellation.

Canonical disposition: 14 Verification pending, 1 Partial, 0 Closed.

## PR #100 — MCP SDK v2 transport cancellation

PR #100 707a66c: corrected MCP SDK v2 context.mcpReq.signal propagation; per-call dispatch/deadline and server-instance operation/concurrency budget; POSIX process-group cancellation plus invocation ID/deadline for trusted isolated host adapters. In-memory transport and actual stdio regressions committed, not run. Local cancellation code submitted; remote provider side-effect idempotency/fencing and actual SDK transport acceptance remain provider/integration gates.

SDK v2 source: https://ts.sdk.modelcontextprotocol.io/v2/servers/logging-progress-cancellation (request signal on ctx.mcpReq). The old top-level context.signal access silently missed cancellation. Actual stdio regression checks worker PID exits before deadline and subsequent operation succeeds; in-memory transport test checks callback observes abort. Both tests committed but unexecuted because workspace install/build unavailable. Remote effects cannot be rolled back by killing a child; provider adapters must enforce invocation-specific deadlines and idempotency. Canonical current disposition: 15 Verification pending, 0 Partial, 0 Closed; previous disposition above is historical.
