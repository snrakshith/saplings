# Batch 8 — acceptance evidence

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. No canonical tracker changes.

## Executed
15/15 independent cases passed in an isolated JavaScript runtime. The new module's executable statements and pinned SDK workload/lifecycle/mock source were run with TypeScript annotations removed. The committed Vitest file contains the same test bodies. Node/Vitest, workspace typecheck, HTTP, SQLite integration and live providers were NOT run: direct repository cloning and dependency resolution are unavailable in this environment. These are behavioral results, not production acceptance.

- PASS — IDP-09-017 five AWS services
- PASS — IDP-09-018 bounded service pagination
- PASS — IDP-09-019 account region and response isolation
- PASS — IDP-09-020 dependency relationships and cycle detection
- PASS — IDP-09-021 health requires current generation and replicas
- PASS — IDP-09-022 only configured namespaces
- PASS — IDP-09-023 rollout deadline and uncertain state
- PASS — IDP-09-024 independently approved rollback verifies restored digest and match
- PASS — IDP-09-025 remediation preview is current and read only
- PASS — IDP-09-026 keyset history bounded and scoped
- PASS — IDP-09-027 partial timeout before-apply and drift faults
- PASS — IDP-09-028 retry same operation does not duplicate mutation
- PASS — IDP-09-029 interrupted deployment observed recovery without new write
- PASS — IDP-09-044 development-only actor cannot deploy production
- PASS — IDP-09-046 concurrent worker CAS and active fencing guard

## Coordinator integration
- From repository root: inspect and apply/rebase `console/batches/batch-8/integration.patch`. It adds read-only history, health, namespaces, remediation and rollback views to the existing authorized GET target path, extends existing SQLite history, and allows optional Kubernetes diagnostics injection. It is intentionally NOT applied to shared files.
- Supply `createKubernetesDiagnostics` using the existing trusted runner and bindings when constructing Console; use `readinessRunner` at provider construction, keeping the existing process deadline and writer lock. No context is accepted from browser requests.
- AWS reader accepts trusted service-specific provider callbacks and an explicit account/region allowlist. Wire it to a server-owned project/environment binding before exposing it through HTTP. The AWS fixture is synthetic; no live adapter or AWS route is claimed. Build graph from authorized inventory only; no cross-account joins.
- Remediation preview gives resource-level reapply candidates and reason, not an exact field-by-field observed diff (SDK provides only boolean match). Rollback uses provider match contract, not independent live cluster evidence. Live Kubernetes idempotency ledger and distributed fencing are not implemented; the existing SDK CAS and host lock must be retained.
- Run after workspace build: `pnpm exec vitest run tests/console-infrastructure-batch8.test.mjs tests/console-infrastructure.test.mjs tests/infra-lifecycle.test.mjs`; also Console typecheck. Validate patch applicability, real SQLite history, HTTP grants, actual timeout, live/provider fencing as appropriate.
- Do not mark tasks closed until the coordinator verifies the applicable missing integration acceptance. No CI or workflows were modified.

## PR #99 follow-up — Batch 08 implementation and fresh evidence

Implementation checkpoint `ac485f2ce70e44e836a7c2eaa6a6411c29021d4f`. The historical integration patch is superseded by the active route wiring in PR #99. The AWS graph is admin-only, limited to one configured account and region, maximum 10 calls/500 resources plus up to 100 host-declared workload bindings. Incomplete service pages are reported; workload declarations are not discovered live. Signed cursors reject tampering; endpoint/token changes invalidate previous cursors (signatures do not encrypt provider tokens). Example optional host configuration: `"workloads":[{"scope":{"account":"111111111111","region":"ap-south-1"},"target":{"project":"portal","environment":"development","namespace":"portal-app","name":"api"},"clusterId":"eks-01"}]`. Real AWS broker implementation remains separate.

Kubernetes read-only diagnostics use a five-second process deadline per command. Rollback API requires healthy observed current generation, expected immutable image and consistent provider match/revision; declared-field diff returns only paths and classifications, max 100 differences per resource, not raw observed values. Readiness and failed conditions are fail-closed. The active Kubernetes provider now uses a SQLite dispatch journal with durable claimed/completed/unknown state and current applying revision/workload/binding validation. Claimed/unknown never redispatch; completed replay still requires controller observation. This is single-host at-most-once dispatch, not distributed exactly-once or a substitute for the writer lock. Include journal in coordinated backups; no automatic prune of unresolved claims.

