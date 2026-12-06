# Console / IDP — batch-wise remaining engineering and acceptance

**Reconciled merged main:** 2026-12-06 · [`fa6ec3d`](https://github.com/snrakshith/saplings/commit/fa6ec3d8acede68d810e7fc4866900e5780cea3c) · merged [#61](https://github.com/snrakshith/saplings/pull/61), [#77](https://github.com/snrakshith/saplings/pull/77), [#98](https://github.com/snrakshith/saplings/pull/98), [#99](https://github.com/snrakshith/saplings/pull/99). This is the current execution backlog derived from the corrected [canonical master](./CONSOLE_IDP_ENGINEERING_CHECKLIST.md), current PR #100 projection, with [HTML projection](./CONSOLE_IDP_ENGINEERING_CHECKLIST.html). [Frozen batch assignments](./CONSOLE_IDP_ENGINEERING_BATCHES.md) remain byte-identical (`8218926882fdae4199de179baeaafb7677c28bd2`). Prior planning overlay and detailed historical evidence: [previous backlog at merged main](https://github.com/snrakshith/saplings/blob/fa6ec3d8acede68d810e7fc4866900e5780cea3c/docs/CONSOLE_IDP_BATCH_PENDING_BACKLOG.md). Initial reconciliation was documentation-only; PR #100 now includes the implementation follow-ups described below. No CI changes.

## 1. Metrics and interpretation

| Status / execution queue | Before reconciliation | Reconciled |
|---|---:|---:|
| Total | 668 | 668 |
| Closed (historical and newly accepted) | 232 | 240 |
| Verification pending (merged and PR #100 implementation evidence) | 106 | 392 |
| Partial | 3 | 3 |
| Needs enhancement | 2 | 1 |
| Open | 304 | 11 |
| External blocked | 21 | 21 |
| Internal outstanding | 415 | 407 |
| Documented closure | 34.73% | 35.93% |

### Current engineering queues (mutually exclusive)

| Queue | Tasks |
|---|---:|
| Closed (historical and newly accepted) | 240 |
| Verification pending | 392 |
| Further engineering (Partial + Needs enhancement + explicitly pending Open) | 4 |
| Assessment pending (Open, implementation not established in inspected active path) | 11 |
| External blocked | 21 |
| Total | 668 |

**286 additional verification-pending tasks**; **294 fewer rows in the old development/assessment queue**, from 309 to 15. 632/668 (94.61%) have historical closure or merged implementation evidence sufficient to prioritize verification; this is not a measured runtime implementation or readiness percentage. 4 have documented specific gaps, 11 need targeted assessment. Verification may reveal additional defects. Eight Batch 29 tasks now have scoped closure evidence.

- 13 fully historically closed batches: 01, 02, 03, 04, 05, 06, 39, 40, 41, 42, 43, 44, 45.
- 26 batches with verification-only internal work: 07, 08, 09, 10, 11, 12, 14, 15, 16, 17, 19, 21, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33, 34, 35, 36 (some also have external acceptance).
- 3 batches with documented further engineering; 1 batch with assessment pending.
- Internal P0 outstanding: 160. Total internal original estimate 1752 hours; external 108 hours; not hours remaining.
- If all 392 verification tasks pass narrow acceptance, 632/668 (94.61%) could close, leaving 4 development, 11 assessment and 21 external. Conditional target only.

## 2. All 45 batches — reconciliation matrix

**Dev is current documented further engineering, not historical Open/Partial/Enhancement.** Assessment is separate. Verify is canonical Verification pending after reconciliation. Every row sums to Total; Internal = Verify + Dev + Assessment. Old Dev is historical comparison only.

| Batch | Scope | Total | Closed | Verify | Dev | Assessment | External | Internal | P0 | Old Dev |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [01](#batch-01) | Developer teams and roles | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [02](#batch-02) | Application lifecycle | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [03](#batch-03) | Analytics foundations | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [04](#batch-04) | Remote configuration foundations | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [05](#batch-05) | Quality scorecards | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [06](#batch-06) | Adapter governance | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [07](#batch-07) | Tenant setup and lifecycle | 15 | 11 | 4 | 0 | 0 | 0 | 4 | 4 | 1 |
| [08](#batch-08) | AWS/Kubernetes diagnostics | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 1 | 15 |
| [09](#batch-09) | Template registry and MCP | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 12 | 15 |
| [10](#batch-10) | Storage governance | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 4 | 15 |
| [11](#batch-11) | Project and application wizard | 15 | 11 | 4 | 0 | 0 | 0 | 4 | 4 | 0 |
| [12](#batch-12) | Application handoff and release workflow | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 12 | 14 |
| [13](#batch-13) | Release provenance and repository association | 15 | 0 | 4 | 0 | 11 | 0 | 15 | 13 | 11 |
| [14](#batch-14) | Catalog dependencies and release history | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 9 | 8 |
| [15](#batch-15) | Tenant runtime and Kingsman integration | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 14 | 6 |
| [16](#batch-16) | Harbor and offboarding | 15 | 1 | 14 | 0 | 0 | 0 | 14 | 13 | 12 |
| [17](#batch-17) | OIDC and machine identity | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 15 | 15 |
| [18](#batch-18) | Teams and durable persistence | 15 | 1 | 12 | 2 | 0 | 0 | 14 | 13 | 14 |
| [19](#batch-19) | Hosting security and sessions | 15 | 7 | 8 | 0 | 0 | 0 | 8 | 8 | 0 |
| [20](#batch-20) | Shared hosting, audit and DR | 15 | 0 | 14 | 1 | 0 | 0 | 15 | 15 | 15 |
| [21](#batch-21) | Hosting and template acceptance | 15 | 3 | 12 | 0 | 0 | 0 | 12 | 10 | 0 |
| [22](#batch-22) | Developer toolkit and analytics | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 2 | 10 |
| [23](#batch-23) | Analytics reports and scheduling | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 0 | 0 |
| [24](#batch-24) | Analytics privacy and configuration | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 0 | 14 |
| [25](#batch-25) | Configuration rollout and rollback | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 2 | 0 |
| [26](#batch-26) | Infrastructure governance and release | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 1 | 3 |
| [27](#batch-27) | Secrets and observability operations | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 1 | 15 |
| [28](#batch-28) | CI/security evidence | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 1 | 14 |
| [29](#batch-29) | Scorecards and provider configuration | 15 | 8 | 6 | 1 | 0 | 0 | 7 | 0 | 15 |
| [30](#batch-30) | Adapter resilience, plugins and search | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 0 | 15 |
| [31](#batch-31) | AI and SaaS operational integration | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 0 | 13 |
| [32](#batch-32) | Subscriptions, invoices and refunds | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 2 | 15 |
| [33](#batch-33) | Notifications and webhook integration | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 0 | 13 |
| [34](#batch-34) | Webhooks and workflows | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 2 | 13 |
| [35](#batch-35) | Storage retention and customer administration | 15 | 0 | 15 | 0 | 0 | 0 | 15 | 1 | 14 |
| [36](#batch-36) | Support, realtime and offline | 15 | 0 | 14 | 0 | 0 | 1 | 14 | 1 | 14 |
| [37](#batch-37) | External acceptance | 15 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 |
| [38](#batch-38) | External and historical reference | 15 | 10 | 0 | 0 | 0 | 5 | 0 | 0 | 0 |
| [39](#batch-39) | Release and tenant baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [40](#batch-40) | Tenant and identity baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [41](#batch-41) | Identity, hosting and templates baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [42](#batch-42) | Templates, analytics and config baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [43](#batch-43) | Config, infrastructure and quality baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [44](#batch-44) | Quality, adapters and SaaS baseline | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| [45](#batch-45) | SaaS baseline | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total** | | 668 | 240 | 392 | 4 | 11 | 21 | 407 | 160 | 309 |

## 3. Engineering iteration closure priorities

| Gap | Primary scope | Remaining actions |
|---|---|---|
| GAP-01 | Batch 08 | Exact rollback/remediation lineage, partial-resource fault simulation and PostgreSQL dispatch contract submitted; verify SQLite/HTTP/browser, two-pool dispatch, runtime cutover and real provider. |
| GAP-02 | Batches 09, 11, 21–22 | Reviewed wizard eligibility implemented; verify integrated approval and migration; compatibility and manifest capability projection implemented; opt-in MCP process isolation and SDK v2 transport signal propagation implemented; verify archive/build/browser/actual transport; remote provider-specific side-effect fencing remains an acceptance boundary. |
| GAP-03 | Batches 10, 35 | Bounded native SQLite broker, reviewed legacy S3 extraction/import, ledger adoption, exclusive writer cutover, native quota and deletion evidence submitted; verify IAM freeze, source inventory parity, Starter, durable DB, browser and provider acceptance. |
| GAP-04 | Batches 18–21 | Active draft/grant/release/audit boundaries, PostgreSQL release/reference migration, transactional audit and host coordination/async ingress submitted; authoritative writer cutover, remaining domain/audit migration, driver selection, public ingress/HA and real restore remain. Private HTTPS/Gateway profile submitted; keep public hosting disabled. |
| GAP-05 | Batches 07, 15–17 | Native exclusive configuration-resource provider and host-only materialization submitted, including ownership-aware inverse operations and recovery; verify full workflow, real runtime and external provider separately. Managed Kingsman client lifecycle and ordinary membership, realm inspection, redirect validation, Harbor live diagnostics and refresh issuance fence submitted; verify integrated runtime and IdP. |
| GAP-06 | Batches 26–30 | Native AWS inventory, concrete Kubernetes preflight and recovery lineage revalidation submitted; external broker and live-provider acceptance pending. Native adapter host covers two catalog types; remaining provider setup still needs enhancement. Verify integrated lineage and restored signed remediation proof write path (IDP-10-033). |
| GAP-07 | Batch 13 and all | Assess release/provenance lifecycle against active and adjacent routes; maintain canonical evidence. |
| GAP-08 | All | Run exact-main build/typecheck and targeted regression/browser/transport/DB suites; live acceptance separately. |

Scopes overlap, not additive. PR #100 implements reviewed-template eligibility in the existing Batch 11 wizard and restores signed proof binding in Batch 28. Integrated acceptance remains pending. Batch 22 lifecycle examples and Batch 24 bounded queries and signed runtime promotion are submitted; verify the actual independent runtime HTTP/browser flows. Batch 33 contract-backed durable retry transport submitted; verify actual idempotent provider endpoint, not synthetic delivery.

### Execution order

1. Establish exact-head build/typecheck and independent acceptance; prioritize the P0 verification tasks. No CI workflow changes.
2. Resolve 4 documented further-engineering items below, prioritized by P0/P1/P2, dependencies and actual acceptance scope.
3. Assess 11 Batch 13 open rows against active release store, routes and adjacent catalog/quality code before duplicating functionality.
4. Close verified rows individually in canonical Markdown, regenerate HTML and refresh matrix. Record exact implementation/test scope and results.
5. Complete 21 external tasks with actual providers and staging; mock evidence cannot certify them.

### Specific remaining engineering queue

| Batch | Task | Priority | Status | Remaining action |
|---|---|---|---|---|
| 18 | IDP-05-010 | P0 | Partial | PR #100 f49943a: active Console audit middleware and audit query now use async AuditRepository; shared ingress budget is injectable, tracked request drain covers asynchronous audit outcomes; durable audit delivery uses an independent repository contract. Existing SQLite backend remains default. Team/catalog/application, infrastructure and other domain contracts plus unified runtime composition remain Partial. Latest follow-up: PR #100 bd464d1: team and catalog routes now await typed repository contracts and use tracked request work; catalog ownership audit uses the injected authoritative audit repository. PostgreSQL team/catalog implementations, application and other domain parity and unified runtime composition remain Partial. |
| 18 | IDP-05-011 | P0 | Partial | PR #100 f49943a: additive PostgreSQL schema v8 (prior v1-v7 unchanged), transaction-ordered append-only audit repository, filtered audit reads and CAS delivery checkpoint, sink replay contract; two-pool disposable acceptance runner submitted, not executed. Historical audit migration, remaining domain parity, production driver and startup selection remain Partial. Latest follow-up: PR #100 675a42a, 418962e: reviewed offline audit snapshot import preserves contiguous historical IDs, delivery checkpoints, sequence and sink retry identity; empty-target and replay reconciliation, bounded snapshots and disposable acceptance contract submitted. No PostgreSQL execution. Other domain migration, production driver and single-source runtime selection remain Partial. |
| 20 | IDP-05-044 | P0 | Partial | PR #100 ffab7d3: reusable PostgreSQL database-only fenced worker tick and disposable coordination contract submitted. Existing async ingress, audit drain and single-writer private profile retained. Full all-domain PostgreSQL startup/cutover, external side-effect fencing, multi-replica deployment and failover remain Partial; no HA activation or acceptance. Latest follow-up: PR #100 bd464d1: async team and catalog route work, including ownership audit, now participates in request drain. Existing single-replica guard retained. Full PostgreSQL cutover, provider fencing, HA and failover remain Partial. |
| 29 | IDP-11-001 | P1 | Needs enhancement | PR #100 ffab7d3, c90eef0, c934668: opt-in live scoped native adapter host for existing SQLite schema (read-only identity-fenced probe) and Resend sender-domain verification (fixed GET, no dispatch), exact host-controlled reference registry; fixture/live modes mutually exclusive. Other catalog providers and binding actual application consumers to active approved revisions remain unestablished. Native probe tests submitted, not executed. Needs enhancement. Latest follow-up: PR #100 418962e: native scoped probes extend SQLite/Resend to Auth0, Keycloak and WorkOS, validating exact HTTPS discovery, same-origin JWKS and usable RSA signing public keys. This is connectivity evidence only; token/membership, other providers and actual application consumption of active approved revisions remain unestablished. Tests submitted, not executed. Needs enhancement. Latest follow-up: PR #100 2fbbef2; console/test/batch-29-adapter-admission.test.mjs (2/2 passed), production helper blob fea8986b0fc4dd31c2047f1092edd027e5680b20, test blob 5825308a340c36eeeaaea50a3289cbfc812354b9. Exact revision/digest and cancellation checked before and after host binding resolution; real SQLite fixture state, simulated dispatch, active Console probe wired. Full adapter workflow and application consumers not exercised. Common admission fence is used by Console health probe, not actual Starter provider operation dispatch. Remaining provider setup and application consumption remain Needs enhancement. |

### Assessment queue (not established as new development)

| Batch | Task | Priority | Definition of done |
|---|---|---|---|
| 13 | IDP-02-015 | P0 | Trusted repository identifier tied to component |
| 13 | IDP-02-016 | P0 | Independent owner confirms repository link |
| 13 | IDP-02-017 | P0 | Exact repository commit is recorded |
| 13 | IDP-02-018 | P0 | Release points to verified artifact digest |
| 13 | IDP-02-019 | P0 | Unsigned and signed states differentiated |
| 13 | IDP-02-021 | P0 | Draft/stable/prerelease labels consistent |
| 13 | IDP-02-022 | P0 | Unauthorized actor cannot see private draft |
| 13 | IDP-02-023 | P0 | Required ownership and artifact checks shown |
| 13 | IDP-02-024 | P0 | Draft returned or rejected with audit |
| 13 | IDP-02-025 | P1 | Previous published version remains queryable |
| 13 | IDP-02-026 | P1 | Consumers see replacement version |

## 4. Exact outstanding items by batch

Each outstanding row appears exactly once in the detailed batch sections. The canonical master retains the complete task-level evidence, old status and transition history; earlier batch records are still authoritative for historical test evidence. Batch 29 narrow local acceptance and documentation review are recorded in the canonical tracker; full integrated runtime acceptance remains pending.

### Batch 01

**Developer teams and roles** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 02

**Application lifecycle** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 03

**Analytics foundations** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 04

**Remote configuration foundations** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 05

**Quality scorecards** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 06

**Adapter governance** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 07

**Tenant setup and lifecycle** — 11/15 closed; 4 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-03-014 | P0 | 4 | Verification pending | Add fixture seed tenant scenarios | Empty, active, suspended and failure cases deterministic | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-021 | P0 | 4 | Verification pending | Add failure compensation contract | Partial identity or config creation recoverable | PR #100 edf9e16, 5f63d0f, aeca876: opt-in native durable Kingsman/Harbor configuration-resource provider, exact approved artifact and ownership, atomic effect/receipt transaction, reverse recovery and consumption pin; host-only materialization command. Four isolated exact-source Node 22 real SQLite cases passed using a minimal transactional storage harness and configuration-validator stub. Full workflow/validators/export and external IdP/gateway process acceptance pending. Verification pending for bounded native configuration provider, not external account provisioning. |
| IDP-03-023 | P0 | 4 | Verification pending | Wire runtime suspension to SDK middleware | Suspended tenant denied on all protected writes | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-024 | P0 | 4 | Verification pending | Fence sessions for suspended tenant | Existing tokens cannot bypass status | Execute and record scoped acceptance; inspect failures before further development |

### Batch 08

**AWS/Kubernetes diagnostics** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-09-017 | P1 | 4 | Verification pending | Add AWS inventory mock fixture | VPC, subnet, EC2, EKS and RDS sample records | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-018 | P1 | 4 | Verification pending | Add AWS inventory pagination adapter | Bounded service-specific cursors | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-019 | P1 | 4 | Verification pending | Add AWS region/account scope validation | Unconfigured account denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-020 | P1 | 4 | Verification pending | Add resource dependency graph | Network, cluster and workload relationships | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-021 | P1 | 4 | Verification pending | Add Kubernetes workload health summary | Observed generation and status mapped | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-022 | P1 | 4 | Verification pending | Add Kubernetes namespace inventory | Only configured namespaces visible | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-023 | P1 | 4 | Verification pending | Add deployment readiness timeout | Failed readiness recorded, not marked deployed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-024 | P1 | 4 | Verification pending | Add rollback verification | Restored workload digest and health observed | PR #100 e9bef78, da070b1: rollback/remediation proposals derive exact previous deployed artifact from append-only approved/applying/deployed history and atomically link new proposal; source publication/digest and binding rechecked. HTTP governed rollback verification checks exact historical ancestry, live health/image and current revision; eight isolated lineage assertions passed with history/digest doubles. Full SQLite/HTTP/Kubernetes acceptance pending. |
| IDP-09-025 | P1 | 4 | Verification pending | Add drift remediation preview | Diff and remediation reason reviewed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-026 | P1 | 4 | Verification pending | Add deployment history cursor | Bounded audit and operation history | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-027 | P1 | 4 | Verification pending | Add deployment failure simulation | Partial apply, timeout and drift fixtures | PR #100 e9bef78: injected kubectl simulator executes actual Kubernetes adapter, persists one resource then throws; verifies uncertain state, no duplicate apply and reconcile only after independent completion of all declared resources. Regression submitted, not run; integrated and real-cluster fault acceptance pending. |
| IDP-09-028 | P1 | 4 | Verification pending | Add provider operation idempotency | Retry cannot duplicate deployment | PR #100 e9bef78, da070b1: additive PostgreSQL dispatch journal with current target/workload/binding/operation check, atomic claim, completed replay and fail-closed claimed/unknown state across hosts; two-pool disposable PG contract runner wired, not executed. Active Console still uses SQLite; distributed startup/cutover, provider worker fencing and live acceptance remain outside this bounded dispatch contract. |
| IDP-09-029 | P1 | 4 | Verification pending | Add interrupted deployment reconcile test | Recovery uses observed state | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-044 | P1 | 4 | Verification pending | Test cross-environment deployment denial | Production inaccessible to dev-only grant | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-046 | P0 | 4 | Verification pending | Test deployment concurrent worker fencing | Duplicate execution prevented | Execute and record scoped acceptance; inspect failures before further development |

### Batch 09

**Template registry and MCP** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-06-018 | P0 | 4 | Verification pending | Add source download to scaffold preview | Unregistered reviewed template downloadable | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-019 | P0 | 4 | Verification pending | Add template version registry | Version and source commit bound to profile | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-020 | P0 | 4 | Verification pending | Add template approval state | Only reviewed versions listed for golden path | PR #100 implementation 6878044, 895829f, 7c2275b; scoped approved release-matching candidates, immutable template/review hash on save and current eligibility checks before start/advance. Existing unpinned application lifecycle retained; previously saved legacy pins must be reviewed and saved in draft. Three isolated Node 22.16.0 cases passed using exact wizard-binding and review-evidence blobs 84a07c191e553361abffca06a271fb39edc57a54 and d88604be86604382c5ba5fd768439fba4e8bc906 with exact untrustedPreview function copied into a minimal module. Integrated SQLite/HTTP/browser and migration acceptance pending. |
| IDP-06-021 | P0 | 4 | Verification pending | Add template deprecation lifecycle | Deprecated template warns and replacement shown | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-022 | P0 | 4 | Verification pending | Add template package compatibility matrix | Supported Node/pnpm and package versions recorded | PR #100 d16fa93: stable Node/pnpm and catalog package range checks in active template workspace; undeclared and unsupported syntax reported explicitly. 15 isolated logic assertions across compatibility and capability cases passed using the serialized function definitions. Full workspace/browser, generated profile build and general semver acceptance pending. |
| IDP-06-023 | P0 | 4 | Verification pending | Add template capability selection UI | Required and optional capabilities shown | PR #100 d16fa93: active template workspace projects required, optional and development packages from exact generated manifests for selected profile/foundation/references; existing selectors preserved. Isolated manifest classification assertion passed; browser and generated category acceptance pending. |
| IDP-06-024 | P0 | 4 | Verification pending | Add template parameter schema form | Canonical validation errors surfaced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-025 | P0 | 4 | Verification pending | Add template documentation preview | README and setup instructions available | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-031 | P0 | 4 | Verification pending | Add template migration guidance | Old template update steps documented | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-032 | P2 | 4 | Verification pending | Add template search and tags | Profile and capability filtering | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-033 | P2 | 4 | Verification pending | Add template usage telemetry | No source contents or developer secrets recorded | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-035 | P0 | 4 | Verification pending | Add MCP tool confirmation for mutations | Explicit reviewed action; no autonomous execution | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-036 | P0 | 4 | Verification pending | Add MCP operation budget and cancellation | Per-request tool cap and timeout | PR #100 707a66c: corrected MCP SDK v2 context.mcpReq.signal propagation; per-call dispatch/deadline and server-instance operation/concurrency budget; POSIX process-group cancellation plus invocation ID/deadline for trusted isolated host adapters. In-memory transport and actual stdio regressions committed, not run. Local cancellation code submitted; remote provider side-effect idempotency/fencing and actual SDK transport acceptance remain provider/integration gates. |
| IDP-06-037 | P0 | 4 | Verification pending | Add MCP prompt injection regression | Retrieved documentation cannot grant tools | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-038 | P2 | 4 | Verification pending | Add package dependency graph preview | Actual manifest dependencies only | Execute and record scoped acceptance; inspect failures before further development |

### Batch 10

**Storage governance** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-061 | P0 | 4 | Verification pending | Add stable storage cursor key configuration | Restart/replica continuation supported | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-062 | P1 | 4 | Verification pending | Add storage upload request UI | Approved key, content type and size limits | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-063 | P1 | 4 | Verification pending | Add signed upload authorization | Scoped expiring URL and provider policy | PR #100 cc274fa, 0df26cb: real SQLite native broker with authenticated scoped control, signed expiring create-only PUT, exact byte and declared MIME checks, native actor/domain ACL, replay protection and durable grants; exact-source native tests 7/7 passed including real loopback HTTP. Full Starter/browser/TLS and separate AWS S3 acceptance pending. |
| IDP-12-064 | P1 | 4 | Verification pending | Add download authorization flow | Object-level read and short-lived link | PR #100 cc274fa, 0df26cb: native version-specific short-lived GET capability, scoped actor/domain ACL, immutable version and content hash check, no application credentials on transfer. Exact-source native tests 7/7 passed. Full Starter/browser/TLS and separate AWS S3 acceptance pending. |
| IDP-12-065 | P1 | 4 | Verification pending | Add storage metadata editing | Validated fields and expected version | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-066 | P1 | 4 | Verification pending | Add storage usage accounting | Tenant/domain bytes and object count tracked | PR #100 50a6115, 7a5a5a3, 4480c93, 446cedc: bounded tenant-scoped legacy S3 extraction uses current inventory, expected bucket owner, ETag/version checks, actual byte hashes, legal hold/retention, stable native version aliases and preserved actor ownership. Independently approved persisted manifest staging is wired to frozen native import; prior reviewed SDK ledger adoption remains mandatory. Source extraction/import and native owner regression tests submitted, not executed. Live IAM freeze, source-specific compatibility, archive retention, persistent-store parity and integrated acceptance remain. |
| IDP-12-067 | P0 | 4 | Verification pending | Add storage quota enforcement | Concurrent uploads cannot exceed reservation | PR #100 80ddf0f, 50a6115: mutually exclusive legacy S3/governed startup settings, durable one-way binding, transaction-fenced legacy CRUD and guarded signing, disabled direct SDK fallback. Existing reviewed native/SDK quota migration and native reservation enforcement retained. Four isolated Node v22.16.0 tests passed against exact storage-cutover.ts blob 7624be8e4649b19750da981adbf73df82f5ea9d3 using a serial transaction fixture. Workspace composition tests submitted, not run; old binaries, external IAM writers and grants must be revoked at cutover. Multi-replica database, real AWS and production acceptance pending. |
| IDP-12-068 | P1 | 4 | Verification pending | Add storage quota reservation recovery | Failed upload releases reserved capacity | PR #100 cc274fa, 0df26cb: native durable upload completion and expiry tombstones fence late grants, terminal evidence supports existing transactional pending-work recovery. Native tests 7/7 passed including reopen, expiry and independent DB handles. Starter recovery integration, DB scale and separate AWS provider acceptance pending. |
| IDP-12-070 | P1 | 4 | Verification pending | Add object delete proposal | Exact key and version with reason | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-071 | P0 | 4 | Verification pending | Add independent object delete approval | Legal hold and retention rechecked | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-072 | P1 | 4 | Verification pending | Add delete execution fencing | Version drift aborts destructive action | PR #100 cc274fa, 0df26cb: native conditional delete executes exact current version, native hold and retention checks atomically with durable operation receipt; pre-dispatch receipt fence denies later execution. Native tests 7/7 passed including holds, drift and replay. Full SDK durable DB/HTTP, cloud-native hold and provider acceptance pending. |
| IDP-12-073 | P1 | 4 | Verification pending | Add deletion reconciliation | Provider response and object absence verified | PR #100 cc274fa, 0df26cb: exact operation/key/version terminal deletion receipts persist across restart and commit atomically with deletion; unknown absence stays pending, recovery can fence an unissued operation. Native tests 7/7 passed. Full SDK recovery/fault acceptance and separate AWS S3 provider receipts pending. |
| IDP-12-079 | P1 | 4 | Verification pending | Add storage failure fixtures | Timeout, missing object, changed version and denial | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-080 | P1 | 4 | Verification pending | Test concurrent storage quota writes | Atomic reservations and rollback | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-081 | P0 | 4 | Verification pending | Test object deletion under legal hold | Provider delete not called | Execute and record scoped acceptance; inspect failures before further development |

### Batch 11

**Project and application wizard** — 11/15 closed; 4 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-01-006 | P0 | 4 | Verification pending | Persist golden-path wizard state | Reload restores selected template and completed steps | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-019 | P0 | 4 | Verification pending | Generate application review summary | File counts, packages and commands visible | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-031 | P0 | 4 | Verification pending | Surface per-stage progress timeline | UI distinguishes pending, running, failed, complete | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-032 | P0 | 4 | Verification pending | Add stage-specific error summary | Sanitized error and next action visible | Execute and record scoped acceptance; inspect failures before further development |

### Batch 12

**Application handoff and release workflow** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-01-033 | P1 | 4 | Verification pending | Add developer handoff instructions | Commands generated from selected profile | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-034 | P0 | 4 | Verification pending | Record runtime connection verification | Authenticated health evidence tied to scope | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-035 | P0 | 4 | Verification pending | Add app health observation freshness | Stale health is unknown, not healthy | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-038 | P0 | 4 | Verification pending | Add release and environment deep links | Navigation preserves exact application scope | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-039 | P2 | 4 | Verification pending | Add application dependency summary | Direct dependencies from canonical manifests | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-040 | P2 | 4 | Verification pending | Add developer journey instrumentation | Stage duration and outcome emitted without secrets | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-041 | P0 | 4 | Verification pending | Add accessible wizard keyboard navigation | Keyboard completes each review step | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-042 | P0 | 4 | Verification pending | Add empty/loading/error/retry states | No blank or misleading success states | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-044 | P0 | 4 | Verification pending | Test concurrent duplicate creation | Single app and operation record | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-045 | P0 | 4 | Verification pending | Test crash after provider success | Reconciliation prevents duplicate side effect | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-046 | P0 | 4 | Verification pending | Test failed stage resume | Successful previous stages not repeated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-047 | P0 | 16 | Verification pending | Add end-to-end golden-path browser journey | Create through mock deploy and runtime connection succeeds | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-048 | P0 | 4 | Verification pending | Add golden-path permission denial tests | Viewer and foreign project cannot mutate | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-049 | P0 | 4 | Verification pending | Add golden-path developer quickstart | Clean checkout follows documented workflow | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-008 | P0 | 4 | Verification pending | Store exact reviewed plan transactionally | Draft and source commit or rollback together | Execute and record scoped acceptance; inspect failures before further development |

### Batch 13

**Release provenance and repository association** — 0/15 closed; 4 verification; 0 development; 11 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-011 | P0 | 2 | Verification pending | Verify archive digest in browser | Mismatch prevents download | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-012 | P0 | 2 | Verification pending | Reject legacy missing source | No silent regenerated replacement | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-013 | P0 | 4 | Verification pending | Validate release owner metadata | Owner exists as team, not free-form string | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-015 | P0 | 4 | Open | Register source repository association | Trusted repository identifier tied to component | Assess active and adjacent implementation before coding |
| IDP-02-016 | P0 | 4 | Open | Add repository association review | Independent owner confirms repository link | Assess active and adjacent implementation before coding |
| IDP-02-017 | P0 | 4 | Open | Resolve source commit metadata | Exact repository commit is recorded | Assess active and adjacent implementation before coding |
| IDP-02-018 | P0 | 4 | Open | Bind release to immutable artifact ID | Release points to verified artifact digest | Assess active and adjacent implementation before coding |
| IDP-02-019 | P0 | 4 | Open | Add release provenance state | Unsigned and signed states differentiated | Assess active and adjacent implementation before coding |
| IDP-02-020 | P0 | 4 | Verification pending | Validate version semantic rules | Invalid version and excessive version segments rejected | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-021 | P0 | 4 | Open | Implement release channel metadata | Draft/stable/prerelease labels consistent | Assess active and adjacent implementation before coding |
| IDP-02-022 | P0 | 4 | Open | Add published release visibility policy | Unauthorized actor cannot see private draft | Assess active and adjacent implementation before coding |
| IDP-02-023 | P0 | 4 | Open | Add publish preflight checklist | Required ownership and artifact checks shown | Assess active and adjacent implementation before coding |
| IDP-02-024 | P0 | 4 | Open | Add release rejection and reason | Draft returned or rejected with audit | Assess active and adjacent implementation before coding |
| IDP-02-025 | P1 | 4 | Open | Add release supersession relation | Previous published version remains queryable | Assess active and adjacent implementation before coding |
| IDP-02-026 | P1 | 4 | Open | Add release deprecation notice | Consumers see replacement version | Assess active and adjacent implementation before coding |

### Batch 14

**Catalog dependencies and release history** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-027 | P0 | 4 | Verification pending | Add archive dependency preflight | Active references block unsafe archive | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-028 | P0 | 4 | Verification pending | Add immutable release event history | Publish/archive records retained | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-029 | P1 | 4 | Verification pending | Add release history pagination | Bounded timeline by cursor | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-030 | P1 | 4 | Verification pending | Add catalog search filters | Filter name, team, kind, status, version | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-034 | P1 | 4 | Verification pending | Add reverse dependency view | Consumers of a component discoverable | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-035 | P1 | 4 | Verification pending | Add dependency risk marker | Missing or archived dependencies indicated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-036 | P0 | 4 | Verification pending | Add repository evidence refresh | Host-owned credential and exact ref | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-037 | P2 | 4 | Verification pending | Add license metadata projection | Known license displayed; unknown preserved | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-039 | P1 | 4 | Verification pending | Add catalog ownership summary | Team membership scoped and auditable | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-040 | P0 | 4 | Verification pending | Add catalog registration form selector | Canonical profiles rather than arbitrary text | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-042 | P0 | 4 | Verification pending | Add source corruption regression | Tampered stored plan rejected | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-043 | P0 | 4 | Verification pending | Test release restart persistence | Stored source remains byte-identical | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-044 | P0 | 4 | Verification pending | Test concurrent duplicate publication | Only one revision transition succeeds | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-045 | P0 | 4 | Verification pending | Test release owner and reviewer separation | Same principal cannot bypass approval | Execute and record scoped acceptance; inspect failures before further development |
| IDP-02-047 | P0 | 8 | Verification pending | Add release publish/archive browser scenario | Editor registers and separate operator publishes | Execute and record scoped acceptance; inspect failures before further development |

### Batch 15

**Tenant runtime and Kingsman integration** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-048 | P0 | 4 | Verification pending | Document component registration SOP | Ownership, version and provenance fields explained | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-008 | P0 | 4 | Verification pending | Add logical lifecycle status projection | Only name, region, state and revision exposed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-009 | P0 | 4 | Verification pending | Add mock suspend/reactivate transitions | Expected revision and audit enforced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-011 | P0 | 4 | Verification pending | Add scoped runtime fixture UI | Clearly labeled mock status and action | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-012 | P0 | 4 | Verification pending | Add real runtime provider contract | Exact host bindings and typed response validation remain | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-013 | P0 | 4 | Verification pending | Implement durable tenant fixture store | Fixture survives restart without live services | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-017 | P0 | 4 | Verification pending | Add runtime target registry | Host-configured project/tenant/environment mappings | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-018 | P0 | 4 | Verification pending | Validate provider response scope | Mismatched target rejected | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-019 | P0 | 4 | Verification pending | Add provider timeout handling | Timeout returns recoverable unknown state | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-020 | P0 | 4 | Verification pending | Add provisioning reconciliation | Inspect actual state before retry | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-029 | P1 | 4 | Verification pending | Add runtime tenant directory summary | Draft and runtime status separate | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-034 | P0 | 4 | Verification pending | Add Kingsman runtime realm status | Host-bound realm read and scope validation | PR #100 b6971ce: trusted HTTPS scope-bound runtime inspection reads the actual Starter Kingsman IdentityPlatform realm and allowlisted client metadata; verifies configured realm, exact target, request ID and bounded response. Console GET route and workspace wired; no mutation, client secret or draft-as-live status. New regression submitted; HTTP/browser and real deployment acceptance pending. |
| IDP-03-035 | P0 | 4 | Verification pending | Add Kingsman client lifecycle controls | Authorized create/update/revoke with audit | PR #100 2dc992a, c49ec03, 3d7f3fe: canonical Kingsman persistent managed public PKCE client create/update/revoke, revision CAS, exact redirect validation, transaction-bound audit/idempotency and stale code/access/refresh token rejection; separate host-bound admin credential, scoped Console API, MFA for SSO mutation and UI. Bootstrap and confidential clients remain host-managed; offline JWT-only consumers need issuer introspection or short TTL. Regression tests submitted, not executed. |
| IDP-03-036 | P0 | 4 | Verification pending | Add Kingsman redirect URI validation UI | Existing validation prevents unsafe redirects | PR #100 ab2141d, b6971ce: canonical validateRedirectUris shared by realm config and scoped Console dry-run form/route; strict array, URL, wildcard, credential, fragment, duplicate and whitespace checks. No runtime registration performed. New regression submitted; integrated browser and role/scope tests pending. |
| IDP-03-037 | P0 | 4 | Verification pending | Add Kingsman membership administration | Runtime memberships managed through canonical service | PR #100 2dc992a, c49ec03, 3d7f3fe: canonical realm organization ordinary-member add/remove with revision fencing, protected owner/privileged memberships, atomic session revocation and pending invitation cleanup, audit/retry receipt, trusted scoped admin transport and UI. Existing realm users only; organizations must be enabled. Regression tests submitted; live provider/HTTP/browser acceptance pending. |

### Batch 16

**Harbor and offboarding** — 1/15 closed; 14 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-03-038 | P0 | 4 | Verification pending | Add Harbor runtime route inventory | Authenticated route/policy state displayed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-039 | P0 | 4 | Verification pending | Add Harbor policy dry run | No live traffic mutation during preview | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-040 | P0 | 4 | Verification pending | Add Harbor policy apply approval | Exact reviewed revision before activation | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-041 | P0 | 4 | Verification pending | Add Harbor rollback action | Prior accepted revision restored with audit | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-042 | P1 | 4 | Verification pending | Add Harbor traffic diagnostics | Redacted bounded route metrics | PR #100 b6971ce: actual Starter Harbor Gateway onEvent collects bounded redacted 60-minute service/route metrics tied to loaded config digest and running instance; scoped authenticated inspection and Console display wired. Per-instance volatile metrics, not a cluster aggregator or policy activation. New regression submitted; HTTP and deployed gateway acceptance pending. |
| IDP-03-043 | P0 | 4 | Verification pending | Add tenant offboarding status workspace | Existing offboarding workflow visible | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-044 | P0 | 4 | Verification pending | Add offboarding approval controls | Independent approver and legal hold enforced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-045 | P0 | 4 | Verification pending | Test logical provisioning retry | Same request does not duplicate profile | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-046 | P0 | 4 | Verification pending | Test concurrent provision collision | Different settings conflict | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-047 | P0 | 4 | Verification pending | Test suspended-tenant access matrix | All restricted operations denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-048 | P0 | 4 | Verification pending | Test foreign runtime target and role | Scope and viewer denial | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-049 | P0 | 16 | Verification pending | Add tenant provisioning browser journey | Create draft, provision fixture, suspend/reactivate | Execute and record scoped acceptance; inspect failures before further development |
| IDP-03-050 | P0 | 4 | Verification pending | Document logical vs physical tenant lifecycle | No draft or fixture claimed live | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-014 | P0 | 4 | Verification pending | Validate OIDC discovery metadata | Trusted issuer endpoints pinned | Execute and record scoped acceptance; inspect failures before further development |

### Batch 17

**OIDC and machine identity** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-04-015 | P0 | 4 | Verification pending | Add nonce generation and persistence | Callback nonce matches initial request | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-016 | P0 | 4 | Verification pending | Add JWKS retrieval and caching | Bounded cache and key rotation | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-017 | P0 | 4 | Verification pending | Reject algorithm and key confusion | Unsupported algorithm/key rejected | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-018 | P0 | 4 | Verification pending | Bind access and ID token subject | Mismatch rejects login | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-019 | P0 | 4 | Verification pending | Implement refresh-token rotation | Reuse detection and encrypted storage | PR #100 ab2141d: canonical Kingsman already implements used-token replay family/session revocation; new issuance transaction rechecks live account/session, family revocation and expiry before persisting replacement, and disabled refresh grants reject renewal. Existing encrypted Console browser state retained. New regression submitted; integrated provider/session and external IdP replay acceptance pending. |
| IDP-04-020 | P0 | 4 | Verification pending | Add session renewal and absolute lifetime | Idle renewal cannot extend absolute limit | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-021 | P0 | 4 | Verification pending | Add provider logout integration | Local revoke and trusted end-session endpoint | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-022 | P0 | 4 | Verification pending | Add global logout for principal | All matching sessions revoked | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-023 | P0 | 4 | Verification pending | Add authentication event audit | Login failure/success and revoke sanitized | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-038 | P0 | 4 | Verification pending | Add service account creation | Machine identity separated from users | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-039 | P0 | 4 | Verification pending | Add service account scope rotation | Old key revoked and new secret one-time | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-040 | P0 | 4 | Verification pending | Add application API-key inventory | Redacted metadata and expiry | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-041 | P0 | 4 | Verification pending | Add API-key revocation | Target verifies revoked credentials | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-042 | P0 | 4 | Verification pending | Add emergency access process | Time-bound approval and audit | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-043 | P0 | 4 | Verification pending | Add MFA-required sensitive actions | Fresh verified authentication required | Execute and record scoped acceptance; inspect failures before further development |

### Batch 18

**Teams and durable persistence** — 1/15 closed; 12 verification; 2 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-04-044 | P1 | 4 | Verification pending | Add access review export | Scoped membership and grant evidence | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-045 | P0 | 4 | Verification pending | Add team admin UI | Invite, revoke, assign and transfer controls | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-047 | P0 | 4 | Verification pending | Test invitation concurrency and replay | Exactly one valid acceptance | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-048 | P0 | 4 | Verification pending | Test session refresh races | Rotated session cannot be replayed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-049 | P0 | 4 | Verification pending | Test identity provider outages | Fail closed and show recoverable error | Execute and record scoped acceptance; inspect failures before further development |
| IDP-04-050 | P0 | 16 | Verification pending | Add developer/team browser acceptance | Owner invites, member scopes and revoke tested | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-010 | P0 | 4 | Partial | Introduce storage repository interfaces | Console services depend on durable contracts | PR #100 f49943a: active Console audit middleware and audit query now use async AuditRepository; shared ingress budget is injectable, tracked request drain covers asynchronous audit outcomes; durable audit delivery uses an independent repository contract. Existing SQLite backend remains default. Team/catalog/application, infrastructure and other domain contracts plus unified runtime composition remain Partial. Latest follow-up: PR #100 bd464d1: team and catalog routes now await typed repository contracts and use tracked request work; catalog ownership audit uses the injected authoritative audit repository. PostgreSQL team/catalog implementations, application and other domain parity and unified runtime composition remain Partial. |
| IDP-05-011 | P0 | 16 | Partial | Implement PostgreSQL repository adapter | Project, tenant, grant and release transactions supported | PR #100 f49943a: additive PostgreSQL schema v8 (prior v1-v7 unchanged), transaction-ordered append-only audit repository, filtered audit reads and CAS delivery checkpoint, sink replay contract; two-pool disposable acceptance runner submitted, not executed. Historical audit migration, remaining domain parity, production driver and startup selection remain Partial. Latest follow-up: PR #100 675a42a, 418962e: reviewed offline audit snapshot import preserves contiguous historical IDs, delivery checkpoints, sequence and sink retry identity; empty-target and replay reconciliation, bounded snapshots and disposable acceptance contract submitted. No PostgreSQL execution. Other domain migration, production driver and single-source runtime selection remain Partial. |
| IDP-05-012 | P0 | 4 | Verification pending | Add DB migration version table | Applied migrations tracked atomically | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-013 | P0 | 4 | Verification pending | Add migration upgrade/downgrade tests | Existing local data preserved or documented | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-014 | P0 | 4 | Verification pending | Implement multi-writer CAS tests | No lost update under independent connections | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-015 | P0 | 4 | Verification pending | Add distributed rate-limit adapter | Shared limit across replicas | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-016 | P0 | 4 | Verification pending | Add durable session store contract test | SQLite and production adapter same semantics | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-017 | P0 | 4 | Verification pending | Add encryption key versioning | Old records readable during rotation | Execute and record scoped acceptance; inspect failures before further development |

### Batch 19

**Hosting security and sessions** — 7/15 closed; 8 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-05-020 | P0 | 4 | Verification pending | Configure secure HTTPS cookie options | Secure, HttpOnly, appropriate SameSite | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-022 | P0 | 4 | Verification pending | Add trusted proxy configuration | Forwarded headers only from configured ingress | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-023 | P0 | 4 | Verification pending | Add CSRF token issuance | Per-session unpredictable token | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-024 | P0 | 4 | Verification pending | Enforce CSRF on all cookie mutations | Missing/mismatched token rejected | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-028 | P0 | 4 | Verification pending | Add request/body/header timeouts | Slow client cannot monopolize connection | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-029 | P0 | 4 | Verification pending | Add graceful shutdown and readiness | Inflight requests drain; unhealthy replica not ready | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-030 | P0 | 4 | Verification pending | Add liveness endpoint | No sensitive data or provider secrets | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-031 | P0 | 4 | Verification pending | Add readiness dependency checks | Database and key configuration verified | Execute and record scoped acceptance; inspect failures before further development |

### Batch 20

**Shared hosting, audit and DR** — 0/15 closed; 14 verification; 1 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-05-033 | P0 | 4 | Verification pending | Add OpenTelemetry tracing | Request and provider spans with bounded attributes | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-034 | P0 | 4 | Verification pending | Add external audit sink interface | Append-only evidence sink and failure handling | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-035 | P0 | 4 | Verification pending | Implement audit sink mock | Failure, retry and duplicate event tested | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-036 | P0 | 4 | Verification pending | Add backup snapshot command | Consistent database snapshot with checksum | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-037 | P0 | 4 | Verification pending | Add restore validation command | Snapshot integrity and migration compatibility checked | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-038 | P0 | 4 | Verification pending | Add backup retention configuration | Bounded policy and encrypted destination | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-039 | P0 | 4 | Verification pending | Add disaster recovery runbook | Recovery and verification steps documented | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-040 | P0 | 4 | Verification pending | Add shared-hosting Helm values | TLS ingress, secret refs and health probes | PR #100 1f3aaee, aeca876: opt-in private single-replica HTTPS edge, ClusterIP Service, mounted TLS secret, exact origin/peer validation, probes and private Gateway API HTTPRoute/BackendTLSPolicy. Two isolated exact-source Node 22 cases passed including actual certificate-verified HTTPS to loopback HTTP; focused strict typecheck passed with HostingConfig type stub. Helm render/controller/browser acceptance pending. Verification pending for bounded private shared-hosting profile; public ingress remains hard-blocked. |
| IDP-05-041 | P0 | 4 | Verification pending | Add NetworkPolicy template | Only approved ingress and database egress | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-042 | P0 | 4 | Verification pending | Add non-root container defaults | Read-only filesystem and restricted capabilities | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-043 | P0 | 4 | Verification pending | Add resource requests/limits | CPU and memory budgets configured | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-044 | P0 | 4 | Partial | Add replica and pod-disruption settings | Explicit availability baseline | PR #100 ffab7d3: reusable PostgreSQL database-only fenced worker tick and disposable coordination contract submitted. Existing async ingress, audit drain and single-writer private profile retained. Full all-domain PostgreSQL startup/cutover, external side-effect fencing, multi-replica deployment and failover remain Partial; no HA activation or acceptance. Latest follow-up: PR #100 bd464d1: async team and catalog route work, including ownership audit, now participates in request drain. Existing single-replica guard retained. Full PostgreSQL cutover, provider fencing, HA and failover remain Partial. |
| IDP-05-045 | P0 | 4 | Verification pending | Add deployment readiness checklist | No public bind before all P0 controls pass | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-046 | P0 | 4 | Verification pending | Test two-instance session continuity | Login on one instance, access on another | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-047 | P0 | 4 | Verification pending | Test cross-instance logout | All replicas deny revoked session | Execute and record scoped acceptance; inspect failures before further development |

### Batch 21

**Hosting and template acceptance** — 3/15 closed; 12 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-05-048 | P0 | 4 | Verification pending | Test distributed rate limiting | Combined requests enforce one limit | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-049 | P0 | 4 | Verification pending | Test backup/restore end to end | Restored data and access policy verified | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-050 | P0 | 16 | Verification pending | Add shared-hosting local integration harness | Two app instances, durable DB and mocked IdP | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-051 | P0 | 4 | Verification pending | Add load and resource exhaustion tests | Bounded memory and latency reported | Execute and record scoped acceptance; inspect failures before further development |
| IDP-05-052 | P0 | 4 | Verification pending | Add threat model and abuse case review | Trust boundaries and mitigations documented | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-026 | P0 | 4 | Verification pending | Add template dependency lock verification | Frozen lockfile build in fixture | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-027 | P0 | 4 | Verification pending | Build downloaded Node template | Clean extraction and test pass | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-028 | P0 | 4 | Verification pending | Build downloaded React template | Clean extraction and production build pass | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-029 | P0 | 4 | Verification pending | Build downloaded full-stack template | API/UI and tests pass | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-030 | P0 | 4 | Verification pending | Build downloaded React Native template | Typecheck and platform smoke test | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-034 | P2 | 4 | Verification pending | Add developer guide feedback action | Scoped feedback with bounded text | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-039 | P1 | 4 | Verification pending | Add package API example validation | Example typechecks against current declarations | Execute and record scoped acceptance; inspect failures before further development |

### Batch 22

**Developer toolkit and analytics** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-06-040 | P2 | 4 | Verification pending | Expand hooks/state/data-fetching playground | Deterministic interactive sample | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-041 | P2 | 4 | Verification pending | Expand forms and validation playground | Invalid, async and nested examples | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-042 | P2 | 4 | Verification pending | Expand component state coverage | Loading, empty, error, disabled, focus states | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-043 | P2 | 4 | Verification pending | Add native component capability preview | Web/native boundaries clearly labeled | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-044 | P2 | 4 | Verification pending | Add theme typography and icon lifecycle | Versioned shared tokens and icon preview | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-045 | P2 | 4 | Verification pending | Add translation catalog import validation | Unsafe keys and invalid placeholders denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-046 | P2 | 4 | Verification pending | Add translation editor accessibility tests | Keyboard editing and error announcement | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-047 | P2 | 4 | Verification pending | Add developer toolkit mobile viewport tests | No horizontal overflow in primary flows | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-048 | P0 | 4 | Verification pending | Add template download browser test | Browser receives archive with expected digest | Execute and record scoped acceptance; inspect failures before further development |
| IDP-06-049 | P0 | 4 | Verification pending | Add template authoring SOP | Review, version, validate and publish steps | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-006 | P1 | 4 | Verification pending | Provide product KPI dashboard | Saved dashboards and broader trends missing | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-009 | P1 | 4 | Verification pending | Add product event ingestion examples | Generated application sends canonical events | PR #100 b6f0869: Starter Services adds explicit consent-gated, signed-in signup and activation examples with canonical product taxonomy, UTC timestamps and stable request IDs across retries. Browser helper exact Git blob 5c83920e274a02fb6e0cfe272a5b5c9ec2db95b9; two isolated Node 22 browser-client cases passed with fetch doubles, including 403 no retry. Actual signup and activation milestones must be hooked to the host application; full Starter HTTP/browser acceptance unexecuted. Verification pending for the examples. |
| IDP-07-015 | P1 | 4 | Verification pending | Add event stream health panel | Freshness and last accepted event shown | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-019 | P1 | 4 | Verification pending | Add time-window picker | UTC boundaries and max range enforced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-023 | P1 | 4 | Verification pending | Add retention curve widget | Cohort window and missing periods explained | Execute and record scoped acceptance; inspect failures before further development |

### Batch 23

**Analytics reports and scheduling** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-07-024 | P1 | 4 | Verification pending | Add funnel comparison chart | Conversion and drop-off from canonical report | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-025 | P1 | 4 | Verification pending | Add cohort segmentation widget | Scoped segment and bounded cardinality | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-027 | P1 | 4 | Verification pending | Add revenue metric integration | Canonical billing aggregate, no double-counting | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-028 | P2 | 4 | Verification pending | Add analytics report cache policy | Scope and window in cache key | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-029 | P1 | 4 | Verification pending | Add expensive query cancellation | Timeout and bounded execution | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-030 | P1 | 4 | Verification pending | Add report drilldown privacy policy | No unauthorized raw subject data | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-031 | P1 | 4 | Verification pending | Add dashboard export snapshot | Authorized projected values and timestamp | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-032 | P1 | 4 | Verification pending | Add report scheduling UI | Registered report types only | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-033 | P1 | 4 | Verification pending | Add scheduled report delivery fixture | Generated snapshot and delivery evidence | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-034 | P1 | 4 | Verification pending | Add scheduled report retry UI | Existing idempotency and retry policy reused | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-035 | P1 | 4 | Verification pending | Add experiment result confidence metadata | Sample size and limitations shown | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-036 | P1 | 4 | Verification pending | Add experiment exposure validation | Unknown variant and duplicate exposure denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-037 | P1 | 4 | Verification pending | Add experiment result export | Scoped, aggregate evidence | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-038 | P1 | 4 | Verification pending | Add growth campaign lifecycle | Draft, launch, pause, archive transitions | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-039 | P1 | 4 | Verification pending | Add referral policy management | Eligibility and limits via canonical growth logic | Execute and record scoped acceptance; inspect failures before further development |

### Batch 24

**Analytics privacy and configuration** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-07-040 | P1 | 4 | Verification pending | Add referral abuse safeguards | Duplicate identity and excessive redemption denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-041 | P1 | 4 | Verification pending | Add coupon performance analytics | Redemption and conversion summaries | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-042 | P2 | 4 | Verification pending | Add campaign attribution contract | Explicit source/medium and attribution window | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-043 | P2 | 4 | Verification pending | Add campaign conversion fixture | Known event sequence yields expected attribution | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-044 | P1 | 4 | Verification pending | Add analytics permissions matrix | Viewer read, operator action, foreign tenant denial | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-045 | P1 | 4 | Verification pending | Test analytics timezone and empty windows | Deterministic bucket boundaries | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-046 | P1 | 4 | Verification pending | Test large-event query limits | Bounded results and safe degradation | PR #100 b6f0869, 858c3fa: report event fallback and secondary report inputs require bounded pagination or indexed query; list-only stores fail 503 without list calls, 50,000 scanned-row cap refuses before fetching another page, invalid/repeated cursors and cancellation rejected. Six isolated exact executable reportRows checks passed with error/cancellation/storage doubles (zero list calls, 100 pages on overflow). SQLite-backed fixture regressions added, not executed; real indexed SQL query plan and HTTP/browser acceptance pending. |
| IDP-07-048 | P1 | 16 | Verification pending | Add analytics browser golden path | Seed events, save dashboard, run funnel and experiment | Execute and record scoped acceptance; inspect failures before further development |
| IDP-07-049 | P1 | 4 | Verification pending | Add analytics privacy SOP | Consent, deletion, retention and reporting caveats | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-010 | P1 | 4 | Verification pending | Add configuration schema validation workflow | Explicit per-document schema and compatibility checks | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-014 | P1 | 4 | Verification pending | Add typed config editor | Invalid field type shows precise validation error | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-016 | P1 | 4 | Verification pending | Add per-environment config comparison | Scoped diffs and no secret exposure | PR #100 9ecd9bd, 858c3fa: Console cross-runtime comparison resolves two registered environment origins, independently authenticates both application operators and checks Console project/environment scope; Ed25519 source snapshot binds actor, project, tenant, document, destination and 30-second expiry. Target returns only field names/states and revision metadata, no raw values or signed snapshot. Five isolated actual Ed25519 signature cases passed with ConfigError stub; separate-runtime HTTP and Console routing regression added, unexecuted. Verification pending for the submitted trusted-runtime protocol. |
| IDP-08-017 | P1 | 4 | Verification pending | Add environment config promotion | Separate target revision and approval | PR #100 9ecd9bd, 858c3fa: signed current-at-observation immutable source snapshot, digest and target latest/published CAS, upward-only promotion, schema/cohort checks, atomic target draft/provenance/idempotency receipt and independent target review; no automatic publication. Cross-database source-current observation is not atomic with target commit; source snapshot is intentionally pinned and short-lived. Signature tests passed, separate-runtime CAS/replay/approval integration tests submitted but not executed. Verification pending. |
| IDP-08-018 | P1 | 4 | Verification pending | Add promotion conflict handling | Stale source/target returns conflict | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-019 | P1 | 4 | Verification pending | Add scheduled publish request | UTC time and exact approved digest | Execute and record scoped acceptance; inspect failures before further development |

### Batch 25

**Configuration rollout and rollback** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-08-020 | P1 | 4 | Verification pending | Add durable scheduling job | Restart preserves pending publish | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-021 | P1 | 4 | Verification pending | Add scheduled publish cancellation | Only authorized pending request cancelled | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-022 | P1 | 4 | Verification pending | Add scheduled execution preflight | Revoked approval or drift prevents publish | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-024 | P1 | 4 | Verification pending | Add targeting rules editor | Supported operators and attributes validated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-027 | P1 | 4 | Verification pending | Add rollout cohort binding | Canonical Miner cohort reference validated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-028 | P1 | 4 | Verification pending | Add staged rollout plan | Step percentages and time windows defined | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-029 | P1 | 4 | Verification pending | Add rollout progression worker | Expected revision and lease enforced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-030 | P1 | 4 | Verification pending | Add rollout halt action | Future stages stop immediately | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-031 | P0 | 4 | Verification pending | Add emergency kill switch | Authorized urgent disable and audit | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-032 | P1 | 4 | Verification pending | Add emergency rollback workflow | Prior safe revision restored | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-033 | P1 | 4 | Verification pending | Add rollback safety preflight | Schema compatibility and current revision checked | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-034 | P1 | 4 | Verification pending | Add feature flag archive policy | Referenced flag cannot silently disappear | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-037 | P1 | 4 | Verification pending | Add config change notification | Canonical event emitted once per revision | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-039 | P1 | 4 | Verification pending | Add rollout audit timeline | Actor, scope, digest and timestamp visible | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-043 | P0 | 4 | Verification pending | Test scheduled approval revocation | No publication after revoke | Execute and record scoped acceptance; inspect failures before further development |

### Batch 26

**Infrastructure governance and release** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-08-046 | P0 | 4 | Verification pending | Test kill switch under provider failure | Safe state and explicit failure | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-047 | P1 | 16 | Verification pending | Add staged rollout browser scenario | Draft, approve, schedule, halt and restore | Execute and record scoped acceptance; inspect failures before further development |
| IDP-08-048 | P1 | 4 | Verification pending | Document configuration release SOP | Approval, rollout and emergency steps | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-007 | P1 | 4 | Verification pending | Expand AWS inventory workspace | Bounded cloud discovery and real credentials missing | PR #100 7b74045, ed36f3d: optional native AWS CLI v2 discovery with fixed read-only operations, host ambient IAM credential account verified by STS for every page, exact account/region registry, bounded output and timeouts, signed continuation and page digest fencing, redacted VPC/subnet/EC2/EKS/RDS projections. EKS projection is names only; dependency relationships not asserted. Native mode uses one ambient credential chain; other configured accounts fail closed on mismatch. CLI fixture regression added; actual AWS IAM/CLI and graph acceptance not executed. Verification pending for bounded native discovery. |
| IDP-09-008 | P1 | 4 | Verification pending | Add Infisical sync status projection | Host-bound redacted observation exists | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-009 | P1 | 4 | Verification pending | Add environment deployment binding registry | Project/environment/workload exact match | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-010 | P1 | 4 | Verification pending | Link release artifact digest to deployment proposal | Immutable source and image refs | PR #100 previously submitted recoveryArtifact, verifiedRollbackLineage and transactional withProposalLink for rollback/remediation. ed36f3d, c90eef0 revalidate exact historical recovery linkage at approval/execute, comparing parent, original source proposal/deployment, workspace and immutable artifact digest; add tampered-link regression. Integrated SQLite controller regression not executed. Verification pending for the supported governed workflow. |
| IDP-09-011 | P1 | 4 | Verification pending | Validate container image digest policy | Mutable tags rejected for production | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-012 | P1 | 4 | Verification pending | Add deployment preflight validation | Resource, config, quota and dependency checks | PR #100 ed36f3d, c90eef0, c934668: concrete opt-in Kubernetes preflight checks exact registered namespace identity, required Secret existence (name-only output), server-side workload and child Pod admission dry-runs, unchanged resource model after admission, conservative quota headroom including rollout surge and registered same-namespace deployment readiness. Existing broker checks remain mandatory for external dependencies and artifact context. Eight isolated exact-body quota assertions passed (types removed); Kubernetes runner-double suite submitted, not executed. Capacity is observational, not reserved; live provider acceptance remains pending. |
| IDP-09-013 | P1 | 4 | Verification pending | Add infrastructure change preview | OpenTofu plan summary without secrets | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-014 | P1 | 4 | Verification pending | Add plan approval record | Plan digest and independent reviewer recorded | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-015 | P1 | 4 | Verification pending | Add controlled OpenTofu execution adapter | Explicit host command allowlist and timeout | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-016 | P1 | 4 | Verification pending | Add plan expiry enforcement | Stale plan cannot execute | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-030 | P1 | 4 | Verification pending | Add Infisical reference catalog | Names and paths only, no secret values | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-031 | P1 | 4 | Verification pending | Add reference change approval | Exact reference revision and scope checked | Execute and record scoped acceptance; inspect failures before further development |

### Batch 27

**Secrets and observability operations** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-09-032 | P1 | 4 | Verification pending | Add secret rotation request contract | Host-bound provider action | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-033 | P1 | 4 | Verification pending | Add mock rotation fixture | Success, stale revision and failure outcomes | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-034 | P1 | 4 | Verification pending | Add rotation evidence view | Timestamp and version metadata, never values | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-035 | P1 | 4 | Verification pending | Add secret access policy preview | Actor and reference access evaluated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-036 | P1 | 4 | Verification pending | Add secret sync stale-state indicator | Unavailable provider not healthy | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-037 | P1 | 4 | Verification pending | Add scoped observability log query | Redacted bounded filters and pagination | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-038 | P1 | 4 | Verification pending | Add trace lookup by correlation ID | Cross-tenant trace denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-039 | P1 | 4 | Verification pending | Add metric query allowlist | Fixed metrics and bounded time windows | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-040 | P1 | 4 | Verification pending | Add service SLO configuration | Explicit threshold and measurement source | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-041 | P1 | 4 | Verification pending | Add incident timeline model | Deployments and alerts correlated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-042 | P1 | 4 | Verification pending | Add operational alert fixture | Deterministic degraded-service events | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-043 | P2 | 4 | Verification pending | Add cloud cost estimate preview | Assumptions and unknowns labeled | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-045 | P0 | 4 | Verification pending | Test secret redaction across error paths | Raw values absent from UI/logs | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-047 | P1 | 16 | Verification pending | Add deployment browser golden path | Reviewed release to mock deployment and rollback | Execute and record scoped acceptance; inspect failures before further development |
| IDP-09-048 | P1 | 4 | Verification pending | Document infrastructure and secret SOP | Provision, rotate, recover and audit steps | Execute and record scoped acceptance; inspect failures before further development |

### Batch 28

**CI/security evidence** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-10-011 | P1 | 4 | Verification pending | Display security finding remediation lifecycle | Status controls delivered; current-head evidence needed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-021 | P1 | 4 | Verification pending | Add release evidence association | Artifact, release and exact commit bound | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-022 | P1 | 4 | Verification pending | Add CI run history pagination | Bounded authenticated repository queries | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-023 | P1 | 4 | Verification pending | Add failed-job diagnosis view | Sanitized failure summary without secrets | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-024 | P1 | 4 | Verification pending | Add CI retry eligibility view | No arbitrary workflow execution | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-025 | P1 | 4 | Verification pending | Add branch-protection evidence display | Required checks and observed status | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-026 | P1 | 4 | Verification pending | Add SAST result normalization | Severity and rule mapped across supported scanners | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-027 | P1 | 4 | Verification pending | Add dependency scan inventory | Package, advisory, version and remediation | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-028 | P0 | 4 | Verification pending | Add secret scanning result projection | Never render discovered secret | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-029 | P1 | 4 | Verification pending | Add container scan inventory | Image digest and vulnerability evidence | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-030 | P1 | 4 | Verification pending | Add IaC scan result projection | Resource, rule and severity | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-031 | P1 | 4 | Verification pending | Add DAST result projection | Redacted endpoint and finding category | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-032 | P1 | 4 | Verification pending | Add vulnerability assignment | Scoped owner and due date | Execute and record scoped acceptance; inspect failures before further development |
| IDP-10-033 | P1 | 4 | Verification pending | Add remediation proof association | Finding status separate from verified fix | PR #100 implementation d250ecb and test 15b1f07; signed finding-specific remediation proof restored, binds scan digests and proof epoch, rejects pre-scan assertion and downgrade, preserves unsigned unverified evidence and independent finding status. Native attestation regression expanded but not executed; integrated acceptance pending. |
| IDP-10-034 | P1 | 4 | Verification pending | Add security exception workflow | Time-limited approval and reason | Execute and record scoped acceptance; inspect failures before further development |

### Batch 29

**Scorecards and provider configuration** — 8/15 closed; 6 verification; 1 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-10-038 | P1 | 4 | Verification pending | Add test pass-rate trend chart | Failed and skipped tests separate | PR #100 fd3e8d6: strict UTC calendar date validation shared semantically with reports; impossible dates rejected rather than normalized; final-day inclusion regression submitted, not executed in workspace. Execute focused acceptance. Latest follow-up: PR #100 25a7993; console/test/batch-29-measurements.test.mjs (3/3 passed), production helper blob 67524a5344c34823a07ec16b662936acc82e78d3, test blob 41b533239c62951d4e674973b3a946d30b8e3f67. Separate failure/skip counters, denominator and unknown zero-execution verified. Browser trend rendering and integrated data loading remain Verification pending. |
| IDP-10-044 | P1 | 4 | Verification pending | Add project-level scorecard dashboard | Filter project, release, environment and date | PR #100 fd3e8d6: release, UTC date, policy and evidence changes invalidate previous report, trend and comparison projections; browser regressions submitted, not executed. Execute focused acceptance. |
| IDP-10-048 | P1 | 8 | Verification pending | Add scorecard browser acceptance | Green, failed, missing and stale scenarios | PR #100 fd3e8d6: extended existing browser journey to assert prior trend disappears on release and date changes; Playwright/build unavailable; Verification pending. Execute focused acceptance. |
| IDP-11-001 | P1 | 4 | Needs enhancement | Display integration metadata inventory | Canonical SAAS-146 CRUD delivered; full provider setup missing | PR #100 ffab7d3, c90eef0, c934668: opt-in live scoped native adapter host for existing SQLite schema (read-only identity-fenced probe) and Resend sender-domain verification (fixed GET, no dispatch), exact host-controlled reference registry; fixture/live modes mutually exclusive. Other catalog providers and binding actual application consumers to active approved revisions remain unestablished. Native probe tests submitted, not executed. Needs enhancement. Latest follow-up: PR #100 418962e: native scoped probes extend SQLite/Resend to Auth0, Keycloak and WorkOS, validating exact HTTPS discovery, same-origin JWKS and usable RSA signing public keys. This is connectivity evidence only; token/membership, other providers and actual application consumption of active approved revisions remain unestablished. Tests submitted, not executed. Needs enhancement. Latest follow-up: PR #100 2fbbef2; console/test/batch-29-adapter-admission.test.mjs (2/2 passed), production helper blob fea8986b0fc4dd31c2047f1092edd027e5680b20, test blob 5825308a340c36eeeaaea50a3289cbfc812354b9. Exact revision/digest and cancellation checked before and after host binding resolution; real SQLite fixture state, simulated dispatch, active Console probe wired. Full adapter workflow and application consumers not exercised. Common admission fence is used by Console health probe, not actual Starter provider operation dispatch. Remaining provider setup and application consumption remain Needs enhancement. |
| IDP-11-017 | P1 | 4 | Verification pending | Add adapter deactivation workflow | New requests blocked after revoke | Execute and record scoped acceptance; inspect failures before further development Latest follow-up: PR #100 2fbbef2; console/test/batch-29-adapter-admission.test.mjs (2/2 passed), production helper blob fea8986b0fc4dd31c2047f1092edd027e5680b20, test blob 5825308a340c36eeeaaea50a3289cbfc812354b9. Exact revision/digest and cancellation checked before and after host binding resolution; real SQLite fixture state, simulated dispatch, active Console probe wired. Full adapter workflow and application consumers not exercised. Full revoke/approve and HTTP/application acceptance remain Verification pending. |
| IDP-11-018 | P1 | 4 | Verification pending | Add adapter replacement preview | Affected integrations and dependencies listed | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-019 | P1 | 4 | Verification pending | Add adapter configuration rollback | Restore prior validated revision | Execute and record scoped acceptance; inspect failures before further development |

Closed: IDP-10-050, IDP-10-052; additionally IDP-10-035, IDP-10-036, IDP-10-041, IDP-10-042, IDP-10-046, IDP-10-049 (scoped production-helper acceptance). See canonical master and SOP. No integrated or live release certification.

### Batch 30

**Adapter resilience, plugins and search** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-11-020 | P1 | 4 | Verification pending | Add provider circuit breaker integration | Fail-fast and bounded half-open probes | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-021 | P1 | 4 | Verification pending | Add retry policy editor | Safe capped retry/backoff config | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-022 | P1 | 4 | Verification pending | Add failover configuration | Explicit compatible secondary provider | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-023 | P1 | 4 | Verification pending | Add failover fixture tests | Primary outage routes only permitted actions | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-024 | P1 | 4 | Verification pending | Add integration request correlation | Sanitized request ID and outcome | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-025 | P1 | 4 | Verification pending | Add provider latency and error summaries | Bounded metric windows | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-026 | P1 | 4 | Verification pending | Add rate-limit diagnostics | Provider quota and retry-after surfaced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-029 | P1 | 4 | Verification pending | Add plugin manifest review | Trusted allowlisted plugin and version | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-030 | P1 | 4 | Verification pending | Add plugin activation/revocation UI | Canonical plugin lifecycle, no arbitrary code | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-031 | P1 | 4 | Verification pending | Add plugin compatibility and dependency checks | Unsafe version combination denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-032 | P1 | 4 | Verification pending | Add plugin activation audit history | Actor and exact version retained | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-033 | P1 | 4 | Verification pending | Add search index inventory | Scope, freshness and provider state | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-034 | P1 | 4 | Verification pending | Add search index creation/rebuild request | Authorized registered index only | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-035 | P1 | 4 | Verification pending | Add search rebuild progress | Bounded status with retry and failure | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-036 | P1 | 4 | Verification pending | Add search query playground | Tenant filter and result limit enforced | Execute and record scoped acceptance; inspect failures before further development |

### Batch 31

**AI and SaaS operational integration** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-11-037 | P1 | 4 | Verification pending | Add search diagnostics fixture | Empty, stale and provider error states | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-038 | P1 | 4 | Verification pending | Add AI model catalog filtering | Configured provider/model and availability | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-039 | P1 | 4 | Verification pending | Add AI usage and latency dashboards | Token counts and scoped cost estimates | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-040 | P1 | 4 | Verification pending | Add AI budget revision management | Existing budget policy and CAS | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-041 | P1 | 4 | Verification pending | Add AI request timeout/failure fixture | Conservative reconciliation and no false charge | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-042 | P1 | 4 | Verification pending | Add AI provider failover rules | Compatible model and approved budget | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-043 | P1 | 4 | Verification pending | Add AI guardrail configuration preview | Canonical policy and explicit review | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-044 | P1 | 4 | Verification pending | Test adapter cross-tenant config access | Foreign project/tenant denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-046 | P1 | 4 | Verification pending | Test revoked provider and plugin denial | Subsequent actions blocked | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-047 | P1 | 16 | Verification pending | Add adapter lifecycle browser acceptance | Configure mock, activate, fail, recover, revoke | Execute and record scoped acceptance; inspect failures before further development |
| IDP-11-048 | P1 | 4 | Verification pending | Document adapter onboarding SOP | Version, secret refs, diagnostics and acceptance | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-005 | P1 | 4 | Verification pending | Create billing plans via SAAS-034 | Plan creation delivered; full plan lifecycle missing | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-006 | P1 | 4 | Verification pending | Create coupons via SAAS-045 | Coupon creation delivered; lifecycle acceptance missing | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-007 | P1 | 4 | Verification pending | Add plan update/versioning policy | Existing subscriptions retain agreed plan | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-008 | P1 | 4 | Verification pending | Add plan archival preflight | Active subscriptions and mappings checked | Execute and record scoped acceptance; inspect failures before further development |

### Batch 32

**Subscriptions, invoices and refunds** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-009 | P1 | 4 | Verification pending | Add plan entitlement mapping UI | Canonical features and effective date validated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-010 | P1 | 4 | Verification pending | Add expiring entitlement override | Expiry and audit recorded | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-011 | P1 | 4 | Verification pending | Add subscription quote preview | Amount, proration and expiry shown | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-012 | P1 | 4 | Verification pending | Add subscription change approval | Quote digest and expected state verified | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-013 | P1 | 4 | Verification pending | Add subscription cancellation/reactivation | Canonical legal transitions enforced | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-014 | P1 | 4 | Verification pending | Add provider subscription reconciliation | Verified provider event drives state | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-015 | P1 | 4 | Verification pending | Add invoice detail and download | Tenant scope and redacted billing data | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-016 | P1 | 4 | Verification pending | Add invoice status reconciliation | Provider mismatch visible | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-017 | P1 | 4 | Verification pending | Add refund initiation review | Amount, payment reference and approval validated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-018 | P0 | 4 | Verification pending | Add refund idempotency test | Duplicate request cannot double refund | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-019 | P0 | 4 | Verification pending | Add verified refund webhook handling | Signed event and exact payment correlation | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-020 | P1 | 4 | Verification pending | Add metering usage trends | Window, unit and overage breakdown | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-021 | P1 | 4 | Verification pending | Add usage event deduplication test | Duplicate event counted once | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-022 | P1 | 4 | Verification pending | Add quota exhaustion simulation | Write denied or overage handled by policy | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-023 | P1 | 4 | Verification pending | Add billing mock payment failure flow | Pending/failed/recovered states distinguished | Execute and record scoped acceptance; inspect failures before further development |

### Batch 33

**Notifications and webhook integration** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-025 | P1 | 4 | Verification pending | Manage notification template metadata | SAAS-076 create/update/delete delivered | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-026 | P1 | 4 | Verification pending | Add notification template preview | Canonical rendering with fixture variables | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-027 | P1 | 4 | Verification pending | Add notification template versioning | Published revision immutable | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-028 | P1 | 4 | Verification pending | Add notification channel configuration | Host references and approved channel types | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-029 | P1 | 4 | Verification pending | Add channel activation approval | Exact revision and independent review | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-030 | P1 | 4 | Verification pending | Add recipient preferences UI | Existing preferences capability scoped | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-031 | P1 | 4 | Verification pending | Add delivery attempt details | Redacted receipt and retry status | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-032 | P1 | 4 | Verification pending | Add notification retry action | Registered handler and idempotency enforced | PR #100 7b74045, c90eef0: opt-in production Starter worker NotificationRetryDriver using fixed trusted HTTPS endpoint, transactional request-binding/receipt ledger, same idempotency key on unknown outcomes, restart-safe receipt replay and scoped receipt validation. Two isolated exact-source Node 22 tests passed using actual reopened SQLite files with minimal transaction harness and simulated idempotent provider fetch. A real endpoint must durably deduplicate the supplied key and reconcile ambiguous outcomes; no direct blind SMTP/SES resend. Verification pending for the contract-backed worker integration; real provider service implementation/acceptance required for live delivery. |
| IDP-12-033 | P1 | 4 | Verification pending | Add dead-letter queue workspace | Bounded failed delivery inventory | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-034 | P1 | 4 | Verification pending | Add notification mock delivery provider | Success, bounce and timeout scenarios | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-035 | P1 | 4 | Verification pending | Add notification retry regression | No duplicate recipient delivery | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-038 | P1 | 4 | Verification pending | Add webhook endpoint registration | HTTPS endpoint allowlist and SSRF protection | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-039 | P1 | 4 | Verification pending | Add webhook secret rotation reference | One-time secret or host reference only | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-040 | P1 | 4 | Verification pending | Add webhook event subscription editor | Registered event types validated | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-041 | P1 | 4 | Verification pending | Add webhook endpoint disable action | Future delivery blocked | Execute and record scoped acceptance; inspect failures before further development |

### Batch 34

**Webhooks and workflows** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-042 | P1 | 4 | Verification pending | Add webhook delivery attempts view | Bounded sanitized metadata | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-043 | P1 | 4 | Verification pending | Add webhook replay approval | Verified event ID and replay idempotency | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-044 | P0 | 4 | Verification pending | Add webhook signature failure fixture | Invalid signature denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-045 | P1 | 4 | Verification pending | Add webhook replay duplication test | Same event cannot repeat side effect | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-047 | P1 | 4 | Verification pending | Manage registered report scheduling | Schedule/reschedule/cancel code delivered | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-048 | P1 | 4 | Verification pending | Add workflow template registry | Approved workflow type and input schema | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-049 | P1 | 4 | Verification pending | Add workflow draft and version review | Exact definition and approval | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-050 | P1 | 4 | Verification pending | Add workflow execution request | Canonical workflow engine and scoped actor | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-051 | P1 | 4 | Verification pending | Add workflow run timeline | Steps, retry, failure and duration visible | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-052 | P1 | 4 | Verification pending | Add workflow cancellation/recovery | Safe state transitions and lease handling | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-053 | P0 | 4 | Verification pending | Add workflow retry idempotency fixture | Completed steps not reexecuted | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-054 | P1 | 4 | Verification pending | Add workflow approval inbox | Independent authorized reviewer | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-055 | P1 | 4 | Verification pending | Add report snapshot download verification | Snapshot digest and scope checked | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-056 | P1 | 4 | Verification pending | Add report delivery configuration | Approved destination references only | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-057 | P1 | 4 | Verification pending | Add report scheduling browser test | Create, reschedule, cancel and verify snapshot | Execute and record scoped acceptance; inspect failures before further development |

### Batch 35

**Storage retention and customer administration** — 0/15 closed; 15 verification; 0 development; 0 assessment; 0 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-069 | P1 | 4 | Verification pending | Add storage usage dashboard | Bounded domain aggregates and freshness | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-074 | P0 | 4 | Verification pending | Add legal hold lifecycle UI | Authorized hold/release and audit | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-075 | P1 | 4 | Verification pending | Add retention policy preview | Exact affected snapshot and scope | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-076 | P1 | 4 | Verification pending | Add retention approval acceptance | Reviewer separation and stale snapshot denial | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-077 | P1 | 4 | Verification pending | Add large-domain export manifest | Batch sequence and digest integrity | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-078 | P1 | 4 | Verification pending | Add domain export restart/recovery | Resume without skipping or leaking records | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-082 | P1 | 4 | Verification pending | Test large provider inventory traversal | More than 10,000 objects per domain | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-087 | P1 | 4 | Verification pending | Add customer team member directory | Tenant members only with scoped pagination | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-088 | P1 | 4 | Verification pending | Add customer invite and revoke controls | Canonical membership permissions | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-089 | P1 | 4 | Verification pending | Add customer subscription overview | Own plan and billing status only | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-090 | P1 | 4 | Verification pending | Add customer subscription change request | Quote and verified runtime action | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-091 | P1 | 4 | Verification pending | Add customer invoice downloads | Own tenant and authorized file only | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-092 | P1 | 4 | Verification pending | Add customer integration settings | Allowed metadata and no raw secrets | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-093 | P1 | 4 | Verification pending | Add customer audit history projection | Own actions only and redacted metadata | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-094 | P1 | 4 | Verification pending | Add support ticket assignment | Authorized assignee and revision | Execute and record scoped acceptance; inspect failures before further development |

### Batch 36

**Support, realtime and offline** — 0/15 closed; 14 verification; 0 development; 0 assessment; 1 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-095 | P1 | 4 | Verification pending | Add support ticket comments | Tenant/actor scope and bounded content | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-096 | P1 | 4 | Verification pending | Add support SLA policy and escalation | Time windows and registered escalation action | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-097 | P1 | 4 | Verification pending | Add support ticket customer-visible status | Internal notes excluded | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-098 | P1 | 4 | Verification pending | Add realtime presence aggregate dashboard | No individual private session leakage | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-099 | P1 | 4 | Verification pending | Add realtime connection diagnostics | Bounded counts and disconnect reasons | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-100 | P1 | 4 | Verification pending | Add collaboration conflict diagnostics | Scoped conflict metadata | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-101 | P1 | 4 | Verification pending | Add offline sync health workspace | Pending retries and failure counts | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-102 | P1 | 4 | Verification pending | Add offline replay diagnostics | Idempotency and ordering evidence | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-103 | P1 | 4 | Verification pending | Add offline conflict resolution preview | Explicit review, no silent overwrite | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-104 | P1 | 4 | Verification pending | Add offline failure recovery browser scenario | Deterministic replay and conflict recovery | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-105 | P0 | 4 | Verification pending | Test customer/console identity boundary | Operator and customer audiences cannot interchange | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-106 | P1 | 4 | Verification pending | Test customer billing and team isolation | Foreign tenant reads and writes denied | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-107 | P1 | 16 | Verification pending | Add customer self-service browser journey | Preferences, team, billing and support paths | Execute and record scoped acceptance; inspect failures before further development |
| IDP-12-108 | P1 | 4 | Verification pending | Add SaaS operations runbook | Billing, delivery, workflow, storage and customer recovery | Execute and record scoped acceptance; inspect failures before further development |
| IDP-01-050 | P0 | 4 | External blocked | Verify golden path on real staging target | Staging app accessible with recorded deployment evidence | Obtain actual live acceptance evidence |

### Batch 37

**External acceptance** — 0/15 closed; 0 verification; 0 development; 0 assessment; 15 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-02-049 | P0 | 4 | External blocked | Verify real repository/artifact association | Authenticated provider returns matching commit and digest | Obtain actual live acceptance evidence |
| IDP-03-051 | P0 | 8 | External blocked | Verify actual tenant provisioning on staging | Identity, gateway and database records independently confirmed | Obtain actual live acceptance evidence |
| IDP-03-052 | P0 | 4 | External blocked | Verify suspension across real services | Active tokens and provider calls denied | Obtain actual live acceptance evidence |
| IDP-04-051 | P0 | 8 | External blocked | Validate real enterprise OIDC interoperability | Live provider conformance and logout evidence | Obtain actual live acceptance evidence |
| IDP-05-053 | P0 | 8 | External blocked | Verify TLS ingress on staging | Real certificate, proxy and cookie evidence | Obtain actual live acceptance evidence |
| IDP-05-054 | P0 | 8 | External blocked | Verify production database failover | Replica recovery and integrity measured | Obtain actual live acceptance evidence |
| IDP-05-055 | P0 | 4 | External blocked | Validate actual backup destination and restore | Independent recovery evidence | Obtain actual live acceptance evidence |
| IDP-07-050 | P0 | 4 | External blocked | Verify live application event ingestion | Real app event arrives with matching scope | Obtain actual live acceptance evidence |
| IDP-08-049 | P0 | 4 | External blocked | Validate client rollout on staging | Real generated app consumes intended revision | Obtain actual live acceptance evidence |
| IDP-09-049 | P0 | 8 | External blocked | Validate AWS staging deployment | Actual cloud resources and health evidence | Obtain actual live acceptance evidence |
| IDP-09-050 | P0 | 4 | External blocked | Verify real Infisical rotation/sync | Provider version and application reconciliation | Obtain actual live acceptance evidence |
| IDP-09-051 | P0 | 4 | External blocked | Verify production observability backend | Real scoped metrics, logs and traces | Obtain actual live acceptance evidence |
| IDP-10-053 | P0 | 4 | External blocked | Verify real signed build provenance | Independent trusted attestation validated | Obtain actual live acceptance evidence |
| IDP-10-054 | P0 | 4 | External blocked | Verify staging load and security gates | Measured environment acceptance recorded | Obtain actual live acceptance evidence |
| IDP-11-049 | P0 | 8 | External blocked | Verify selected real adapters | Credentials and provider contract outcomes recorded | Obtain actual live acceptance evidence |

### Batch 38

**External and historical reference** — 10/15 closed; 0 verification; 0 development; 0 assessment; 5 external.

| Task ID | Priority | h | Current status | Engineering task | Definition of done | Next action |
|---|---|---:|---|---|---|---|
| IDP-12-024 | P0 | 4 | External blocked | Verify real payment provider reconciliation | Live signed webhook and settlement evidence | Obtain actual live acceptance evidence |
| IDP-12-036 | P0 | 4 | External blocked | Verify live notification delivery | Provider receipt and target recipient evidence | Obtain actual live acceptance evidence |
| IDP-12-046 | P0 | 4 | External blocked | Verify real webhook delivery | External receiver confirms signed delivery | Obtain actual live acceptance evidence |
| IDP-12-083 | P0 | 4 | External blocked | Verify real S3/MinIO provider pagination and deletion | Actual version, permission and quota evidence | Obtain actual live acceptance evidence |
| IDP-12-109 | P0 | 4 | External blocked | Verify live customer runtime integrations | Real membership, billing and support evidence | Obtain actual live acceptance evidence |

### Batch 39

**Release and tenant baseline** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 40

**Tenant and identity baseline** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 41

**Identity, hosting and templates baseline** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 42

**Templates, analytics and config baseline** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 43

**Config, infrastructure and quality baseline** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 44

**Quality, adapters and SaaS baseline** — 15/15 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

### Batch 45

**SaaS baseline** — 8/8 closed; 0 verification; 0 development; 0 assessment; 0 external.

No outstanding canonical tasks. Preserve historical evidence and rerun regressions if affected.

## 5. Acceptance and updates

All 668 immutable assignments and metadata reconciled; 307 reconciliation status transitions recorded (267 Open to Verification pending, 26 Open to Partial, 14 Partial to Verification pending). 232 historical closures and 21 external blockers retained. The HTML is generated from the same canonical source. The prior backlog is linked at its immutable main commit. Three isolated wizard-binding tests passed; no fresh integrated runtime or live acceptance claimed. Update the master first, regenerate HTML and refresh this projection after each accepted change.

## 6. PR #100 development follow-up

- IDP-06-020: PR #100 implementation 6878044, 895829f, 7c2275b; scoped approved release-matching candidates, immutable template/review hash on save and current eligibility checks before start/advance. Existing unpinned application lifecycle retained; previously saved legacy pins must be reviewed and saved in draft. Three isolated Node 22.16.0 cases passed using exact wizard-binding and review-evidence blobs 84a07c191e553361abffca06a271fb39edc57a54 and d88604be86604382c5ba5fd768439fba4e8bc906 with exact untrustedPreview function copied into a minimal module. Integrated SQLite/HTTP/browser and migration acceptance pending.
- IDP-10-033: PR #100 implementation d250ecb and test 15b1f07; signed finding-specific remediation proof restored, binds scan digests and proof epoch, rejects pre-scan assertion and downgrade, preserves unsigned unverified evidence and independent finding status. Native attestation regression expanded but not executed; integrated acceptance pending.

Prior implementation-pass checkpoint: 31 development tasks (12 P0, 19 P1). The current native-broker pass updates the queue below. No task moved to Closed. Provider-backed implementation and all other remaining development are not claimed complete. Full checkout remains unavailable (GitHub DNS resolution failure, pnpm not installed). The 3 isolated checks use a minimal local module for the canonical preview function, not the full workspace.

### Batches 09–10 implementation pass

- IDP-06-022: PR #100 d16fa93: stable Node/pnpm and catalog package range checks in active template workspace; undeclared and unsupported syntax reported explicitly. 15 isolated logic assertions across compatibility and capability cases passed using the serialized function definitions. Full workspace/browser, generated profile build and general semver acceptance pending.
- IDP-06-023: PR #100 d16fa93: active template workspace projects required, optional and development packages from exact generated manifests for selected profile/foundation/references; existing selectors preserved. Isolated manifest classification assertion passed; browser and generated category acceptance pending.
- IDP-06-036: PR #100 a79c190: opt-in trusted host child-process runner wired to scan, quality and plugin tools; cancellation/deadline kills child and retains concurrency until close. Four exact-source isolated Node 22.16.0 tests passed after transpilation. Real MCP transport cancellation, per-request/session budget semantics and remote/descendant side-effect fencing remain.
- IDP-12-067: PR #100 13bb284, c02c8f9, 46ae2cb: host-only quota migration for existing digest-bound ledgers; persisted independent review, ledger and pending-work checks, CAS and audit. Composition tests committed, not executed. Historical backfill, maintenance-host wiring, all-writer/native enforcement and persistent-store acceptance remain.
- IDP-12-068: PR #100 7350811: transactional pending upload/delete projections, bounded prioritized recovery with deduplication and legacy revisit/backfill lanes. Composition regression committed, not executed. Native terminal evidence, persistent-store concurrency/restart and scale acceptance remain.

### Native broker and MCP transport follow-up (current)

- IDP-06-036: PR #100 707a66c: corrected MCP SDK v2 context.mcpReq.signal propagation; per-call dispatch/deadline and server-instance operation/concurrency budget; POSIX process-group cancellation plus invocation ID/deadline for trusted isolated host adapters. In-memory transport and actual stdio regressions committed, not run. Local cancellation code submitted; remote provider side-effect idempotency/fencing and actual SDK transport acceptance remain provider/integration gates.
- IDP-12-063: PR #100 cc274fa, 0df26cb: real SQLite native broker with authenticated scoped control, signed expiring create-only PUT, exact byte and declared MIME checks, native actor/domain ACL, replay protection and durable grants; exact-source native tests 7/7 passed including real loopback HTTP. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-064: PR #100 cc274fa, 0df26cb: native version-specific short-lived GET capability, scoped actor/domain ACL, immutable version and content hash check, no application credentials on transfer. Exact-source native tests 7/7 passed. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-066: PR #100 9716c98, 0df26cb: native tenant/domain accounting, frozen actual-byte verified inventory, bounded historical import and independently reviewed transactional SDK ledger adoption preserving metadata/history. Native suite 7/7 and adapted isolated migration suite 2/2 passed. Remaining development: actual legacy S3 inventory extraction and complete writer cutover/parity outside the dedicated broker namespace; production durable ledger and integration acceptance pending.
- IDP-12-067: PR #100 cc274fa, 9716c98, 0df26cb: native quota checks serialize reservations and actual writes, frozen native quota migration and existing independent SDK quota approval share digest; native tests 7/7 and adapted isolated migration tests 2/2 passed. Remaining development: enforce all legacy writer paths/cutover outside the exclusive broker namespace and production provider-specific policy migration wiring; durable app-store multi-replica acceptance pending.
- IDP-12-068: PR #100 cc274fa, 0df26cb: native durable upload completion and expiry tombstones fence late grants, terminal evidence supports existing transactional pending-work recovery. Native tests 7/7 passed including reopen, expiry and independent DB handles. Starter recovery integration, DB scale and separate AWS provider acceptance pending.
- IDP-12-072: PR #100 cc274fa, 0df26cb: native conditional delete executes exact current version, native hold and retention checks atomically with durable operation receipt; pre-dispatch receipt fence denies later execution. Native tests 7/7 passed including holds, drift and replay. Full SDK durable DB/HTTP, cloud-native hold and provider acceptance pending.
- IDP-12-073: PR #100 cc274fa, 0df26cb: exact operation/key/version terminal deletion receipts persist across restart and commit atomically with deletion; unknown absence stays pending, recovery can fence an unissued operation. Native tests 7/7 passed. Full SDK recovery/fault acceptance and separate AWS S3 provider receipts pending.

Prior native-broker checkpoint: 25 development tasks (11 P0, 14 P1). Batch 09: 15 verification, 0 development. Batch 10: 13 verification, 2 development. Superseded by the legacy-cutover pass below. No new Closed claims; no AWS deployment or full monorepo test claims.

### Legacy S3 extraction and one-way writer cutover (current)

- IDP-12-066: PR #100 50a6115, 7a5a5a3, 4480c93, 446cedc: bounded tenant-scoped legacy S3 extraction uses current inventory, expected bucket owner, ETag/version checks, actual byte hashes, legal hold/retention, stable native version aliases and preserved actor ownership. Independently approved persisted manifest staging is wired to frozen native import; prior reviewed SDK ledger adoption remains mandatory. Source extraction/import and native owner regression tests submitted, not executed. Live IAM freeze, source-specific compatibility, archive retention, persistent-store parity and integrated acceptance remain.
- IDP-12-067: PR #100 80ddf0f, 50a6115: mutually exclusive legacy S3/governed startup settings, durable one-way binding, transaction-fenced legacy CRUD and guarded signing, disabled direct SDK fallback. Existing reviewed native/SDK quota migration and native reservation enforcement retained. Four isolated Node v22.16.0 tests passed against exact storage-cutover.ts blob 7624be8e4649b19750da981adbf73df82f5ea9d3 using a serial transaction fixture. Workspace composition tests submitted, not run; old binaries, external IAM writers and grants must be revoked at cutover. Multi-replica database, real AWS and production acceptance pending.

Prior checkpoint: 23 development tasks (10 P0, 13 P1). Batch 09 and Batch 10: each 15 verification, 0 development, 0 Closed. Implementation queue exhausted for the bounded reference scope, not deployment readiness. No new Closed claims. No production AWS migration, full workspace or integrated browser/transport result.

### Batches 15–20 follow-up (current)

- IDP-03-034: PR #100 b6971ce: trusted HTTPS scope-bound runtime inspection reads the actual Starter Kingsman IdentityPlatform realm and allowlisted client metadata; verifies configured realm, exact target, request ID and bounded response. Console GET route and workspace wired; no mutation, client secret or draft-as-live status. New regression submitted; HTTP/browser and real deployment acceptance pending.
- IDP-03-036: PR #100 ab2141d, b6971ce: canonical validateRedirectUris shared by realm config and scoped Console dry-run form/route; strict array, URL, wildcard, credential, fragment, duplicate and whitespace checks. No runtime registration performed. New regression submitted; integrated browser and role/scope tests pending.
- IDP-03-042: PR #100 b6971ce: actual Starter Harbor Gateway onEvent collects bounded redacted 60-minute service/route metrics tied to loaded config digest and running instance; scoped authenticated inspection and Console display wired. Per-instance volatile metrics, not a cluster aggregator or policy activation. New regression submitted; HTTP and deployed gateway acceptance pending.
- IDP-04-019: PR #100 ab2141d: canonical Kingsman already implements used-token replay family/session revocation; new issuance transaction rechecks live account/session, family revocation and expiry before persisting replacement, and disabled refresh grants reject renewal. Existing encrypted Console browser state retained. New regression submitted; integrated provider/session and external IdP replay acceptance pending.
- IDP-05-010: PR #100 1515799: typed async PlatformRepository boundary and PostgreSQL implementation for platform read/save/review/promotion submitted. Active Console routes remain on synchronous SQLite ConsoleStore; full repository contract adoption and single-source runtime cutover remain development.
- IDP-05-011: PR #100 1515799: added PostgreSQL platform draft CAS, independent review, cross-environment promotion lineage and tenant-row locking, with disposable two-pool contract runner. Not selected in active runtime. Remaining domain migration, runtime driver, transactional grant/release/other service parity and production validation remain.
- IDP-05-044: PR #100 1515799: private chart enforces single-replica minAvailable=1 and at least 60 seconds termination grace for existing 45-second shutdown deadline. Multi-replica durable runtime and failover acceptance still blocked; no public ingress or HA claim.

Prior checkpoint: 19 development tasks (7 P0, 12 P1). Within Batches 15–20: 9 historical Closed, 75 Verification pending, 6 development (035, 037, 05-010, 05-011, 05-040, 05-044). No new Closed claims. No full workspace, live PostgreSQL, Helm, browser or provider acceptance executed. Public ingress and multi-replica startup remain deliberately blocked.

### Batch 15 and Batch 18 follow-up (current)

- IDP-03-035: PR #100 2dc992a, c49ec03, 3d7f3fe: canonical Kingsman persistent managed public PKCE client create/update/revoke, revision CAS, exact redirect validation, transaction-bound audit/idempotency and stale code/access/refresh token rejection; separate host-bound admin credential, scoped Console API, MFA for SSO mutation and UI. Bootstrap and confidential clients remain host-managed; offline JWT-only consumers need issuer introspection or short TTL. Regression tests submitted, not executed.
- IDP-03-037: PR #100 2dc992a, c49ec03, 3d7f3fe: canonical realm organization ordinary-member add/remove with revision fencing, protected owner/privileged memberships, atomic session revocation and pending invitation cleanup, audit/retry receipt, trusted scoped admin transport and UI. Existing realm users only; organizations must be enabled. Regression tests submitted; live provider/HTTP/browser acceptance pending.
- IDP-05-010: PR #100 fbb8d8b, 3d7f3fe: active project, tenant, setup and platform API routes now depend on backend-neutral DraftRepository with SQLite adapter and matching PostgreSQL implementation; tracked async request drain. Remaining domains (grant/emergency authorization, release/catalog, audit, infrastructure and other services) still use SQLite. Full shared runtime contract adoption remains Partial.
- IDP-05-011: PR #100 fbb8d8b, 5969978, 3d7f3fe: PostgreSQL draft CRUD/setup CAS/approval/promotion repository; schema v4 preserves prior migration SQL, reviewed offline grant/emergency/release/source/event migration with exact history reconciliation and config-digest binding. Legacy emergency grants fail closed in generic PG lookup. Two-pool and migration contract runners added, not executed. Actual PostgreSQL driver selection, emergency/release safety parity, remaining domain migration and single-source runtime cutover remain Partial.

Current development: 17 tasks (5 P0, 12 P1). Batch 15: 15 Verification pending, 0 development; Batch 18: 1 historical Closed, 12 Verification pending, 2 Partial. No new formally Closed tasks. Full workspace, PostgreSQL, HTTP/browser and provider acceptance not executed. Public ingress and multi-replica startup remain blocked.


### Batches 18, 20 and 29 — current follow-up

- IDP-05-010: PR #100 bd464d1: team and catalog routes now await typed repository contracts and use tracked request work; catalog ownership audit uses the injected authoritative audit repository. PostgreSQL team/catalog implementations, application and other domain parity and unified runtime composition remain Partial.
- IDP-05-011: PR #100 675a42a, 418962e: reviewed offline audit snapshot import preserves contiguous historical IDs, delivery checkpoints, sequence and sink retry identity; empty-target and replay reconciliation, bounded snapshots and disposable acceptance contract submitted. No PostgreSQL execution. Other domain migration, production driver and single-source runtime selection remain Partial.
- IDP-05-044: PR #100 bd464d1: async team and catalog route work, including ownership audit, now participates in request drain. Existing single-replica guard retained. Full PostgreSQL cutover, provider fencing, HA and failover remain Partial.
- IDP-11-001: PR #100 418962e: native scoped probes extend SQLite/Resend to Auth0, Keycloak and WorkOS, validating exact HTTPS discovery, same-origin JWKS and usable RSA signing public keys. This is connectivity evidence only; token/membership, other providers and actual application consumption of active approved revisions remain unestablished. Tests submitted, not executed. Needs enhancement.

No status transition: 4 development tasks remain (3 P0, 1 P1). No CI changes, live acceptance or formal closures.


### Batch 29 verification follow-up

- IDP-10-050: PR #100 exact-head review 85cb2f0: Node v22.16.0, node --test console/test/batch-29-artifact-recovery.test.mjs, 5/5 passed, 0 failures/skips. Source blob 6738d9b83dc1c2dccc0ebf8b101d06fb06cba3b6; test blob 8d80b967daf4e51a6d1597a62c238dd0e92202b7. Actual temporary files and simulated artifact service exercised transient retry, ambiguous receipt, inventory outage, missing and complete evidence, preserving original gate exit. Closed for host-invoked recovery utility contract only; live Actions artifact service not executed.
- IDP-10-052: PR #100 85cb2f0/fd3e8d6: documentation acceptance by direct review of docs/CONSOLE_BATCH_29_EVIDENCE_SOP.md against scorecards.ts, routes/scorecards.ts, release-quality.ts and recovery utility. SOP covers exact project/environment/commit, independent policy review, signed evidence, freshness/revocation/expiry, unknown/outage, historical date filters, current-head release identity and independent certification, and gate-preserving recovery. Closed for documentation deliverable; runtime/browser/live acceptance remains separate.
- IDP-10-038: PR #100 fd3e8d6: strict UTC calendar date validation shared semantically with reports; impossible dates rejected rather than normalized; final-day inclusion regression submitted, not executed in workspace.
- IDP-10-044: PR #100 fd3e8d6: release, UTC date, policy and evidence changes invalidate previous report, trend and comparison projections; browser regressions submitted, not executed.
- IDP-10-048: PR #100 fd3e8d6: extended existing browser journey to assert prior trend disappears on release and date changes; Playwright/build unavailable; Verification pending.

Current: 234 Closed, 398 Verification pending, 4 development, 11 assessment, 21 external. Full checkout DNS failure; pnpm unavailable. No CI changes or live provider calls.


### Batch 29 second verification follow-up

- IDP-10-035: PR #100 4b520eb; console/test/batch-29-assessment.test.mjs (4/4 passed), production helper blob 4e50d470719d92ea0a80f74e76f2ae36d4fe5798, test blob ebc6b497e89806c33d9256935b9c99c57ef31e32. Exact expiry boundary fails policy even for otherwise passing or missing evidence; unexpired exception never certifies failure. Node 22.16.0 exact-blob isolated production-helper test; full signed-ingestion/HTTP/browser workspace acceptance not executed.
- IDP-10-036: PR #100 4b520eb; console/test/batch-29-assessment.test.mjs (4/4 passed), production helper blob 4e50d470719d92ea0a80f74e76f2ae36d4fe5798, test blob ebc6b497e89806c33d9256935b9c99c57ef31e32. Evidence ID/digest and control status preserved; missing evidence has null identifiers and cannot certify coverage. Node 22.16.0 exact-blob isolated production-helper test; full signed-ingestion/HTTP/browser workspace acceptance not executed.
- IDP-10-038: PR #100 25a7993; console/test/batch-29-measurements.test.mjs (3/3 passed), production helper blob 67524a5344c34823a07ec16b662936acc82e78d3, test blob 41b533239c62951d4e674973b3a946d30b8e3f67. Separate failure/skip counters, denominator and unknown zero-execution verified. Browser trend rendering and integrated data loading remain Verification pending.
- IDP-10-041: PR #100 25a7993; console/test/batch-29-measurements.test.mjs (3/3 passed), production helper blob 67524a5344c34823a07ec16b662936acc82e78d3, test blob 41b533239c62951d4e674973b3a946d30b8e3f67. Automated and manual results independently assessed; valid manual evidence digest required, zero checks and missing review stay unknown. Node 22.16.0 exact-blob isolated production-helper test; full signed-ingestion/HTTP/browser workspace acceptance not executed. No actual manual audit certified.
- IDP-10-042: PR #100 25a7993; console/test/batch-29-measurements.test.mjs (3/3 passed), production helper blob 67524a5344c34823a07ec16b662936acc82e78d3, test blob 41b533239c62951d4e674973b3a946d30b8e3f67. Known/unknown versions and inventory details verified, unknown or empty inventory never passes, duplicate/invalid names rejected. Node 22.16.0 exact-blob isolated production-helper test; full signed-ingestion/HTTP/browser workspace acceptance not executed. No live dependency scanner certification.
- IDP-10-046: PR #100 4b520eb; console/test/batch-29-assessment.test.mjs (4/4 passed), production helper blob 4e50d470719d92ea0a80f74e76f2ae36d4fe5798, test blob ebc6b497e89806c33d9256935b9c99c57ef31e32. Simulated newer outage or contradictory equal-timestamp signed-statement projections cannot expose older passing evidence; unknown regardless of ordering. Node 22.16.0 exact-blob isolated production-helper test; full signed-ingestion/HTTP/browser workspace acceptance not executed. Signed SQLite ingestion regression submitted but not executed; no live scanner outage test.
- IDP-10-049: PR #100 aca4fc2; console/test/batch-29-release-checklist.test.mjs (2/2 passed), production helper blob 36f174cc6e3ae6557ce50b0ee99cf88f5f4f9739, test blob 996c036fa46fbd57d842e20e8ecac363e9ec09fd, canonical registry blob 69b2035362928a5f7e84b497ca366b6d2f3142c8. All 45 canonical gates listed; exact release/commit/revision/digest/repository/ref, trust, expiry and outage fences checked; failure dominates conflicting source results. Node 22.16.0 exact-blob isolated production-helper test; full signed-ingestion/HTTP/browser workspace acceptance not executed. Reported evidence is not independent certification.
- IDP-11-001: PR #100 2fbbef2; console/test/batch-29-adapter-admission.test.mjs (2/2 passed), production helper blob fea8986b0fc4dd31c2047f1092edd027e5680b20, test blob 5825308a340c36eeeaaea50a3289cbfc812354b9. Exact revision/digest and cancellation checked before and after host binding resolution; real SQLite fixture state, simulated dispatch, active Console probe wired. Full adapter workflow and application consumers not exercised. Common admission fence is used by Console health probe, not actual Starter provider operation dispatch. Remaining provider setup and application consumption remain Needs enhancement.
- IDP-11-017: PR #100 2fbbef2; console/test/batch-29-adapter-admission.test.mjs (2/2 passed), production helper blob fea8986b0fc4dd31c2047f1092edd027e5680b20, test blob 5825308a340c36eeeaaea50a3289cbfc812354b9. Exact revision/digest and cancellation checked before and after host binding resolution; real SQLite fixture state, simulated dispatch, active Console probe wired. Full adapter workflow and application consumers not exercised. Full revoke/approve and HTTP/application acceptance remain Verification pending.

Current: 240 Closed, 392 Verification pending, 4 development, 11 assessment, 21 external. Batch 29: 8 Closed, 6 Verification pending, 1 Needs enhancement. 11/11 isolated exact-blob Node 22.16.0 tests passed (4 assessment, 3 measurements, 2 admission, 2 release checklist); four production helper modules passed strict TypeScript typecheck. Existing service and probe call sites reviewed and wired. GitHub checkout DNS and direct network access unavailable, pnpm unavailable; full workspace typecheck, signed SQLite scorecard ingestion, HTTP, browser and live provider acceptance not executed. No CI workflow changes or production deployment.
