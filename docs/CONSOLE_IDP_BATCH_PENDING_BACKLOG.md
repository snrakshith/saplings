# Console / IDP — batch-wise remaining engineering and acceptance

**Post-merge planning snapshot:** 2026-12-06 · [PR #99](https://github.com/snrakshith/saplings/pull/99) · `fix/console-systematic-integration` · reviewed implementation/docs head `393e81e3f9fe8420022d959303983aa5caab036c` (173 commits, 84 changed files before this documentation-only update). Baseline main `dbbfcaef644e0a8c77ca187624eb28c1fac04633`. Assumes the entire reviewed PR merges without code loss. PR remains open at review time; no merge or deployment is represented as completed.

**Canonical source:** [Engineering checklist](./CONSOLE_IDP_ENGINEERING_CHECKLIST.md), blob `7d928c7441569fff77c62e83f6a60ab88e94d24e` (identical on main and PR #99); immutable [batch assignments](./CONSOLE_IDP_ENGINEERING_BATCHES.md), blob `8218926882fdae4199de179baeaafb7677c28bd2`. All 45 batches, 668 unique IDs, priorities, estimates, titles and acceptance conditions reconciled with zero mismatch. This is a derived execution backlog, not a substitute canonical register.

## 1. Metrics and interpretation

### Formal status vs post-merge planning view

| Metric | Main baseline | Projected after PR #99 merge |
|---|---:|---:|
| Total tasks | 668 | 668 |
| Historically closed | 232 | 232 |
| Canonical verification pending | 106 | 106 |
| Canonical open / partial / needs enhancement | 309 | 309 |
| Internal outstanding | 415 | 415 |
| External blocked | 21 | 21 |
| Total outstanding | 436 | 436 |
| Internal P0 outstanding | 161 | 161 |
| Documented closure | 34.73% | 34.73% |
| Internal original estimates (hours) | 1784 | 1784 |

The PR adds meaningful implementation, integration and isolated test evidence but does not change canonical statuses. Merging alone is not acceptance. Original estimates are not remaining hours.

### Engineering-adjusted next-action backlog (post-merge projection)

The following planning overlay reclassifies the **next action**, not task status. It uses the task-level evidence in the Batch 08/09/10 acceptance reports and two individually tracked partial tasks (IDP-03-021 and IDP-09-010). Other cross-cutting integration improvements are recorded in section 3 but not converted to additional task counts without individual reconciliation.

| Working queue (mutually exclusive) | Main canonical queue | Post-merge planning queue | Change |
|---|---:|---:|---:|
| Historically closed | 232 | 232 | 0 |
| Verification-first (existing 106 + 31 reviewed candidates) | 106 | 137 | +31 |
| Development / further engineering triage | 309 | 278 | -31 |
| External acceptance blocked | 21 | 21 | 0 |
| Total | 668 | 668 | 0 |

Of the 309 original development/triage rows, **47** (15.21%) receive explicit focused task-level disposition in this projection: 31 verification-first candidates (12 P0) and 16 known further engineering items (6 P0). The remaining 262 rows retain their prior triage classification; some have existing or PR #99 implementation and require task-level review. Therefore 278 is a development/triage queue, not a proven count of missing implementations. The 137 verification-first tasks may still reveal code defects when tested. The 31 candidates are neither formally promoted to Verification pending nor closed. No task is counted twice.

| Focused batch / task | Reviewed outstanding IDs | Verification-first | Further engineering | Latest focused isolated passes |
|---|---:|---:|---:|---:|
| 07 — IDP-03-021 | 1 | 0 | 1 | Not run in this PR |
| 08 | 15 | 12 | 3 | 11 |
| 09 | 15 | 11 | 4 | 26 |
| 10 | 15 | 8 | 7 | 5 |
| 26 — IDP-09-010 | 1 | 0 | 1 | 4 earlier isolated SQLite cases |
| **Total** | **47** | **31** | **16** | **42 latest Batch 08–10 cases + 4 earlier scoped cases** |

The 42 cases (11 + 26 + 5) are recorded at their individual source checkpoints; the four SQLite cases predate subsequent infrastructure changes. They are not 46 task closures or a fresh exact-head full-suite result. Earlier MCP guard evidence overlaps later reruns and is not added again. No full workspace build/typecheck, integrated browser/HTTP or live-provider acceptance has been demonstrated at the reviewed head.

- 13 batches fully historically closed (01–06, 39–45).
- Five canonical verification-only batches (11, 19, 21, 23, 25): 54 tasks.
- Two external-only outstanding batches (37, 38): 20 tasks; Batch 36 contains the remaining external task.
- 25 batches retain a canonical development/triage queue; the adjusted plan still has 25 batches with further engineering/triage. No batch is newly closed.
- Conditional milestone: if the 31 newly identified candidates all pass task-level acceptance, closure would become 263/668 (39.37%); if all 137 verification-first tasks pass, 369/668 (55.24%), leaving 278 internal and 21 external. These are targets, not achievements.
- 75% target = 501 closed: 269 additional accepted closures now, or 132 after all 137 candidates pass. 95% target = 635 closed: 403 additional now, or 266 after the verification-first queue passes.

## 2. All 45 batches — reconciliation matrix

Closed, Verify, Dev, External, Internal and P0 are canonical values projected unchanged after merge. Dev = Open + Partial + Needs enhancement; Internal = Dev + Verify; P0 = internal P0. **PR focus** counts the 47 explicitly reviewed outstanding IDs (subset of Dev), not total PR impact. **Next verify / Next dev** are the noncanonical post-merge planning split. Next verify + Next dev = Internal in every row.

| Batch | Scope | Total | Closed | Verify | Dev | External | Internal | P0 | PR focus | Next verify | Next dev |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [01](#batch-01) | Developer teams and roles | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [02](#batch-02) | Application lifecycle | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [03](#batch-03) | Analytics foundations | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [04](#batch-04) | Remote configuration foundations | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [05](#batch-05) | Quality scorecards | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [06](#batch-06) | Adapter governance | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [07](#batch-07) | Tenant setup and lifecycle | 15 | 11 | 3 | 1 | 0 | 4 | 4 | 1 | 3 | 1 |
| [08](#batch-08) | AWS/Kubernetes diagnostics | 15 | 0 | 0 | 15 | 0 | 15 | 1 | 15 | 12 | 3 |
| [09](#batch-09) | Template registry and MCP | 15 | 0 | 0 | 15 | 0 | 15 | 12 | 15 | 11 | 4 |
| [10](#batch-10) | Storage governance | 15 | 0 | 0 | 15 | 0 | 15 | 4 | 15 | 8 | 7 |
| [11](#batch-11) | Project and application wizard | 15 | 11 | 4 | 0 | 0 | 4 | 4 | 0 | 4 | 0 |
| [12](#batch-12) | Application handoff and release workflow | 15 | 0 | 1 | 14 | 0 | 15 | 12 | 0 | 1 | 14 |
| [13](#batch-13) | Release provenance and repository association | 15 | 0 | 4 | 11 | 0 | 15 | 13 | 0 | 4 | 11 |
| [14](#batch-14) | Catalog dependencies and release history | 15 | 0 | 7 | 8 | 0 | 15 | 9 | 0 | 7 | 8 |
| [15](#batch-15) | Tenant runtime and Kingsman integration | 15 | 0 | 9 | 6 | 0 | 15 | 14 | 0 | 9 | 6 |
| [16](#batch-16) | Harbor and offboarding | 15 | 1 | 2 | 12 | 0 | 14 | 13 | 0 | 2 | 12 |
| [17](#batch-17) | OIDC and machine identity | 15 | 0 | 0 | 15 | 0 | 15 | 15 | 0 | 0 | 15 |
| [18](#batch-18) | Teams and durable persistence | 15 | 1 | 0 | 14 | 0 | 14 | 13 | 0 | 0 | 14 |
| [19](#batch-19) | Hosting security and sessions | 15 | 7 | 8 | 0 | 0 | 8 | 8 | 0 | 8 | 0 |
| [20](#batch-20) | Shared hosting, audit and DR | 15 | 0 | 0 | 15 | 0 | 15 | 15 | 0 | 0 | 15 |
| [21](#batch-21) | Hosting and template acceptance | 15 | 3 | 12 | 0 | 0 | 12 | 10 | 0 | 12 | 0 |
| [22](#batch-22) | Developer toolkit and analytics | 15 | 0 | 5 | 10 | 0 | 15 | 2 | 0 | 5 | 10 |
| [23](#batch-23) | Analytics reports and scheduling | 15 | 0 | 15 | 0 | 0 | 15 | 0 | 0 | 15 | 0 |
| [24](#batch-24) | Analytics privacy and configuration | 15 | 0 | 1 | 14 | 0 | 15 | 0 | 0 | 1 | 14 |
| [25](#batch-25) | Configuration rollout and rollback | 15 | 0 | 15 | 0 | 0 | 15 | 2 | 0 | 15 | 0 |
| [26](#batch-26) | Infrastructure governance and release | 15 | 0 | 12 | 3 | 0 | 15 | 1 | 1 | 12 | 3 |
| [27](#batch-27) | Secrets and observability operations | 15 | 0 | 0 | 15 | 0 | 15 | 1 | 0 | 0 | 15 |
| [28](#batch-28) | CI/security evidence | 15 | 0 | 1 | 14 | 0 | 15 | 1 | 0 | 1 | 14 |
| [29](#batch-29) | Scorecards and provider configuration | 15 | 0 | 0 | 15 | 0 | 15 | 1 | 0 | 0 | 15 |
| [30](#batch-30) | Adapter resilience, plugins and search | 15 | 0 | 0 | 15 | 0 | 15 | 0 | 0 | 0 | 15 |
| [31](#batch-31) | AI and SaaS operational integration | 15 | 0 | 2 | 13 | 0 | 15 | 0 | 0 | 2 | 13 |
| [32](#batch-32) | Subscriptions, invoices and refunds | 15 | 0 | 0 | 15 | 0 | 15 | 2 | 0 | 0 | 15 |
| [33](#batch-33) | Notifications and webhook integration | 15 | 0 | 2 | 13 | 0 | 15 | 0 | 0 | 2 | 13 |
| [34](#batch-34) | Webhooks and workflows | 15 | 0 | 2 | 13 | 0 | 15 | 2 | 0 | 2 | 13 |
| [35](#batch-35) | Storage retention and customer administration | 15 | 0 | 1 | 14 | 0 | 15 | 1 | 0 | 1 | 14 |
| [36](#batch-36) | Support, realtime and offline | 15 | 0 | 0 | 14 | 1 | 14 | 1 | 0 | 0 | 14 |
| [37](#batch-37) | External acceptance | 15 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 0 | 0 |
| [38](#batch-38) | External and historical reference | 15 | 10 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| [39](#batch-39) | Release and tenant baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [40](#batch-40) | Tenant and identity baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [41](#batch-41) | Identity, hosting and templates baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [42](#batch-42) | Templates, analytics and config baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [43](#batch-43) | Config, infrastructure and quality baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [44](#batch-44) | Quality, adapters and SaaS baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [45](#batch-45) | SaaS baseline | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total** | | 668 | 232 | 106 | 309 | 21 | 415 | 161 | 47 | 137 | 278 |

### Exact planning overlay for focused tasks

For each batch below, the first column of IDs should receive verification first because its narrow task has implementation evidence. The second column has an explicit outstanding engineering requirement. A verification failure moves a candidate back to development planning; canonical status changes only with documented acceptance.

| Batch | Verification-first candidates (full IDs) | Further engineering (full IDs) |
|---|---|---|
| 07 | — | IDP-03-021 |
| 08 | IDP-09-017, IDP-09-018, IDP-09-019, IDP-09-020, IDP-09-021, IDP-09-022, IDP-09-023, IDP-09-025, IDP-09-026, IDP-09-029, IDP-09-044, IDP-09-046 | IDP-09-024, IDP-09-027, IDP-09-028 |
| 09 | IDP-06-018, IDP-06-019, IDP-06-021, IDP-06-024, IDP-06-025, IDP-06-031, IDP-06-032, IDP-06-033, IDP-06-035, IDP-06-037, IDP-06-038 | IDP-06-020, IDP-06-022, IDP-06-023, IDP-06-036 |
| 10 | IDP-12-061, IDP-12-062, IDP-12-065, IDP-12-070, IDP-12-071, IDP-12-079, IDP-12-080, IDP-12-081 | IDP-12-063, IDP-12-064, IDP-12-066, IDP-12-067, IDP-12-068, IDP-12-072, IDP-12-073 |
| 26 | — | IDP-09-010 |

## 3. Engineering iteration closure priorities

### Post-merge integration gap scorecard

| Gap | Batches primarily affected | Implementation inherited from PR #99 | Remaining engineering and acceptance | Post-merge disposition |
|---|---|---|---|---|
| GAP-01 — Infrastructure | 08 | AWS dependency graph/API/UI, signed cursors, bounded diagnostics, observed-image rollback checks, redacted drift and durable single-host dispatch journal; 11 isolated cases | Rollback lineage, partial-resource fault fixtures, multi-host dispatch fencing, exact-head HTTP/browser and real AWS/Kubernetes evidence | 12 verify-first / 3 further engineering in Batch 08 |
| GAP-02 — Templates and MCP | 09, 21–22 | Version provenance/review digests, registry lifecycle, archive integrity, required packages, dependency graph and bounded MCP cancellation; 26 isolated cases | Actual reviewed-template binding in golden-path wizard, supported runtime/package compatibility, category capability selection and noncooperative host isolation; archive/browser/transport acceptance | 11 verify-first / 4 further engineering in Batch 09 |
| GAP-03 — Storage | 10, 35 | Governed API/UI, opt-in broker and recovery worker, stable cursor secret, quota fingerprint, signed header restrictions, digest-bound deletion review and pre-dispatch recovery; 5 isolated policy cases | Native provider, existing inventory and quota migration, all-writer enforcement, scalable recovery, conditional delete and authoritative receipts; durable DB concurrency and browser/provider acceptance | 8 verify-first / 7 further engineering in Batch 10 |
| GAP-04 — Distributed persistence | 18–21 | Async session authority foundation, PG v3 schema, eight-table offline migration, scoped project/tenant adapter operations, session key rotation and health | Active domain repository cutover, remaining tables and audit, production driver, coordinated restore and multi-replica/ingress acceptance; public hosting stays disabled | Implementation partial; no numerical promotion for these batches |
| GAP-05 — Identity and compensation | 07, 15–18 | Durable identity/configuration forward and inverse broker adapters, scoped approval, reconcile-only recovery and trace capability preservation | Actual inverse provider, immutable artifact resolver, ownership/hold/dependency protection, case handoff, outcome audit and live identity/browser acceptance | IDP-03-021 remains Partial; no blanket batch promotion |
| GAP-06 — Deployment and provider governance | 26–30 | Atomic initial proposal CAS, immutable release link and revision history, four earlier isolated SQLite transaction cases | Rollback/remediation artifact lineage, real preflight and AWS/provider discovery, release provenance and plan recovery | IDP-09-010 remains Partial; no blanket batch promotion |
| GAP-07 — Acceptance reconciliation | All | 668 unique IDs retained; focused review on 47 outstanding rows; this planning overlay | Reconcile remaining 262 nonfocused dev/triage rows, confirm individual evidence and update canonical history/HTML only when acceptance passes | Open |
| GAP-08 — Integrated testing | All | Focused native/regression suites and prior isolated evidence; 42 latest Batch 08–10 cases passed | Build and typecheck reviewed merge head, run all relevant SDK/HTTP/browser/transport/DB suites, preserve evidence and explain every skip; live acceptance separate | Partial |

These mappings overlap and are not additive. Do not count other cross-cutting work twice. See [integration closure](./CONSOLE_IDP_INTEGRATION_CLOSURE.md), [operational metrics](./CONSOLE_IDP_PENDING_METRICS.md), [Batch 08](../console/batches/batch-8/acceptance.md), [Batch 09](../console/batch-9/acceptance.md) and [Batch 10](../console/batch-10/ACCEPTANCE.md) for source checkpoints and commands.

### Recommended execution sequence after merge

| Order | Work package | Tasks / gate | Action |
|---:|---|---|---|
| 1 | Merge-head acceptance baseline | Workspace build/typecheck and scoped independent suites | Validate exact merge commit, not prior test checkpoints. No CI workflow changes or troubleshooting requested. |
| 2 | Verification-only batches 11, 19, 21, 23, 25 | 54 canonical verification tasks | Start with Batch 11 in sequential batch plan; run applicable tests, repair defects and close individually. |
| 3 | Focused Batches 08–10 | 31 new verification-first candidates | Reproduce narrow acceptance and promote only with evidence. In parallel, address the 14 explicit further-engineering items across these batches. |
| 4 | Other canonical verification backlog | 52 remaining verification tasks | Run independent acceptance by scope and priority. Together with steps 2–3, this is the 137-task verification-first queue. |
| 5 | Critical provider/identity and persistence gaps | IDP-03-021, IDP-09-010 plus remaining P0 tasks | Finish true provider inverse/rollback, atomic lineage, PostgreSQL and shared-hosting gates; avoid using mock success as production certification. These two tasks plus the 14 above form the focused 16. |
| 6 | Remaining dev/triage backlog | 262 other rows | Inspect each task and implement only missing behavior; use packages before adding parallel abstractions. Re-estimate effort after review. |
| 7 | External acceptance | 21 dependency-gated tasks | Validate real providers and staging/production readiness separately; no status promotion from mock-only evidence. |

### Merge and rollout safeguards

- Batch 09: new registration/approval and archive request fields require coordinated client/server deployment; use clean checkout provenance, preserve legacy versions, and do not represent reviewed candidates as bound to the application wizard yet.
- Batch 10: durable storage cursor secret must be provisioned consistently across replicas; legacy quota bindings require a reviewed quiesced migration; deletion approval clients must send the review digest. Keep live governed storage disabled until native provider contract and migration gates are satisfied.
- GAP-04/05/06: do not enable public/multi-replica hosting or unverified provider mutations merely because the PR is merged. Preserve database state, provider operation journals and audit evidence; confirm rollback and restore paths.
- Existing full-workspace execution limitations (pnpm unavailable and GitHub checkout DNS failure in earlier editing sessions) mean that the projection is based on committed source/evidence records, not a new integrated execution result. No CI workflow changes or task status edits in this documentation update.

## 4. Exact outstanding items by batch

For every non-closed task the following rows preserve the canonical title, status, priority, initial estimate and definition of done. **Next action** is status-based (Verify = execute/review evidence; Triage = inspect implementation then implement only missing behavior and test; Complete/enhance = finish explicit gap then test; External = obtain real acceptance). For batches not covered by the integration passes, no independent task-level source audit is claimed; open rows may already be implemented. The linked canonical tracker retains historical evidence.

### Batch 01

**Developer teams and roles** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 02

**Application lifecycle** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 03

**Analytics foundations** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 04

**Remote configuration foundations** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 05

**Quality scorecards** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 06

**Adapter governance** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 07

**Tenant setup and lifecycle** — 11/15 historically closed; 3 verification; 1 dev triage; 0 external; 4 internal (4 P0), 16 original internal hours.

GAP-05: durable forward/reverse workflow and approval API added. IDP-03-021 still Partial; actual provider-owned inverse implementation, immutable config resolver, handoff and live integration remain. Verify suspension/session fences.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-03-014 | P0 | 4 | Verification pending | Add fixture seed tenant scenarios | Empty, active, suspended and failure cases deterministic | Verify |
| IDP-03-021 | P0 | 4 | Partial | Add failure compensation contract | Partial identity or config creation recoverable | Complete/enhance |
| IDP-03-023 | P0 | 4 | Verification pending | Wire runtime suspension to SDK middleware | Suspended tenant denied on all protected writes | Verify |
| IDP-03-024 | P0 | 4 | Verification pending | Fence sessions for suspended tenant | Existing tokens cannot bypass status | Verify |

### Batch 08

**AWS/Kubernetes diagnostics** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (1 P0), 60 original internal hours.

GAP-01 Batch 08 follow-up: bounded AWS dependency API/UI, authenticated cursors, independent rollback health, declared-field redacted drift preview and durable Kubernetes dispatch journal implemented. 11/11 fresh isolated tests passed. Per-task evidence and exact remaining gates: [Batch 08 acceptance](../console/batches/batch-8/acceptance.md). Canonical 15 Open retained pending integrated acceptance.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-09-017 | P1 | 4 | Open | Add AWS inventory mock fixture | VPC, subnet, EC2, EKS and RDS sample records | Triage |
| IDP-09-018 | P1 | 4 | Open | Add AWS inventory pagination adapter | Bounded service-specific cursors | Triage |
| IDP-09-019 | P1 | 4 | Open | Add AWS region/account scope validation | Unconfigured account denied | Triage |
| IDP-09-020 | P1 | 4 | Open | Add resource dependency graph | Network, cluster and workload relationships | Triage |
| IDP-09-021 | P1 | 4 | Open | Add Kubernetes workload health summary | Observed generation and status mapped | Triage |
| IDP-09-022 | P1 | 4 | Open | Add Kubernetes namespace inventory | Only configured namespaces visible | Triage |
| IDP-09-023 | P1 | 4 | Open | Add deployment readiness timeout | Failed readiness recorded, not marked deployed | Triage |
| IDP-09-024 | P1 | 4 | Open | Add rollback verification | Restored workload digest and health observed | Triage |
| IDP-09-025 | P1 | 4 | Open | Add drift remediation preview | Diff and remediation reason reviewed | Triage |
| IDP-09-026 | P1 | 4 | Open | Add deployment history cursor | Bounded audit and operation history | Triage |
| IDP-09-027 | P1 | 4 | Open | Add deployment failure simulation | Partial apply, timeout and drift fixtures | Triage |
| IDP-09-028 | P1 | 4 | Open | Add provider operation idempotency | Retry cannot duplicate deployment | Triage |
| IDP-09-029 | P1 | 4 | Open | Add interrupted deployment reconcile test | Recovery uses observed state | Triage |
| IDP-09-044 | P1 | 4 | Open | Test cross-environment deployment denial | Production inaccessible to dev-only grant | Triage |
| IDP-09-046 | P0 | 4 | Open | Test deployment concurrent worker fencing | Duplicate execution prevented | Triage |

### Batch 09

**Template registry and MCP** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (12 P0), 60 original internal hours.

GAP-02 Batch 09 follow-up: exact plan and review digests, clean-build provenance, immutable manifest/runtime/compatibility/graph evidence, reviewed-only candidate filter, transactional replacement validation and bounded noncooperative MCP cancellation. 26/26 fresh isolated cases passed; no canonical closure. See [Batch 09 evidence](../console/batch-9/acceptance.md) for every task and remaining gate.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-06-018 | P0 | 4 | Open | Add source download to scaffold preview | Unregistered reviewed template downloadable | Triage |
| IDP-06-019 | P0 | 4 | Open | Add template version registry | Version and source commit bound to profile | Triage |
| IDP-06-020 | P0 | 4 | Open | Add template approval state | Only reviewed versions listed for golden path | Triage |
| IDP-06-021 | P0 | 4 | Open | Add template deprecation lifecycle | Deprecated template warns and replacement shown | Triage |
| IDP-06-022 | P0 | 4 | Open | Add template package compatibility matrix | Supported Node/pnpm and package versions recorded | Triage |
| IDP-06-023 | P0 | 4 | Open | Add template capability selection UI | Required and optional capabilities shown | Triage |
| IDP-06-024 | P0 | 4 | Open | Add template parameter schema form | Canonical validation errors surfaced | Triage |
| IDP-06-025 | P0 | 4 | Open | Add template documentation preview | README and setup instructions available | Triage |
| IDP-06-031 | P0 | 4 | Open | Add template migration guidance | Old template update steps documented | Triage |
| IDP-06-032 | P2 | 4 | Open | Add template search and tags | Profile and capability filtering | Triage |
| IDP-06-033 | P2 | 4 | Open | Add template usage telemetry | No source contents or developer secrets recorded | Triage |
| IDP-06-035 | P0 | 4 | Open | Add MCP tool confirmation for mutations | Explicit reviewed action; no autonomous execution | Triage |
| IDP-06-036 | P0 | 4 | Open | Add MCP operation budget and cancellation | Per-request tool cap and timeout | Triage |
| IDP-06-037 | P0 | 4 | Open | Add MCP prompt injection regression | Retrieved documentation cannot grant tools | Triage |
| IDP-06-038 | P2 | 4 | Open | Add package dependency graph preview | Actual manifest dependencies only | Triage |

### Batch 10

**Storage governance** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (4 P0), 60 original internal hours.

GAP-03 Batch 10 follow-up: durable Starter cursor key configuration, persisted quota policy digest and transaction fence, strict signed grant headers, digest-bound deletion review, safe pre-dispatch failure settlement and append-only audit added. 5/5 fresh isolated policy tests passed. See [Batch 10 acceptance](../console/batch-10/ACCEPTANCE.md). All 15 canonical Open retained pending integrated and live acceptance.

| Task ID | Current source evidence / implementation | Remaining engineering and acceptance |
|---|---|---|
| IDP-12-061 | Durable Starter injects explicit 32-byte cursor key into existing SDK; isolated config test passed | Deploy same dedicated secret to replicas, full SDK cursor restart test and host secret rotation rehearsal |
| IDP-12-062 | Capability-gated upload request UI shows exact key/file/type/bytes and locks inputs during recovery | Browser regression and reviewed CSP/CORS transfer integration; no direct file transfer added |
| IDP-12-063 | Scoped, expiring broker authorization, exact content type and optional length/condition checks; credential-bearing headers refused | Actual create-only native signer, exact byte/type enforcement, expired/replayed grant and browser tests |
| IDP-12-064 | Exact version/head and short-lived link, HTTPS/no userinfo/no fragment, headerless download grant | Actual native object-level authorization and signed download acceptance |
| IDP-12-065 | Validated allowlisted control-plane metadata, safe integer CAS revision and overflow denial | HTTP/browser CAS and provider-native metadata synchronization only if required |
| IDP-12-066 | Committed/reserved bytes and count, safe-integer aggregate validation, quota visible in UI | Complete historical inventory migration, all writers ledger enrollment, reconciliation |
| IDP-12-067 | Persisted canonical quota digest, transaction-scoped policy fence, malformed/overflow ledger denial | Real multi-replica database concurrency and rollback, approved policy migration, native write enforcement |
| IDP-12-068 | Existing scheduled recovery and terminal evidence settlement; stale policy fails closed | Indexed recovery queue or bounded revisit acceptance at scale, native terminal evidence, restart and tenant lifecycle recovery |
| IDP-12-070 | Exact key/version/reason proposal, collision-checked operation ID, scoped review projection | HTTP/browser proposal and invalid request cases |
| IDP-12-071 | Reviewer sees exact key/version/reason/requester/expiry; HTTP requires digest; independent actor and hold/retention checks preserved | Persistent-store race and HTTP/browser acceptance; host/native protection proof |
| IDP-12-072 | Reauthorize and verify exact durable claim, approval and expiry immediately before dispatch; known pre-dispatch block settles failed without quota release | Real conditional provider deletion, version drift and crash/restart tests |
| IDP-12-073 | Unknown provider outcome remains executing/reconciling; only authoritative receipt and head settle usage; no redispatch | Live receipts, interrupted claims and worker reconciliation under faults |
| IDP-12-079 | Existing timeout/missing/version/denial fixtures retained; new policy, corrupted ledger, digest and expiry tests added | Execute expanded SDK and native provider fault matrix |
| IDP-12-080 | Existing transaction fixture and aggregate/domain rollback, policy fingerprint enforced | Execute new and historical tests with actual PostgreSQL store across independent replicas |
| IDP-12-081 | Legal hold at proposal/approval/execute and immediate dispatch recheck; known blocked claim restored without deleting | Persistent hold race, provider-native hold proof and actual dispatch count acceptance |

Fresh exact-source Node v22.16.0 isolated test: **5/5 passed**, 0 failed, 0 skipped. Both files reconstructed locally and checked with git hash-object before execution:
- `templates/starter/backend/src/deployment/providers/storage-policy.ts` blob `d95e961b1eeffa9f2d95a135def3b1f6adccd2d9`.
- `console/test/batch-10-storage-policy.test.mjs` blob `86d0277e52775cf48ccc26a94d703bc03176510e`.

Command: `node --experimental-strip-types --test console/test/batch-10-storage-policy.test.mjs`. The five cases cover cursor key configuration, deterministic quota fingerprint, stale policy rejection, reservation-bound signed headers, and headerless download grants. Historical 15 isolated cases are not fresh results. Expanded governance, composition and HTTP tests are committed but unexecuted; Node 22.16.0 is available, pnpm is unavailable and GitHub checkout DNS fails. No workspace build, persistent DB concurrency, browser transfer or live broker/native provider result is claimed.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-061 | P0 | 4 | Open | Add stable storage cursor key configuration | Restart/replica continuation supported | Triage |
| IDP-12-062 | P1 | 4 | Open | Add storage upload request UI | Approved key, content type and size limits | Triage |
| IDP-12-063 | P1 | 4 | Open | Add signed upload authorization | Scoped expiring URL and provider policy | Triage |
| IDP-12-064 | P1 | 4 | Open | Add download authorization flow | Object-level read and short-lived link | Triage |
| IDP-12-065 | P1 | 4 | Open | Add storage metadata editing | Validated fields and expected version | Triage |
| IDP-12-066 | P1 | 4 | Open | Add storage usage accounting | Tenant/domain bytes and object count tracked | Triage |
| IDP-12-067 | P0 | 4 | Open | Add storage quota enforcement | Concurrent uploads cannot exceed reservation | Triage |
| IDP-12-068 | P1 | 4 | Open | Add storage quota reservation recovery | Failed upload releases reserved capacity | Triage |
| IDP-12-070 | P1 | 4 | Open | Add object delete proposal | Exact key and version with reason | Triage |
| IDP-12-071 | P0 | 4 | Open | Add independent object delete approval | Legal hold and retention rechecked | Triage |
| IDP-12-072 | P1 | 4 | Open | Add delete execution fencing | Version drift aborts destructive action | Triage |
| IDP-12-073 | P1 | 4 | Open | Add deletion reconciliation | Provider response and object absence verified | Triage |
| IDP-12-079 | P1 | 4 | Open | Add storage failure fixtures | Timeout, missing object, changed version and denial | Triage |
| IDP-12-080 | P1 | 4 | Open | Test concurrent storage quota writes | Atomic reservations and rollback | Triage |
| IDP-12-081 | P0 | 4 | Open | Test object deletion under legal hold | Provider delete not called | Triage |

### Batch 11

**Project and application wizard** — 11/15 historically closed; 4 verification; 0 dev triage; 0 external; 4 internal (4 P0), 16 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-01-006 | P0 | 4 | Verification pending | Persist golden-path wizard state | Reload restores selected template and completed steps | Verify |
| IDP-01-019 | P0 | 4 | Verification pending | Generate application review summary | File counts, packages and commands visible | Verify |
| IDP-01-031 | P0 | 4 | Verification pending | Surface per-stage progress timeline | UI distinguishes pending, running, failed, complete | Verify |
| IDP-01-032 | P0 | 4 | Verification pending | Add stage-specific error summary | Sanitized error and next action visible | Verify |

### Batch 12

**Application handoff and release workflow** — 0/15 historically closed; 1 verification; 14 dev triage; 0 external; 15 internal (12 P0), 72 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-01-033 | P1 | 4 | Open | Add developer handoff instructions | Commands generated from selected profile | Triage |
| IDP-01-034 | P0 | 4 | Open | Record runtime connection verification | Authenticated health evidence tied to scope | Triage |
| IDP-01-035 | P0 | 4 | Open | Add app health observation freshness | Stale health is unknown, not healthy | Triage |
| IDP-01-038 | P0 | 4 | Open | Add release and environment deep links | Navigation preserves exact application scope | Triage |
| IDP-01-039 | P2 | 4 | Open | Add application dependency summary | Direct dependencies from canonical manifests | Triage |
| IDP-01-040 | P2 | 4 | Open | Add developer journey instrumentation | Stage duration and outcome emitted without secrets | Triage |
| IDP-01-041 | P0 | 4 | Open | Add accessible wizard keyboard navigation | Keyboard completes each review step | Triage |
| IDP-01-042 | P0 | 4 | Open | Add empty/loading/error/retry states | No blank or misleading success states | Triage |
| IDP-01-044 | P0 | 4 | Open | Test concurrent duplicate creation | Single app and operation record | Triage |
| IDP-01-045 | P0 | 4 | Open | Test crash after provider success | Reconciliation prevents duplicate side effect | Triage |
| IDP-01-046 | P0 | 4 | Open | Test failed stage resume | Successful previous stages not repeated | Triage |
| IDP-01-047 | P0 | 16 | Open | Add end-to-end golden-path browser journey | Create through mock deploy and runtime connection succeeds | Triage |
| IDP-01-048 | P0 | 4 | Open | Add golden-path permission denial tests | Viewer and foreign project cannot mutate | Triage |
| IDP-01-049 | P0 | 4 | Open | Add golden-path developer quickstart | Clean checkout follows documented workflow | Triage |
| IDP-02-008 | P0 | 4 | Verification pending | Store exact reviewed plan transactionally | Draft and source commit or rollback together | Verify |

### Batch 13

**Release provenance and repository association** — 0/15 historically closed; 4 verification; 11 dev triage; 0 external; 15 internal (13 P0), 56 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-011 | P0 | 2 | Verification pending | Verify archive digest in browser | Mismatch prevents download | Verify |
| IDP-02-012 | P0 | 2 | Verification pending | Reject legacy missing source | No silent regenerated replacement | Verify |
| IDP-02-013 | P0 | 4 | Verification pending | Validate release owner metadata | Owner exists as team, not free-form string | Verify |
| IDP-02-015 | P0 | 4 | Open | Register source repository association | Trusted repository identifier tied to component | Triage |
| IDP-02-016 | P0 | 4 | Open | Add repository association review | Independent owner confirms repository link | Triage |
| IDP-02-017 | P0 | 4 | Open | Resolve source commit metadata | Exact repository commit is recorded | Triage |
| IDP-02-018 | P0 | 4 | Open | Bind release to immutable artifact ID | Release points to verified artifact digest | Triage |
| IDP-02-019 | P0 | 4 | Open | Add release provenance state | Unsigned and signed states differentiated | Triage |
| IDP-02-020 | P0 | 4 | Verification pending | Validate version semantic rules | Invalid version and excessive version segments rejected | Verify |
| IDP-02-021 | P0 | 4 | Open | Implement release channel metadata | Draft/stable/prerelease labels consistent | Triage |
| IDP-02-022 | P0 | 4 | Open | Add published release visibility policy | Unauthorized actor cannot see private draft | Triage |
| IDP-02-023 | P0 | 4 | Open | Add publish preflight checklist | Required ownership and artifact checks shown | Triage |
| IDP-02-024 | P0 | 4 | Open | Add release rejection and reason | Draft returned or rejected with audit | Triage |
| IDP-02-025 | P1 | 4 | Open | Add release supersession relation | Previous published version remains queryable | Triage |
| IDP-02-026 | P1 | 4 | Open | Add release deprecation notice | Consumers see replacement version | Triage |

### Batch 14

**Catalog dependencies and release history** — 0/15 historically closed; 7 verification; 8 dev triage; 0 external; 15 internal (9 P0), 64 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-027 | P0 | 4 | Open | Add archive dependency preflight | Active references block unsafe archive | Triage |
| IDP-02-028 | P0 | 4 | Verification pending | Add immutable release event history | Publish/archive records retained | Verify |
| IDP-02-029 | P1 | 4 | Verification pending | Add release history pagination | Bounded timeline by cursor | Verify |
| IDP-02-030 | P1 | 4 | Verification pending | Add catalog search filters | Filter name, team, kind, status, version | Verify |
| IDP-02-034 | P1 | 4 | Verification pending | Add reverse dependency view | Consumers of a component discoverable | Verify |
| IDP-02-035 | P1 | 4 | Verification pending | Add dependency risk marker | Missing or archived dependencies indicated | Verify |
| IDP-02-036 | P0 | 4 | Open | Add repository evidence refresh | Host-owned credential and exact ref | Triage |
| IDP-02-037 | P2 | 4 | Open | Add license metadata projection | Known license displayed; unknown preserved | Triage |
| IDP-02-039 | P1 | 4 | Open | Add catalog ownership summary | Team membership scoped and auditable | Triage |
| IDP-02-040 | P0 | 4 | Open | Add catalog registration form selector | Canonical profiles rather than arbitrary text | Triage |
| IDP-02-042 | P0 | 4 | Verification pending | Add source corruption regression | Tampered stored plan rejected | Verify |
| IDP-02-043 | P0 | 4 | Verification pending | Test release restart persistence | Stored source remains byte-identical | Verify |
| IDP-02-044 | P0 | 4 | Open | Test concurrent duplicate publication | Only one revision transition succeeds | Triage |
| IDP-02-045 | P0 | 4 | Open | Test release owner and reviewer separation | Same principal cannot bypass approval | Triage |
| IDP-02-047 | P0 | 8 | Open | Add release publish/archive browser scenario | Editor registers and separate operator publishes | Triage |

### Batch 15

**Tenant runtime and Kingsman integration** — 0/15 historically closed; 9 verification; 6 dev triage; 0 external; 15 internal (14 P0), 60 original internal hours.

GAP-05: legacy provider tracing now preserves configured and offboarding; existing runtime and Kingsman implementations need individual route/UI review and live provider contract acceptance.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-048 | P0 | 4 | Open | Document component registration SOP | Ownership, version and provenance fields explained | Triage |
| IDP-03-008 | P0 | 4 | Verification pending | Add logical lifecycle status projection | Only name, region, state and revision exposed | Verify |
| IDP-03-009 | P0 | 4 | Verification pending | Add mock suspend/reactivate transitions | Expected revision and audit enforced | Verify |
| IDP-03-011 | P0 | 4 | Verification pending | Add scoped runtime fixture UI | Clearly labeled mock status and action | Verify |
| IDP-03-012 | P0 | 4 | Verification pending | Add real runtime provider contract | Exact host bindings and typed response validation remain | Verify |
| IDP-03-013 | P0 | 4 | Verification pending | Implement durable tenant fixture store | Fixture survives restart without live services | Verify |
| IDP-03-017 | P0 | 4 | Verification pending | Add runtime target registry | Host-configured project/tenant/environment mappings | Verify |
| IDP-03-018 | P0 | 4 | Verification pending | Validate provider response scope | Mismatched target rejected | Verify |
| IDP-03-019 | P0 | 4 | Verification pending | Add provider timeout handling | Timeout returns recoverable unknown state | Verify |
| IDP-03-020 | P0 | 4 | Verification pending | Add provisioning reconciliation | Inspect actual state before retry | Verify |
| IDP-03-029 | P1 | 4 | Open | Add runtime tenant directory summary | Draft and runtime status separate | Triage |
| IDP-03-034 | P0 | 4 | Open | Add Kingsman runtime realm status | Host-bound realm read and scope validation | Triage |
| IDP-03-035 | P0 | 4 | Open | Add Kingsman client lifecycle controls | Authorized create/update/revoke with audit | Triage |
| IDP-03-036 | P0 | 4 | Open | Add Kingsman redirect URI validation UI | Existing validation prevents unsafe redirects | Triage |
| IDP-03-037 | P0 | 4 | Open | Add Kingsman membership administration | Runtime memberships managed through canonical service | Triage |

### Batch 16

**Harbor and offboarding** — 1/15 historically closed; 2 verification; 12 dev triage; 0 external; 14 internal (13 P0), 68 original internal hours.

GAP-05: existing Harbor and offboarding functionality plus new tracing correction; live Harbor activation, traffic diagnostics, lifecycle/browser acceptance and OIDC discovery verification remain.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-03-038 | P0 | 4 | Open | Add Harbor runtime route inventory | Authenticated route/policy state displayed | Triage |
| IDP-03-039 | P0 | 4 | Open | Add Harbor policy dry run | No live traffic mutation during preview | Triage |
| IDP-03-040 | P0 | 4 | Open | Add Harbor policy apply approval | Exact reviewed revision before activation | Triage |
| IDP-03-041 | P0 | 4 | Open | Add Harbor rollback action | Prior accepted revision restored with audit | Triage |
| IDP-03-042 | P1 | 4 | Open | Add Harbor traffic diagnostics | Redacted bounded route metrics | Triage |
| IDP-03-043 | P0 | 4 | Open | Add tenant offboarding status workspace | Existing offboarding workflow visible | Triage |
| IDP-03-044 | P0 | 4 | Open | Add offboarding approval controls | Independent approver and legal hold enforced | Triage |
| IDP-03-045 | P0 | 4 | Verification pending | Test logical provisioning retry | Same request does not duplicate profile | Verify |
| IDP-03-046 | P0 | 4 | Open | Test concurrent provision collision | Different settings conflict | Triage |
| IDP-03-047 | P0 | 4 | Open | Test suspended-tenant access matrix | All restricted operations denied | Triage |
| IDP-03-048 | P0 | 4 | Verification pending | Test foreign runtime target and role | Scope and viewer denial | Verify |
| IDP-03-049 | P0 | 16 | Open | Add tenant provisioning browser journey | Create draft, provision fixture, suspend/reactivate | Triage |
| IDP-03-050 | P0 | 4 | Open | Document logical vs physical tenant lifecycle | No draft or fixture claimed live | Triage |
| IDP-04-014 | P0 | 4 | Open | Validate OIDC discovery metadata | Trusted issuer endpoints pinned | Triage |

### Batch 17

**OIDC and machine identity** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (15 P0), 60 original internal hours.

GAP-05: prior nonce/JWKS/refresh/MFA/service-account code plus async session authority integration. Need full HTTP/browser/IdP replay acceptance; do not treat all fifteen as unimplemented.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-04-015 | P0 | 4 | Open | Add nonce generation and persistence | Callback nonce matches initial request | Triage |
| IDP-04-016 | P0 | 4 | Open | Add JWKS retrieval and caching | Bounded cache and key rotation | Triage |
| IDP-04-017 | P0 | 4 | Open | Reject algorithm and key confusion | Unsupported algorithm/key rejected | Triage |
| IDP-04-018 | P0 | 4 | Open | Bind access and ID token subject | Mismatch rejects login | Triage |
| IDP-04-019 | P0 | 4 | Open | Implement refresh-token rotation | Reuse detection and encrypted storage | Triage |
| IDP-04-020 | P0 | 4 | Open | Add session renewal and absolute lifetime | Idle renewal cannot extend absolute limit | Triage |
| IDP-04-021 | P0 | 4 | Open | Add provider logout integration | Local revoke and trusted end-session endpoint | Triage |
| IDP-04-022 | P0 | 4 | Open | Add global logout for principal | All matching sessions revoked | Triage |
| IDP-04-023 | P0 | 4 | Open | Add authentication event audit | Login failure/success and revoke sanitized | Triage |
| IDP-04-038 | P0 | 4 | Open | Add service account creation | Machine identity separated from users | Triage |
| IDP-04-039 | P0 | 4 | Open | Add service account scope rotation | Old key revoked and new secret one-time | Triage |
| IDP-04-040 | P0 | 4 | Open | Add application API-key inventory | Redacted metadata and expiry | Triage |
| IDP-04-041 | P0 | 4 | Open | Add API-key revocation | Target verifies revoked credentials | Triage |
| IDP-04-042 | P0 | 4 | Open | Add emergency access process | Time-bound approval and audit | Triage |
| IDP-04-043 | P0 | 4 | Open | Add MFA-required sensitive actions | Fresh verified authentication required | Triage |

### Batch 18

**Teams and durable persistence** — 1/15 historically closed; 0 verification; 14 dev triage; 0 external; 14 internal (13 P0), 80 original internal hours.

GAP-04: PG v2/v3 session and config schema, bounded key rotation, eight-table migration rehearsal, scoped repository operations; actual active domain cutover, production driver, remaining domains and live two-pool tests remain. Team tests still pending.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-04-044 | P1 | 4 | Open | Add access review export | Scoped membership and grant evidence | Triage |
| IDP-04-045 | P0 | 4 | Open | Add team admin UI | Invite, revoke, assign and transfer controls | Triage |
| IDP-04-047 | P0 | 4 | Open | Test invitation concurrency and replay | Exactly one valid acceptance | Triage |
| IDP-04-048 | P0 | 4 | Open | Test session refresh races | Rotated session cannot be replayed | Triage |
| IDP-04-049 | P0 | 4 | Open | Test identity provider outages | Fail closed and show recoverable error | Triage |
| IDP-04-050 | P0 | 16 | Open | Add developer/team browser acceptance | Owner invites, member scopes and revoke tested | Triage |
| IDP-05-010 | P0 | 4 | Open | Introduce storage repository interfaces | Console services depend on durable contracts | Triage |
| IDP-05-011 | P0 | 16 | Open | Implement PostgreSQL repository adapter | Project, tenant, grant and release transactions supported | Triage |
| IDP-05-012 | P0 | 4 | Open | Add DB migration version table | Applied migrations tracked atomically | Triage |
| IDP-05-013 | P0 | 4 | Open | Add migration upgrade/downgrade tests | Existing local data preserved or documented | Triage |
| IDP-05-014 | P0 | 4 | Open | Implement multi-writer CAS tests | No lost update under independent connections | Triage |
| IDP-05-015 | P0 | 4 | Open | Add distributed rate-limit adapter | Shared limit across replicas | Triage |
| IDP-05-016 | P0 | 4 | Open | Add durable session store contract test | SQLite and production adapter same semantics | Triage |
| IDP-05-017 | P0 | 4 | Open | Add encryption key versioning | Old records readable during rotation | Triage |

### Batch 19

**Hosting security and sessions** — 7/15 historically closed; 8 verification; 0 dev triage; 0 external; 8 internal (8 P0), 32 original internal hours.

GAP-04: bounded PG rotation and cleanup APIs added; production scheduling, key rollout, readiness and current-head security acceptance pending.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-05-020 | P0 | 4 | Verification pending | Configure secure HTTPS cookie options | Secure, HttpOnly, appropriate SameSite | Verify |
| IDP-05-022 | P0 | 4 | Verification pending | Add trusted proxy configuration | Forwarded headers only from configured ingress | Verify |
| IDP-05-023 | P0 | 4 | Verification pending | Add CSRF token issuance | Per-session unpredictable token | Verify |
| IDP-05-024 | P0 | 4 | Verification pending | Enforce CSRF on all cookie mutations | Missing/mismatched token rejected | Verify |
| IDP-05-028 | P0 | 4 | Verification pending | Add request/body/header timeouts | Slow client cannot monopolize connection | Verify |
| IDP-05-029 | P0 | 4 | Verification pending | Add graceful shutdown and readiness | Inflight requests drain; unhealthy replica not ready | Verify |
| IDP-05-030 | P0 | 4 | Verification pending | Add liveness endpoint | No sensitive data or provider secrets | Verify |
| IDP-05-031 | P0 | 4 | Verification pending | Add readiness dependency checks | Database and key configuration verified | Verify |

### Batch 20

**Shared hosting, audit and DR** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (15 P0), 60 original internal hours.

GAP-04: previous hosting/audit/DR baseline and two-instance fixture updated. Real replica deployment, coordinated backup/restore, live audit sink and no-go gate remain; public hosting disabled.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-05-033 | P0 | 4 | Open | Add OpenTelemetry tracing | Request and provider spans with bounded attributes | Triage |
| IDP-05-034 | P0 | 4 | Open | Add external audit sink interface | Append-only evidence sink and failure handling | Triage |
| IDP-05-035 | P0 | 4 | Open | Implement audit sink mock | Failure, retry and duplicate event tested | Triage |
| IDP-05-036 | P0 | 4 | Open | Add backup snapshot command | Consistent database snapshot with checksum | Triage |
| IDP-05-037 | P0 | 4 | Open | Add restore validation command | Snapshot integrity and migration compatibility checked | Triage |
| IDP-05-038 | P0 | 4 | Open | Add backup retention configuration | Bounded policy and encrypted destination | Triage |
| IDP-05-039 | P0 | 4 | Open | Add disaster recovery runbook | Recovery and verification steps documented | Triage |
| IDP-05-040 | P0 | 4 | Open | Add shared-hosting Helm values | TLS ingress, secret refs and health probes | Triage |
| IDP-05-041 | P0 | 4 | Open | Add NetworkPolicy template | Only approved ingress and database egress | Triage |
| IDP-05-042 | P0 | 4 | Open | Add non-root container defaults | Read-only filesystem and restricted capabilities | Triage |
| IDP-05-043 | P0 | 4 | Open | Add resource requests/limits | CPU and memory budgets configured | Triage |
| IDP-05-044 | P0 | 4 | Open | Add replica and pod-disruption settings | Explicit availability baseline | Triage |
| IDP-05-045 | P0 | 4 | Open | Add deployment readiness checklist | No public bind before all P0 controls pass | Triage |
| IDP-05-046 | P0 | 4 | Open | Test two-instance session continuity | Login on one instance, access on another | Triage |
| IDP-05-047 | P0 | 4 | Open | Test cross-instance logout | All replicas deny revoked session | Triage |

### Batch 21

**Hosting and template acceptance** — 3/15 historically closed; 12 verification; 0 dev triage; 0 external; 12 internal (10 P0), 60 original internal hours.

GAP-02/04: independent pool and template/archive acceptance suites present; execute and remediate failures. No new acceptance claim.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-05-048 | P0 | 4 | Verification pending | Test distributed rate limiting | Combined requests enforce one limit | Verify |
| IDP-05-049 | P0 | 4 | Verification pending | Test backup/restore end to end | Restored data and access policy verified | Verify |
| IDP-05-050 | P0 | 16 | Verification pending | Add shared-hosting local integration harness | Two app instances, durable DB and mocked IdP | Verify |
| IDP-05-051 | P0 | 4 | Verification pending | Add load and resource exhaustion tests | Bounded memory and latency reported | Verify |
| IDP-05-052 | P0 | 4 | Verification pending | Add threat model and abuse case review | Trust boundaries and mitigations documented | Verify |
| IDP-06-026 | P0 | 4 | Verification pending | Add template dependency lock verification | Frozen lockfile build in fixture | Verify |
| IDP-06-027 | P0 | 4 | Verification pending | Build downloaded Node template | Clean extraction and test pass | Verify |
| IDP-06-028 | P0 | 4 | Verification pending | Build downloaded React template | Clean extraction and production build pass | Verify |
| IDP-06-029 | P0 | 4 | Verification pending | Build downloaded full-stack template | API/UI and tests pass | Verify |
| IDP-06-030 | P0 | 4 | Verification pending | Build downloaded React Native template | Typecheck and platform smoke test | Verify |
| IDP-06-034 | P2 | 4 | Verification pending | Add developer guide feedback action | Scoped feedback with bounded text | Verify |
| IDP-06-039 | P1 | 4 | Verification pending | Add package API example validation | Example typechecks against current declarations | Verify |

### Batch 22

**Developer toolkit and analytics** — 0/15 historically closed; 5 verification; 10 dev triage; 0 external; 15 internal (2 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-06-040 | P2 | 4 | Verification pending | Expand hooks/state/data-fetching playground | Deterministic interactive sample | Verify |
| IDP-06-041 | P2 | 4 | Verification pending | Expand forms and validation playground | Invalid, async and nested examples | Verify |
| IDP-06-042 | P2 | 4 | Verification pending | Expand component state coverage | Loading, empty, error, disabled, focus states | Verify |
| IDP-06-043 | P2 | 4 | Open | Add native component capability preview | Web/native boundaries clearly labeled | Triage |
| IDP-06-044 | P2 | 4 | Verification pending | Add theme typography and icon lifecycle | Versioned shared tokens and icon preview | Verify |
| IDP-06-045 | P2 | 4 | Open | Add translation catalog import validation | Unsafe keys and invalid placeholders denied | Triage |
| IDP-06-046 | P2 | 4 | Open | Add translation editor accessibility tests | Keyboard editing and error announcement | Triage |
| IDP-06-047 | P2 | 4 | Open | Add developer toolkit mobile viewport tests | No horizontal overflow in primary flows | Triage |
| IDP-06-048 | P0 | 4 | Open | Add template download browser test | Browser receives archive with expected digest | Triage |
| IDP-06-049 | P0 | 4 | Open | Add template authoring SOP | Review, version, validate and publish steps | Triage |
| IDP-07-006 | P1 | 4 | Verification pending | Provide product KPI dashboard | Saved dashboards and broader trends missing | Verify |
| IDP-07-009 | P1 | 4 | Open | Add product event ingestion examples | Generated application sends canonical events | Triage |
| IDP-07-015 | P1 | 4 | Open | Add event stream health panel | Freshness and last accepted event shown | Triage |
| IDP-07-019 | P1 | 4 | Open | Add time-window picker | UTC boundaries and max range enforced | Triage |
| IDP-07-023 | P1 | 4 | Open | Add retention curve widget | Cohort window and missing periods explained | Triage |

### Batch 23

**Analytics reports and scheduling** — 0/15 historically closed; 15 verification; 0 dev triage; 0 external; 15 internal (0 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-07-024 | P1 | 4 | Verification pending | Add funnel comparison chart | Conversion and drop-off from canonical report | Verify |
| IDP-07-025 | P1 | 4 | Verification pending | Add cohort segmentation widget | Scoped segment and bounded cardinality | Verify |
| IDP-07-027 | P1 | 4 | Verification pending | Add revenue metric integration | Canonical billing aggregate, no double-counting | Verify |
| IDP-07-028 | P2 | 4 | Verification pending | Add analytics report cache policy | Scope and window in cache key | Verify |
| IDP-07-029 | P1 | 4 | Verification pending | Add expensive query cancellation | Timeout and bounded execution | Verify |
| IDP-07-030 | P1 | 4 | Verification pending | Add report drilldown privacy policy | No unauthorized raw subject data | Verify |
| IDP-07-031 | P1 | 4 | Verification pending | Add dashboard export snapshot | Authorized projected values and timestamp | Verify |
| IDP-07-032 | P1 | 4 | Verification pending | Add report scheduling UI | Registered report types only | Verify |
| IDP-07-033 | P1 | 4 | Verification pending | Add scheduled report delivery fixture | Generated snapshot and delivery evidence | Verify |
| IDP-07-034 | P1 | 4 | Verification pending | Add scheduled report retry UI | Existing idempotency and retry policy reused | Verify |
| IDP-07-035 | P1 | 4 | Verification pending | Add experiment result confidence metadata | Sample size and limitations shown | Verify |
| IDP-07-036 | P1 | 4 | Verification pending | Add experiment exposure validation | Unknown variant and duplicate exposure denied | Verify |
| IDP-07-037 | P1 | 4 | Verification pending | Add experiment result export | Scoped, aggregate evidence | Verify |
| IDP-07-038 | P1 | 4 | Verification pending | Add growth campaign lifecycle | Draft, launch, pause, archive transitions | Verify |
| IDP-07-039 | P1 | 4 | Verification pending | Add referral policy management | Eligibility and limits via canonical growth logic | Verify |

### Batch 24

**Analytics privacy and configuration** — 0/15 historically closed; 1 verification; 14 dev triage; 0 external; 15 internal (0 P0), 72 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-07-040 | P1 | 4 | Open | Add referral abuse safeguards | Duplicate identity and excessive redemption denied | Triage |
| IDP-07-041 | P1 | 4 | Open | Add coupon performance analytics | Redemption and conversion summaries | Triage |
| IDP-07-042 | P2 | 4 | Open | Add campaign attribution contract | Explicit source/medium and attribution window | Triage |
| IDP-07-043 | P2 | 4 | Open | Add campaign conversion fixture | Known event sequence yields expected attribution | Triage |
| IDP-07-044 | P1 | 4 | Open | Add analytics permissions matrix | Viewer read, operator action, foreign tenant denial | Triage |
| IDP-07-045 | P1 | 4 | Open | Test analytics timezone and empty windows | Deterministic bucket boundaries | Triage |
| IDP-07-046 | P1 | 4 | Open | Test large-event query limits | Bounded results and safe degradation | Triage |
| IDP-07-048 | P1 | 16 | Open | Add analytics browser golden path | Seed events, save dashboard, run funnel and experiment | Triage |
| IDP-07-049 | P1 | 4 | Open | Add analytics privacy SOP | Consent, deletion, retention and reporting caveats | Triage |
| IDP-08-010 | P1 | 4 | Verification pending | Add configuration schema validation workflow | Explicit per-document schema and compatibility checks | Verify |
| IDP-08-014 | P1 | 4 | Open | Add typed config editor | Invalid field type shows precise validation error | Triage |
| IDP-08-016 | P1 | 4 | Open | Add per-environment config comparison | Scoped diffs and no secret exposure | Triage |
| IDP-08-017 | P1 | 4 | Open | Add environment config promotion | Separate target revision and approval | Triage |
| IDP-08-018 | P1 | 4 | Open | Add promotion conflict handling | Stale source/target returns conflict | Triage |
| IDP-08-019 | P1 | 4 | Open | Add scheduled publish request | UTC time and exact approved digest | Triage |

### Batch 25

**Configuration rollout and rollback** — 0/15 historically closed; 15 verification; 0 dev triage; 0 external; 15 internal (2 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-08-020 | P1 | 4 | Verification pending | Add durable scheduling job | Restart preserves pending publish | Verify |
| IDP-08-021 | P1 | 4 | Verification pending | Add scheduled publish cancellation | Only authorized pending request cancelled | Verify |
| IDP-08-022 | P1 | 4 | Verification pending | Add scheduled execution preflight | Revoked approval or drift prevents publish | Verify |
| IDP-08-024 | P1 | 4 | Verification pending | Add targeting rules editor | Supported operators and attributes validated | Verify |
| IDP-08-027 | P1 | 4 | Verification pending | Add rollout cohort binding | Canonical Miner cohort reference validated | Verify |
| IDP-08-028 | P1 | 4 | Verification pending | Add staged rollout plan | Step percentages and time windows defined | Verify |
| IDP-08-029 | P1 | 4 | Verification pending | Add rollout progression worker | Expected revision and lease enforced | Verify |
| IDP-08-030 | P1 | 4 | Verification pending | Add rollout halt action | Future stages stop immediately | Verify |
| IDP-08-031 | P0 | 4 | Verification pending | Add emergency kill switch | Authorized urgent disable and audit | Verify |
| IDP-08-032 | P1 | 4 | Verification pending | Add emergency rollback workflow | Prior safe revision restored | Verify |
| IDP-08-033 | P1 | 4 | Verification pending | Add rollback safety preflight | Schema compatibility and current revision checked | Verify |
| IDP-08-034 | P1 | 4 | Verification pending | Add feature flag archive policy | Referenced flag cannot silently disappear | Verify |
| IDP-08-037 | P1 | 4 | Verification pending | Add config change notification | Canonical event emitted once per revision | Verify |
| IDP-08-039 | P1 | 4 | Verification pending | Add rollout audit timeline | Actor, scope, digest and timestamp visible | Verify |
| IDP-08-043 | P0 | 4 | Verification pending | Test scheduled approval revocation | No publication after revoke | Verify |

### Batch 26

**Infrastructure governance and release** — 0/15 historically closed; 12 verification; 3 dev triage; 0 external; 15 internal (1 P0), 72 original internal hours.

GAP-06: proposal CAS, history and immutable release link now share a SQLite transaction; fault-injection regression added. Rollback/remediation artifact linkage, release image provenance, provider preflight and exact-head tests pending; AWS live provider still pending.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-08-046 | P0 | 4 | Verification pending | Test kill switch under provider failure | Safe state and explicit failure | Verify |
| IDP-08-047 | P1 | 16 | Verification pending | Add staged rollout browser scenario | Draft, approve, schedule, halt and restore | Verify |
| IDP-08-048 | P1 | 4 | Verification pending | Document configuration release SOP | Approval, rollout and emergency steps | Verify |
| IDP-09-007 | P1 | 4 | Needs enhancement | Expand AWS inventory workspace | Bounded cloud discovery and real credentials missing | Complete/enhance |
| IDP-09-008 | P1 | 4 | Verification pending | Add Infisical sync status projection | Host-bound redacted observation exists | Verify |
| IDP-09-009 | P1 | 4 | Verification pending | Add environment deployment binding registry | Project/environment/workload exact match | Verify |
| IDP-09-010 | P1 | 4 | Partial | Link release artifact digest to deployment proposal | Immutable source and image refs | Complete/enhance |
| IDP-09-011 | P1 | 4 | Verification pending | Validate container image digest policy | Mutable tags rejected for production | Verify |
| IDP-09-012 | P1 | 4 | Partial | Add deployment preflight validation | Resource, config, quota and dependency checks | Complete/enhance |
| IDP-09-013 | P1 | 4 | Verification pending | Add infrastructure change preview | OpenTofu plan summary without secrets | Verify |
| IDP-09-014 | P1 | 4 | Verification pending | Add plan approval record | Plan digest and independent reviewer recorded | Verify |
| IDP-09-015 | P1 | 4 | Verification pending | Add controlled OpenTofu execution adapter | Explicit host command allowlist and timeout | Verify |
| IDP-09-016 | P1 | 4 | Verification pending | Add plan expiry enforcement | Stale plan cannot execute | Verify |
| IDP-09-030 | P1 | 4 | Verification pending | Add Infisical reference catalog | Names and paths only, no secret values | Verify |
| IDP-09-031 | P1 | 4 | Verification pending | Add reference change approval | Exact reference revision and scope checked | Verify |

### Batch 27

**Secrets and observability operations** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (1 P0), 72 original internal hours.

GAP-06: inspect existing secret/observability/SLO/incident implementations; real provider evidence, scoped authorization and regression acceptance outstanding.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-09-032 | P1 | 4 | Open | Add secret rotation request contract | Host-bound provider action | Triage |
| IDP-09-033 | P1 | 4 | Open | Add mock rotation fixture | Success, stale revision and failure outcomes | Triage |
| IDP-09-034 | P1 | 4 | Open | Add rotation evidence view | Timestamp and version metadata, never values | Triage |
| IDP-09-035 | P1 | 4 | Open | Add secret access policy preview | Actor and reference access evaluated | Triage |
| IDP-09-036 | P1 | 4 | Open | Add secret sync stale-state indicator | Unavailable provider not healthy | Triage |
| IDP-09-037 | P1 | 4 | Open | Add scoped observability log query | Redacted bounded filters and pagination | Triage |
| IDP-09-038 | P1 | 4 | Open | Add trace lookup by correlation ID | Cross-tenant trace denied | Triage |
| IDP-09-039 | P1 | 4 | Open | Add metric query allowlist | Fixed metrics and bounded time windows | Triage |
| IDP-09-040 | P1 | 4 | Open | Add service SLO configuration | Explicit threshold and measurement source | Triage |
| IDP-09-041 | P1 | 4 | Open | Add incident timeline model | Deployments and alerts correlated | Triage |
| IDP-09-042 | P1 | 4 | Open | Add operational alert fixture | Deterministic degraded-service events | Triage |
| IDP-09-043 | P2 | 4 | Open | Add cloud cost estimate preview | Assumptions and unknowns labeled | Triage |
| IDP-09-045 | P0 | 4 | Open | Test secret redaction across error paths | Raw values absent from UI/logs | Triage |
| IDP-09-047 | P1 | 16 | Open | Add deployment browser golden path | Reviewed release to mock deployment and rollback | Triage |
| IDP-09-048 | P1 | 4 | Open | Document infrastructure and secret SOP | Provision, rotate, recover and audit steps | Triage |

### Batch 28

**CI/security evidence** — 0/15 historically closed; 1 verification; 14 dev triage; 0 external; 15 internal (1 P0), 60 original internal hours.

Potential consolidation regression: signed security proof may remain unverified; inspect attestation path and run native Batch 28 tests before closure.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-10-011 | P1 | 4 | Verification pending | Display security finding remediation lifecycle | Status controls delivered; current-head evidence needed | Verify |
| IDP-10-021 | P1 | 4 | Open | Add release evidence association | Artifact, release and exact commit bound | Triage |
| IDP-10-022 | P1 | 4 | Open | Add CI run history pagination | Bounded authenticated repository queries | Triage |
| IDP-10-023 | P1 | 4 | Open | Add failed-job diagnosis view | Sanitized failure summary without secrets | Triage |
| IDP-10-024 | P1 | 4 | Open | Add CI retry eligibility view | No arbitrary workflow execution | Triage |
| IDP-10-025 | P1 | 4 | Open | Add branch-protection evidence display | Required checks and observed status | Triage |
| IDP-10-026 | P1 | 4 | Open | Add SAST result normalization | Severity and rule mapped across supported scanners | Triage |
| IDP-10-027 | P1 | 4 | Open | Add dependency scan inventory | Package, advisory, version and remediation | Triage |
| IDP-10-028 | P0 | 4 | Open | Add secret scanning result projection | Never render discovered secret | Triage |
| IDP-10-029 | P1 | 4 | Open | Add container scan inventory | Image digest and vulnerability evidence | Triage |
| IDP-10-030 | P1 | 4 | Open | Add IaC scan result projection | Resource, rule and severity | Triage |
| IDP-10-031 | P1 | 4 | Open | Add DAST result projection | Redacted endpoint and finding category | Triage |
| IDP-10-032 | P1 | 4 | Open | Add vulnerability assignment | Scoped owner and due date | Triage |
| IDP-10-033 | P1 | 4 | Open | Add remediation proof association | Finding status separate from verified fix | Triage |
| IDP-10-034 | P1 | 4 | Open | Add security exception workflow | Time-limited approval and reason | Triage |

### Batch 29

**Scorecards and provider configuration** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (1 P0), 64 original internal hours.

GAP-06: provider binding and artifact recovery need exact-head review; verify setup/live provider and scorecard requirements.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-10-035 | P1 | 4 | Open | Add exception expiry enforcement | Expired exception fails policy | Triage |
| IDP-10-036 | P1 | 4 | Open | Add compliance control mapping | Evidence-linked control coverage | Triage |
| IDP-10-038 | P1 | 4 | Open | Add test pass-rate trend chart | Failed and skipped tests separate | Triage |
| IDP-10-041 | P1 | 4 | Open | Add accessibility scorecard | Automated checks and manual review evidence | Triage |
| IDP-10-042 | P2 | 4 | Open | Add dependency freshness score | Known versions and unknown status | Triage |
| IDP-10-044 | P1 | 4 | Open | Add project-level scorecard dashboard | Filter project, release, environment and date | Triage |
| IDP-10-046 | P1 | 4 | Open | Test scanner provider outage | Unknown not successful | Triage |
| IDP-10-048 | P1 | 8 | Open | Add scorecard browser acceptance | Green, failed, missing and stale scenarios | Triage |
| IDP-10-049 | P1 | 4 | Open | Add release acceptance checklist generator | All required current-head gates listed | Triage |
| IDP-10-050 | P0 | 4 | Open | Add CI artifact upload failure recovery | Preserve gate and retry supported artifact path | Triage |
| IDP-10-052 | P1 | 4 | Open | Document evidence and score recalculation SOP | No historical run used as current certification | Triage |
| IDP-11-001 | P1 | 4 | Needs enhancement | Display integration metadata inventory | Canonical SAAS-146 CRUD delivered; full provider setup missing | Complete/enhance |
| IDP-11-017 | P1 | 4 | Open | Add adapter deactivation workflow | New requests blocked after revoke | Triage |
| IDP-11-018 | P1 | 4 | Open | Add adapter replacement preview | Affected integrations and dependencies listed | Triage |
| IDP-11-019 | P1 | 4 | Open | Add adapter configuration rollback | Restore prior validated revision | Triage |

### Batch 30

**Adapter resilience, plugins and search** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (0 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-11-020 | P1 | 4 | Open | Add provider circuit breaker integration | Fail-fast and bounded half-open probes | Triage |
| IDP-11-021 | P1 | 4 | Open | Add retry policy editor | Safe capped retry/backoff config | Triage |
| IDP-11-022 | P1 | 4 | Open | Add failover configuration | Explicit compatible secondary provider | Triage |
| IDP-11-023 | P1 | 4 | Open | Add failover fixture tests | Primary outage routes only permitted actions | Triage |
| IDP-11-024 | P1 | 4 | Open | Add integration request correlation | Sanitized request ID and outcome | Triage |
| IDP-11-025 | P1 | 4 | Open | Add provider latency and error summaries | Bounded metric windows | Triage |
| IDP-11-026 | P1 | 4 | Open | Add rate-limit diagnostics | Provider quota and retry-after surfaced | Triage |
| IDP-11-029 | P1 | 4 | Open | Add plugin manifest review | Trusted allowlisted plugin and version | Triage |
| IDP-11-030 | P1 | 4 | Open | Add plugin activation/revocation UI | Canonical plugin lifecycle, no arbitrary code | Triage |
| IDP-11-031 | P1 | 4 | Open | Add plugin compatibility and dependency checks | Unsafe version combination denied | Triage |
| IDP-11-032 | P1 | 4 | Open | Add plugin activation audit history | Actor and exact version retained | Triage |
| IDP-11-033 | P1 | 4 | Open | Add search index inventory | Scope, freshness and provider state | Triage |
| IDP-11-034 | P1 | 4 | Open | Add search index creation/rebuild request | Authorized registered index only | Triage |
| IDP-11-035 | P1 | 4 | Open | Add search rebuild progress | Bounded status with retry and failure | Triage |
| IDP-11-036 | P1 | 4 | Open | Add search query playground | Tenant filter and result limit enforced | Triage |

### Batch 31

**AI and SaaS operational integration** — 0/15 historically closed; 2 verification; 13 dev triage; 0 external; 15 internal (0 P0), 72 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-11-037 | P1 | 4 | Open | Add search diagnostics fixture | Empty, stale and provider error states | Triage |
| IDP-11-038 | P1 | 4 | Open | Add AI model catalog filtering | Configured provider/model and availability | Triage |
| IDP-11-039 | P1 | 4 | Open | Add AI usage and latency dashboards | Token counts and scoped cost estimates | Triage |
| IDP-11-040 | P1 | 4 | Open | Add AI budget revision management | Existing budget policy and CAS | Triage |
| IDP-11-041 | P1 | 4 | Open | Add AI request timeout/failure fixture | Conservative reconciliation and no false charge | Triage |
| IDP-11-042 | P1 | 4 | Open | Add AI provider failover rules | Compatible model and approved budget | Triage |
| IDP-11-043 | P1 | 4 | Open | Add AI guardrail configuration preview | Canonical policy and explicit review | Triage |
| IDP-11-044 | P1 | 4 | Open | Test adapter cross-tenant config access | Foreign project/tenant denied | Triage |
| IDP-11-046 | P1 | 4 | Open | Test revoked provider and plugin denial | Subsequent actions blocked | Triage |
| IDP-11-047 | P1 | 16 | Open | Add adapter lifecycle browser acceptance | Configure mock, activate, fail, recover, revoke | Triage |
| IDP-11-048 | P1 | 4 | Open | Document adapter onboarding SOP | Version, secret refs, diagnostics and acceptance | Triage |
| IDP-12-005 | P1 | 4 | Verification pending | Create billing plans via SAAS-034 | Plan creation delivered; full plan lifecycle missing | Verify |
| IDP-12-006 | P1 | 4 | Verification pending | Create coupons via SAAS-045 | Coupon creation delivered; lifecycle acceptance missing | Verify |
| IDP-12-007 | P1 | 4 | Open | Add plan update/versioning policy | Existing subscriptions retain agreed plan | Triage |
| IDP-12-008 | P1 | 4 | Open | Add plan archival preflight | Active subscriptions and mappings checked | Triage |

### Batch 32

**Subscriptions, invoices and refunds** — 0/15 historically closed; 0 verification; 15 dev triage; 0 external; 15 internal (2 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-009 | P1 | 4 | Open | Add plan entitlement mapping UI | Canonical features and effective date validated | Triage |
| IDP-12-010 | P1 | 4 | Open | Add expiring entitlement override | Expiry and audit recorded | Triage |
| IDP-12-011 | P1 | 4 | Open | Add subscription quote preview | Amount, proration and expiry shown | Triage |
| IDP-12-012 | P1 | 4 | Open | Add subscription change approval | Quote digest and expected state verified | Triage |
| IDP-12-013 | P1 | 4 | Open | Add subscription cancellation/reactivation | Canonical legal transitions enforced | Triage |
| IDP-12-014 | P1 | 4 | Open | Add provider subscription reconciliation | Verified provider event drives state | Triage |
| IDP-12-015 | P1 | 4 | Open | Add invoice detail and download | Tenant scope and redacted billing data | Triage |
| IDP-12-016 | P1 | 4 | Open | Add invoice status reconciliation | Provider mismatch visible | Triage |
| IDP-12-017 | P1 | 4 | Open | Add refund initiation review | Amount, payment reference and approval validated | Triage |
| IDP-12-018 | P0 | 4 | Open | Add refund idempotency test | Duplicate request cannot double refund | Triage |
| IDP-12-019 | P0 | 4 | Open | Add verified refund webhook handling | Signed event and exact payment correlation | Triage |
| IDP-12-020 | P1 | 4 | Open | Add metering usage trends | Window, unit and overage breakdown | Triage |
| IDP-12-021 | P1 | 4 | Open | Add usage event deduplication test | Duplicate event counted once | Triage |
| IDP-12-022 | P1 | 4 | Open | Add quota exhaustion simulation | Write denied or overage handled by policy | Triage |
| IDP-12-023 | P1 | 4 | Open | Add billing mock payment failure flow | Pending/failed/recovered states distinguished | Triage |

### Batch 33

**Notifications and webhook integration** — 0/15 historically closed; 2 verification; 13 dev triage; 0 external; 15 internal (0 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-025 | P1 | 4 | Verification pending | Manage notification template metadata | SAAS-076 create/update/delete delivered | Verify |
| IDP-12-026 | P1 | 4 | Verification pending | Add notification template preview | Canonical rendering with fixture variables | Verify |
| IDP-12-027 | P1 | 4 | Open | Add notification template versioning | Published revision immutable | Triage |
| IDP-12-028 | P1 | 4 | Open | Add notification channel configuration | Host references and approved channel types | Triage |
| IDP-12-029 | P1 | 4 | Open | Add channel activation approval | Exact revision and independent review | Triage |
| IDP-12-030 | P1 | 4 | Open | Add recipient preferences UI | Existing preferences capability scoped | Triage |
| IDP-12-031 | P1 | 4 | Open | Add delivery attempt details | Redacted receipt and retry status | Triage |
| IDP-12-032 | P1 | 4 | Open | Add notification retry action | Registered handler and idempotency enforced | Triage |
| IDP-12-033 | P1 | 4 | Open | Add dead-letter queue workspace | Bounded failed delivery inventory | Triage |
| IDP-12-034 | P1 | 4 | Open | Add notification mock delivery provider | Success, bounce and timeout scenarios | Triage |
| IDP-12-035 | P1 | 4 | Open | Add notification retry regression | No duplicate recipient delivery | Triage |
| IDP-12-038 | P1 | 4 | Open | Add webhook endpoint registration | HTTPS endpoint allowlist and SSRF protection | Triage |
| IDP-12-039 | P1 | 4 | Open | Add webhook secret rotation reference | One-time secret or host reference only | Triage |
| IDP-12-040 | P1 | 4 | Open | Add webhook event subscription editor | Registered event types validated | Triage |
| IDP-12-041 | P1 | 4 | Open | Add webhook endpoint disable action | Future delivery blocked | Triage |

### Batch 34

**Webhooks and workflows** — 0/15 historically closed; 2 verification; 13 dev triage; 0 external; 15 internal (2 P0), 60 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-042 | P1 | 4 | Open | Add webhook delivery attempts view | Bounded sanitized metadata | Triage |
| IDP-12-043 | P1 | 4 | Open | Add webhook replay approval | Verified event ID and replay idempotency | Triage |
| IDP-12-044 | P0 | 4 | Open | Add webhook signature failure fixture | Invalid signature denied | Triage |
| IDP-12-045 | P1 | 4 | Open | Add webhook replay duplication test | Same event cannot repeat side effect | Triage |
| IDP-12-047 | P1 | 4 | Verification pending | Manage registered report scheduling | Schedule/reschedule/cancel code delivered | Verify |
| IDP-12-048 | P1 | 4 | Open | Add workflow template registry | Approved workflow type and input schema | Triage |
| IDP-12-049 | P1 | 4 | Open | Add workflow draft and version review | Exact definition and approval | Triage |
| IDP-12-050 | P1 | 4 | Verification pending | Add workflow execution request | Canonical workflow engine and scoped actor | Verify |
| IDP-12-051 | P1 | 4 | Open | Add workflow run timeline | Steps, retry, failure and duration visible | Triage |
| IDP-12-052 | P1 | 4 | Open | Add workflow cancellation/recovery | Safe state transitions and lease handling | Triage |
| IDP-12-053 | P0 | 4 | Open | Add workflow retry idempotency fixture | Completed steps not reexecuted | Triage |
| IDP-12-054 | P1 | 4 | Open | Add workflow approval inbox | Independent authorized reviewer | Triage |
| IDP-12-055 | P1 | 4 | Open | Add report snapshot download verification | Snapshot digest and scope checked | Triage |
| IDP-12-056 | P1 | 4 | Open | Add report delivery configuration | Approved destination references only | Triage |
| IDP-12-057 | P1 | 4 | Open | Add report scheduling browser test | Create, reschedule, cancel and verify snapshot | Triage |

### Batch 35

**Storage retention and customer administration** — 0/15 historically closed; 1 verification; 14 dev triage; 0 external; 15 internal (1 P0), 60 original internal hours.

GAP-03 related: historical object ledger, holds, retention, exports and customer UI need individual parity and independent acceptance.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-069 | P1 | 4 | Verification pending | Add storage usage dashboard | Bounded domain aggregates and freshness | Verify |
| IDP-12-074 | P0 | 4 | Open | Add legal hold lifecycle UI | Authorized hold/release and audit | Triage |
| IDP-12-075 | P1 | 4 | Open | Add retention policy preview | Exact affected snapshot and scope | Triage |
| IDP-12-076 | P1 | 4 | Open | Add retention approval acceptance | Reviewer separation and stale snapshot denial | Triage |
| IDP-12-077 | P1 | 4 | Open | Add large-domain export manifest | Batch sequence and digest integrity | Triage |
| IDP-12-078 | P1 | 4 | Open | Add domain export restart/recovery | Resume without skipping or leaking records | Triage |
| IDP-12-082 | P1 | 4 | Open | Test large provider inventory traversal | More than 10,000 objects per domain | Triage |
| IDP-12-087 | P1 | 4 | Open | Add customer team member directory | Tenant members only with scoped pagination | Triage |
| IDP-12-088 | P1 | 4 | Open | Add customer invite and revoke controls | Canonical membership permissions | Triage |
| IDP-12-089 | P1 | 4 | Open | Add customer subscription overview | Own plan and billing status only | Triage |
| IDP-12-090 | P1 | 4 | Open | Add customer subscription change request | Quote and verified runtime action | Triage |
| IDP-12-091 | P1 | 4 | Open | Add customer invoice downloads | Own tenant and authorized file only | Triage |
| IDP-12-092 | P1 | 4 | Open | Add customer integration settings | Allowed metadata and no raw secrets | Triage |
| IDP-12-093 | P1 | 4 | Open | Add customer audit history projection | Own actions only and redacted metadata | Triage |
| IDP-12-094 | P1 | 4 | Open | Add support ticket assignment | Authorized assignee and revision | Triage |

### Batch 36

**Support, realtime and offline** — 0/15 historically closed; 0 verification; 14 dev triage; 1 external; 14 internal (1 P0), 68 original internal hours.

Existing support, realtime and offline components need exact-head integration review and scope/failure tests; one external acceptance remains.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-095 | P1 | 4 | Open | Add support ticket comments | Tenant/actor scope and bounded content | Triage |
| IDP-12-096 | P1 | 4 | Open | Add support SLA policy and escalation | Time windows and registered escalation action | Triage |
| IDP-12-097 | P1 | 4 | Open | Add support ticket customer-visible status | Internal notes excluded | Triage |
| IDP-12-098 | P1 | 4 | Open | Add realtime presence aggregate dashboard | No individual private session leakage | Triage |
| IDP-12-099 | P1 | 4 | Open | Add realtime connection diagnostics | Bounded counts and disconnect reasons | Triage |
| IDP-12-100 | P1 | 4 | Open | Add collaboration conflict diagnostics | Scoped conflict metadata | Triage |
| IDP-12-101 | P1 | 4 | Open | Add offline sync health workspace | Pending retries and failure counts | Triage |
| IDP-12-102 | P1 | 4 | Open | Add offline replay diagnostics | Idempotency and ordering evidence | Triage |
| IDP-12-103 | P1 | 4 | Open | Add offline conflict resolution preview | Explicit review, no silent overwrite | Triage |
| IDP-12-104 | P1 | 4 | Open | Add offline failure recovery browser scenario | Deterministic replay and conflict recovery | Triage |
| IDP-12-105 | P0 | 4 | Open | Test customer/console identity boundary | Operator and customer audiences cannot interchange | Triage |
| IDP-12-106 | P1 | 4 | Open | Test customer billing and team isolation | Foreign tenant reads and writes denied | Triage |
| IDP-12-107 | P1 | 16 | Open | Add customer self-service browser journey | Preferences, team, billing and support paths | Triage |
| IDP-12-108 | P1 | 4 | Open | Add SaaS operations runbook | Billing, delivery, workflow, storage and customer recovery | Triage |
| IDP-01-050 | P0 | 4 | External blocked | Verify golden path on real staging target | Staging app accessible with recorded deployment evidence | External |

### Batch 37

**External acceptance** — 0/15 historically closed; 0 verification; 0 dev triage; 15 external; 0 internal (0 P0), 0 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-049 | P0 | 4 | External blocked | Verify real repository/artifact association | Authenticated provider returns matching commit and digest | External |
| IDP-03-051 | P0 | 8 | External blocked | Verify actual tenant provisioning on staging | Identity, gateway and database records independently confirmed | External |
| IDP-03-052 | P0 | 4 | External blocked | Verify suspension across real services | Active tokens and provider calls denied | External |
| IDP-04-051 | P0 | 8 | External blocked | Validate real enterprise OIDC interoperability | Live provider conformance and logout evidence | External |
| IDP-05-053 | P0 | 8 | External blocked | Verify TLS ingress on staging | Real certificate, proxy and cookie evidence | External |
| IDP-05-054 | P0 | 8 | External blocked | Verify production database failover | Replica recovery and integrity measured | External |
| IDP-05-055 | P0 | 4 | External blocked | Validate actual backup destination and restore | Independent recovery evidence | External |
| IDP-07-050 | P0 | 4 | External blocked | Verify live application event ingestion | Real app event arrives with matching scope | External |
| IDP-08-049 | P0 | 4 | External blocked | Validate client rollout on staging | Real generated app consumes intended revision | External |
| IDP-09-049 | P0 | 8 | External blocked | Validate AWS staging deployment | Actual cloud resources and health evidence | External |
| IDP-09-050 | P0 | 4 | External blocked | Verify real Infisical rotation/sync | Provider version and application reconciliation | External |
| IDP-09-051 | P0 | 4 | External blocked | Verify production observability backend | Real scoped metrics, logs and traces | External |
| IDP-10-053 | P0 | 4 | External blocked | Verify real signed build provenance | Independent trusted attestation validated | External |
| IDP-10-054 | P0 | 4 | External blocked | Verify staging load and security gates | Measured environment acceptance recorded | External |
| IDP-11-049 | P0 | 8 | External blocked | Verify selected real adapters | Credentials and provider contract outcomes recorded | External |

### Batch 38

**External and historical reference** — 10/15 historically closed; 0 verification; 0 dev triage; 5 external; 0 internal (0 P0), 0 original internal hours.

| Task ID | Priority | h | Status | Pending engineering / acceptance | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-024 | P0 | 4 | External blocked | Verify real payment provider reconciliation | Live signed webhook and settlement evidence | External |
| IDP-12-036 | P0 | 4 | External blocked | Verify live notification delivery | Provider receipt and target recipient evidence | External |
| IDP-12-046 | P0 | 4 | External blocked | Verify real webhook delivery | External receiver confirms signed delivery | External |
| IDP-12-083 | P0 | 4 | External blocked | Verify real S3/MinIO provider pagination and deletion | Actual version, permission and quota evidence | External |
| IDP-12-109 | P0 | 4 | External blocked | Verify live customer runtime integrations | Real membership, billing and support evidence | External |

### Batch 39

**Release and tenant baseline** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 40

**Tenant and identity baseline** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 41

**Identity, hosting and templates baseline** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 42

**Templates, analytics and config baseline** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 43

**Config, infrastructure and quality baseline** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 44

**Quality, adapters and SaaS baseline** — 15/15 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 45

**SaaS baseline** — 8/8 historically closed; 0 verification; 0 dev triage; 0 external; 0 internal (0 P0), 0 original internal hours.

No outstanding canonical task. Retain historical evidence; regression test if affected by integration changes.

### Batch 08 implementation evidence (latest iteration)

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

### Batch 09 implementation evidence (latest iteration)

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

## 5. Acceptance and updates

Update this derived report after canonical changes; independently validate all counts and regenerate the canonical HTML projection when statuses actually change. Record exact implementation commit, test commands/results, scope, environment and reviewer. No full workspace build, live provider or repository-native regression run is claimed for this pass; the isolated four-case test is scoped to the persistence boundary. Actual closed count stays 232. See [pending operational metrics](./CONSOLE_IDP_PENDING_METRICS.md) and [integration closure tracker](./CONSOLE_IDP_INTEGRATION_CLOSURE.md).