| Task | Current evidence | Remaining acceptance |
|---|---|---|
| IDP-09-017 | Existing five-service fixture reviewed | Rerun historical fixture |
| IDP-09-018 | Signed endpoint/credential-bound service cursors; graph collector 4/4 | Signed reader/HTTP and key rotation acceptance |
| IDP-09-019 | Exact scope allowlist; collector rejects cross-account/region/service rows | HTTP and real provider authorization |
| IDP-09-020 | Bounded graph API/UI; explicit host workload/EKS mapping, no inferred live discovery | Host adapter graph and browser test; live inventory |
| IDP-09-021 | Positive current generation, observed immutable image and failed-condition checks | Actual provider health/HTTP tests |
| IDP-09-022 | Existing exact namespace registry and five-second read-only command deadline | Multi-binding integration and real namespace acceptance |
| IDP-09-023 | Canonical rollout deadline override, absent deadline insertion, duplicate flag rejection; provider failures remain uncertain | Actual subprocess deadline and readiness fault acceptance |
| IDP-09-024 | Provider match plus independent healthy immutable image observation and revision recheck; no diagnostics means not verified in HTTP | Actual rollback lineage (GAP-06), Kubernetes and HTTP acceptance |
| IDP-09-025 | Declared-field redacted diff wired; 4/4 isolated tests passed; stale observation rejected | Integrated diagnostics and reviewed remediation; actual reapply remains separately governed |
| IDP-09-026 | Existing bounded scoped history and append-only revision storage; atomic artifact link already present | Exact-head HTTP/history regression |
| IDP-09-027 | Existing ambiguous-after-apply, timeout, before-apply and drift fixture | Real partial-resource failure injection and exact-head regression |
| IDP-09-028 | Durable SQLite at-most-once journal wired into configured Kubernetes provider; 3/3 isolated tests | Startup/controller integration, backup/restore and multi-host durable provider contract |
| IDP-09-029 | Existing recovery-only observed-state reconciliation and interrupted fixture; journal prevents redispatch | Exact-head HTTP and crash/restart worker fencing |
| IDP-09-044 | Existing scoped authorization and historical denial test | Exact-head full route denial matrix |
| IDP-09-046 | Existing CAS/host writer fencing, real two-connection journal test | Integrated concurrent worker and actual writer process tests |

Fresh exact-source isolated Node 22.16.0 results: 11/11 passed, 0 failed, 0 skipped, including real SQLite two-connection dispatch tests. Reconstructed source and tests locally and verified all six Git blob hashes before executing:
- AWS graph collector: `192ca1c4ca60327468c80c7e955201d635ef692b`; native test: `65f65ce018dfc71b53ddd3ed510940de58aac454` (4/4).
- Declared field diff: `18c4e682375a62f883fbadbef800d0b42029939f`; native test: `d3353c1a57961cb9ed9e443e2f9b58c1661271c9` (4/4).
- Dispatch journal: `a4bcd124ae5d8a6af0adbb64ff91599933d2a041`; native test: `4c4339321e4a67aeb1e83ed4f9f59e2425b8d938` (3/3).
Command: `node --experimental-strip-types --test console/test/batch-8-inventory-graph.test.mjs console/test/batch-8-deployment-diff.test.mjs console/test/batch-8-dispatch.test.mjs`.
The historical 15 isolated fixture cases remain historical, not rerun. Updated Vitest cases, HTTP/browser integration, full workspace build/typecheck, real AWS/Kubernetes and host worker fencing are not executed. Node available, pnpm absent, git ls-remote failed DNS. No CI or canonical task statuses changed.

Batch 08 canonical disposition: 0 closed / 15 Open; all 15 reviewed against existing source and historical evidence, 11 fresh isolated cases (not 11 task closures). No full acceptance claimed.


## PR #100 rollback lineage, failure injection and dispatch contract

- IDP-09-024: PR #100 e9bef78, da070b1: rollback/remediation proposals derive exact previous deployed artifact from append-only approved/applying/deployed history and atomically link new proposal; source publication/digest and binding rechecked. HTTP governed rollback verification checks exact historical ancestry, live health/image and current revision; eight isolated lineage assertions passed with history/digest doubles. Full SQLite/HTTP/Kubernetes acceptance pending.
- IDP-09-027: PR #100 e9bef78: injected kubectl simulator executes actual Kubernetes adapter, persists one resource then throws; verifies uncertain state, no duplicate apply and reconcile only after independent completion of all declared resources. Regression submitted, not run; integrated and real-cluster fault acceptance pending.
- IDP-09-028: PR #100 e9bef78, da070b1: additive PostgreSQL dispatch journal with current target/workload/binding/operation check, atomic claim, completed replay and fail-closed claimed/unknown state across hosts; two-pool disposable PG contract runner wired, not executed. Active Console still uses SQLite; distributed startup/cutover, provider worker fencing and live acceptance remain outside this bounded dispatch contract.

All 15 Batch 08 rows are Verification pending for bounded implementation scope; none newly Closed. Run after workspace build: `pnpm exec vitest run tests/console-infrastructure-recovery-lineage.test.mjs tests/infra-partial-resource-failure.test.mjs tests/console-infrastructure-batch8.test.mjs`. For the actual two-pool dispatch contract, run the existing disposable PostgreSQL test entrypoint with mode `dispatch`. Real Kubernetes and active Console multi-host acceptance remain pending; do not enable shared hosting based on this adapter.
