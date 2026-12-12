# T01 — foundation and persistence increment

Base: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (merged PR #131). Scope: batches 1 and 3, eight Partial tasks. No other track status changes. This is a development increment, not a qualification report.

| Task | Change / remaining gate |
| --- | --- |
| PFA-01-09 | Broadened text-path audit to additional build, database and script formats and Windows separators. Full tracked-text audit and obsolete-reference remediation outstanding. |
| PFA-01-12 | Existing canonical dashboard retained. Remaining service/application metadata and staged rollout UI plus integrated browser verification outstanding; coordinate T05/T09. |
| PFA-01-13 | Existing authorized routes retained; SDK transition and reconciliation guards hardened. Remaining OTA serving and concrete lifecycle provider behavior outstanding; coordinate owning tracks. |
| PFA-01-15 | Expanded regression inputs; full frozen install/build, browser and isolated PostgreSQL verification outstanding. |
| PFA-03-03 | Added journal domain/kind, lease, independent approval and event shape invariants plus inventory/activity indexes; SQLite write guards and PostgreSQL constraints. Other delivery-provider persistence remains open. |
| PFA-03-04 | Registered additive migration 21 without modifying historical migration digests. Run reviewed disposable database migration and upgrade qualification before rollout. Invalid existing rows must be investigated, never silently repaired. |
| PFA-03-07 | PostgreSQL reconciliation alias now delegates to the canonical scoped SDK method; revision guards apply to transitions. Further consumer inventory and end-to-end verification outstanding. |
| PFA-03-15 | PostgreSQL contract now tests concurrent migration, invalid direct SQL, stale lease after repository recreation, same-scope idempotency and cross-environment denial. Full crash/restart and dual-store verification outstanding. |

Run from a clean checkout: `pnpm install --frozen-lockfile`, `pnpm run verify:podium-delivery-parity`, and the existing manual disposable PostgreSQL qualification. No live resource access or CI trigger changes. Tests authored, execution not established at commit time. Do not mark any of the eight tasks Implemented solely from this increment. Baseline: T01 22/30, overall 99/180 (55%), 81 Partial, zero Planned.

## SQLite recovery regression

Added a file-backed SQLite test that closes and reopens the journal after an in-flight claim, advances the test clock beyond the lease, checks the unknown outcome, rejects stale settlement and confirms idempotency and cross-environment isolation. Direct SQL invalid lease, self-approval, wrong-domain and malformed-event writes are rejected. This test is authored, not executed. Local environment check: Node v22.16.0, pnpm unavailable, GitHub DNS resolution failed. Full workspace and disposable PostgreSQL qualification remain outstanding.

## Mock-infrastructure development checkpoint

Added a test-only, durable SQLite mock provider with strict test/development scope, immutable receipt digests, fencing, simulated observation outage and independent recovery. It is never imported by production composition. The loopback HTTP regression drives the real scoped SDK, router, repositories, worker, reconciliation, diagnostics, dashboard and all nine operation kinds; it simulates provider receipts, not real OTA asset serving, database provisioning, store publication or live resource lifecycle. It asserts denial, redaction, idempotency and no redispatch. UI clears stale totals while a refreshed inventory is loading. Both new tests are included in the existing delivery qualification command. The local dependency-free fixture test can run without pnpm: `node --test platforms/podium/tests/t01-mock-infrastructure.test.mjs`.

Keep the mock development and native qualification evidence separate. Current status remains 22/30 until integrated HTTP/browser, full tracked-text audit, migration and persistence acceptance run; remaining real product functionality must not be relabeled as merely external blockers. No automatic CI trigger change or new dependency.

## SDK consolidation and additional mock-backed integration

PFA-03-07 development closure: single SDK implementation and stable package export, browser/CLI use canonical client, compatibility inventory/reconcile aliases delegate to the same methods, domain requests reuse the common transport and reject unknown kinds. Complete tree inspection found zero retired root/runtime paths; only one delivery SDK implementation plus a re-export. The HTTP fixture now also covers website approval/build/read-back/selection using existing `InMemoryStorage` and the real website worker. This is not live infrastructure qualification. Standalone mock test: 1/1 passed on Node 22.16.0, source blob a35224382aafe66a5d44f279c6b3b1dc83f20402 and test blob 7c06feb83d1301b92e28b866e52b7b9a49ab87cc matched the committed files. SDK alias, integrated HTTP, browser and PostgreSQL tests authored but not executed. Full checkout remains blocked by DNS and missing pnpm. Updated development counts: Batch 1 11/15, Batch 3 12/15, T01 23/30 (76.7%), global 100/180 (55.6%); 80 Partial, 0 Planned. Seven T01 tasks remain open. The earlier eight-Partial checkpoint is historical.

## Canonical Altair service metadata

Added immutable, scoped service registration to the existing RuntimeRepository, SQLite and PostgreSQL (migration 22), canonical typed SDK, authorized routes and Podium service registration UI. Database and scheduled-job proposals can reference a registered service; admission and database guards deny unregistered and foreign-scope references. No separate identity registry or credential access is created. This advances PFA-01-12/13 and PFA-03-03/04. The existing integration and PostgreSQL contracts now cover registration, idempotency, scope and resource linkage; authored, not executed. Native lifecycle, per-service grants/credential binding, full browser and migration qualification remain separate; no task status change in this increment.

## Verified isolated development evidence

Node 22.16.0, exact Git blob copies, TypeScript transpileModule for the isolated modules (not workspace typecheck): 5 tests passed, 0 failed. Mock provider source a35224382aafe66a5d44f279c6b3b1dc83f20402 / test 7c06feb83d1301b92e28b866e52b7b9a49ab87cc; service profile source a2fcc8d623696c6d4c942759df4aa9bc19e7c485 / test b9cfd9f8ff37097aefa2587d025477605b6e2611; InputError source 2ad20b7f71d3ae59e21659f9660bee73348fc22e; migration runner source af304479e67519182353cfcf46754c9654406b77 / test a326d078ff43f8100c3d57b5e76e4e8e513cb86e. SQLite schema tests execute actual SQLite. Mock migration tests validate migration sequencing, digest mismatch, downgrade, rollback and retry; they do not execute real PostgreSQL DDL. Registry entries 1–20 exactly match the merged base registry; migrations 21/22 are additive. Self-review of source, not independent human approval. Full workspace install/build, HTTP/browser and disposable PostgreSQL qualification unexecuted (GitHub DNS and missing pnpm/psql).

| Task | Development status | Next gate |
| --- | --- | --- |
| PFA-01-09 | Partial | Full tracked-text audit, remedy obsolete active references. |
| PFA-01-12 | Partial | Browser qualification; mobile staged rollout/asset behavior coordinated with T05 and remaining dashboard parity. |
| PFA-01-13 | Partial | Actual integrated API/OTA serving and lifecycle verification; fixture receipt is not a provider implementation. |
| PFA-01-15 | Partial | Frozen workspace install, build and regression execution. |
| PFA-03-03 | Implemented | Canonical schema design complete; provider-specific schemas remain with owning tracks and native verification separate. |
| PFA-03-04 | Implemented | Additive migration source reviewed and committed; native fresh/upgrade execution and human review still required before rollout. |
| PFA-03-07 | Implemented | Canonical SDK implementation consolidated; full workspace test execution pending. |
| PFA-03-15 | Partial | Full integrated SQLite restart and disposable PostgreSQL recovery contract execution. |

Current development counts: Batch 1 11/15 (73.3%), Batch 3 14/15 (93.3%), T01 25/30 (83.3%); overall 102/180 (56.7%). The requested 100% target has not yet been achieved. Earlier baseline sections are historical. The full mock-backed HTTP suite can be run with existing delivery qualification command after workspace build. No additional CI trigger, dependency, credential or live infrastructure mutation.

## OTA serving development increment

Added independent read-only OTA manifest/asset origin and opt-in loopback host entrypoint, using existing signed manifest verifier and storage adapter contract. Fixed host bindings select project, tenant, application profile, repository, platform, channel and runtime. Only an independently selected successful operation's signed record is served. Asset bytes are verified against signed hashes on every read. No arbitrary host paths or public control-plane mutations. A loopback regression stages a real signed manifest using mock storage and tests serving, tampering, scope/profile binding, wrong client platform, and corrupt bytes. UI now distinguishes requested rollout from active distribution. Current-selection-only asset retention, concrete durable publication/rollout selection, native Expo compatibility and live host wiring remain open; test-only source injection is not a native selection implementation. This advances PFA-01-12/13 without changing statuses yet.
