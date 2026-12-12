# Closure iteration

## Implemented increments

- PostgreSQL migration 11 and repository for the runtime operation journal; async repository contract shared by HTTP routes and workers, shared admission policy. Active Podium runtime remains SQLite; full cutover requires all repositories, migration and coordinated qualification.
- GitHub App static source integration restricts read token to configured repository ID; validates pinned commit and blob integrity, dedicated public directory. Signed raw push ingestion creates approval proposals with stable body digest idempotency. No automatic approval, public webhook or default build worker. Vite/Astro builds remain pending.
- Round-robin scheduler for explicit configured scope/domain bindings. Unknown writes are not retried. Trusted reconciliation path requires independent authorization and provider observation; stale revisions are rejected in both databases.
- Opt-in CloudNativePG create driver uses existing Kubernetes runner. Host supplies namespace UID, identity, authorization and durable dispatch guard. Server dry-run and create-only behavior; read-only observation checks operator readiness. No native client connectivity, credentials, backup or recovery verification.
- Combined local qualification suite plus manual CI selection `podium_delivery`. Automatic CI triggers remain paused. No dependency was added.

## Remaining work, not closed

| Workstream | Remaining |
| --- | --- |
| 1–3 | Repository-wide path/workspace audit, legacy Flow/Altair authentication, complete coordinated PostgreSQL host integration and parity verification |
| 4–5 | Public webhook, runner host wiring, isolated framework compilation, S3 production qualification, CloudFront/Route53/ACM, verified promotion and rollback |
| 6–7 | ECS/EKS live qualification, container builds and registry/signing, native runner/store execution and OTA |
| 8–10 | Real operator bindings, networking/TLS/native connectivity, MongoDB/Valkey/Kafka, backup/restore/PITR/rotation/delete, scheduled worker host, notification delivery and cost metering |
| 11–12 | Full UX/browser regression, telemetry exporters/alerts, notification and MCP/CLI, actual security, SBOM, capacity and release qualification |

Do not interpret provider contracts as live integrations. The static output directory must be reviewed for accidental publication of private data. The configured GitHub App key and Kubernetes identity stay host-side. No deployment or qualification was executed in this development environment.

## Verification entry points

Manual Actions CI → Run workflow → branch `feat/podium-flow-altair-batches-1-2` → select `podium_delivery`. It runs the build, delivery regression and both disposable PostgreSQL contracts. No auto-trigger restored. CloudNativePG completion now requires host-supplied native connectivity verification in addition to operator readiness. Git tree inspection confirms the legacy directories are absent, but content reference audit and full workspace build are still unverified.

## Pending-task closure increment

- Shared infra renderer supports exact requested EKS CPU and memory (canonical Kubernetes quantities); live scaling and provider qualification remain pending.
- Website release timeline: SQLite triggers and PostgreSQL migration 12, bounded scoped read API and UI. No fabricated historical data or raw build stdout.
- Website integrity probe checks every stored file against the manifest; public DNS, CDN and TLS health are not checked.
- Browser API projections remove configuration values, secret references and storage prefixes. Workspace changes reset scoped child state.
- Website active-request quotas and static secret admission guard in both persistence implementations.

Added regression code and expanded PostgreSQL contract tests. No full build/tests run in connector environment. Development closure is recorded only for resource sizing and release history; public deployment health remains partial.

## Full-workstream closure iteration

Implemented independent worker/origin entry points, signed raw webhook listener, revisioned static origin release selection/rollback, offline rootless framework build executor, scoped client, provider router and CNPG resize adapter. Reused the SDK storage contract, existing S3 adapter, Kubernetes runner and durable repositories. See [host runbook](FLOW-ALTAIR-HOST-RUNBOOK.md).

Current tracker: 53 implemented, 80 partial, 47 planned of 180. Four tasks moved to implemented (independent workers, signed webhook ingestion, immutable origin promotion and atomic origin rollback); two planned tasks initiated (SDK client and dependency installation). Development closure for the origin does not imply CloudFront deployment or atomic switching across a browser's multiple asset requests. Full build/test and external provider qualification have not run. No claim of complete engineering closure.

## Planned-backlog implementation checkpoint (70% target)

AWS website provider native commands, PostgreSQL readiness/native replication probe, tracked-reference audit, production dependency SBOM generator, preview lifecycle persistence and scoped origin/API/UI are committed. The preview state migration is version 13. Three development items close (PostgreSQL readiness, preview origin and deterministic preview hostname binding); eleven planned items move to partial. Full build and live tests remain outstanding. Two exact-blob isolated audit/SBOM tests passed; see roadmap for evidence. Current tracker: 56 implemented / 89 partial / 35 planned (180 total). The 70% target is not reached: 70 additional implemented items required. Actual gaps include complete AWS orchestration, mobile/OTA, database lifecycle, notifications, dependency and identity consolidation, and test/security qualification.

## Batches 1–5 focused iteration

- Explicit framework-specific public configuration reaches the Vite/Astro runner; private credentials denied.
- Signed merged PR retirement checks the bound repository/installation/base branch and fences outstanding jobs across both stores. Unmerged closes are ignored because they can reopen; automatic reopen and garbage collection remain incomplete.
- SQLite/PostgreSQL build-stage logs, migration 14, scoped UI, lease and replay guards. Raw compiler streams still missing.
- Website routes accept either repository and await asynchronous domain mutations; full Podium PostgreSQL cutover remains incomplete.
- GitHub framework checkout verifies exact commit, blobs and bounded paths, composes with existing offline runner and preserves bound framework in signed push requests. Dotfile metadata is omitted; unsupported files fail closed. Real Podman/cache and GitHub qualification still pending.

Focused tracker: 40 implemented / 27 partial / 8 planned out of 75. Overall 58 implemented / 88 partial / 34 planned out of 180. No changes to task statuses outside Batches 1–5. Full workspace checkout blocked by DNS; no new regression or provider execution claim.

## Batches 1–5: foundation and AWS workflow checkpoint

- Canonical delivery contracts and transport client now live in `@saplings/types/delivery` and `@saplings/sdk/delivery`; integrated Podium views consume the shared client. Historical standalone SDK/API/dashboard parity remains open.
- Transactional delivery outbox, migration 15, fenced acknowledgements, retry/dead-letter logic and explicit worker relay. Historical events are not backfilled; notification consumers remain a separate concern.
- Legacy Flow/Altair API entry points are local development/test fixtures only. Integrated authorization rejects machine/emergency access and evaluates the requested environment. Full browser/OIDC regression remains unexecuted.
- Scoped HTTPS health probe validates public IPv4 DNS, TLS hostname, manifest bytes and unchanged release selection. AWS domain workflow uses prebound resources, ACM DNS validation, ETag-fenced CloudFront configuration, Route 53 alias, and observed invalidation. Migration 16 journals uncertain dispatches without automatic replay. Initial infrastructure creation and full live TLS qualification remain open.
- Eight development items closed: PFA-02-12, PFA-02-13, PFA-03-06, PFA-03-09, PFA-04-13, PFA-05-05, PFA-05-06, PFA-05-12. The AWS entries cover the explicitly configured dedicated IPv4 profile, not arbitrary infrastructure provisioning.

Focused tracker: 48 implemented / 20 partial / 7 planned out of 75 (64%; 27 open). Overall: 66 implemented / 81 partial / 33 planned out of 180 (36.7%). Batches 6–12 unchanged.

Verification: six isolated regressions passed against exact Git-blob-matched source copies (outbox lease/retry/dead-letter logic, SDK client paths, legacy gate, AWS journal and stub-provider workflow). They do not verify the entire workspace, integration triggers, PostgreSQL migration execution or live providers. Two-pool AWS journal contract added, not executed. Repository checkout failed GitHub DNS resolution; full build and manual CI qualification remain pending. No live cloud mutation was performed.

## Current focused checkpoint — mock-provider increment

Batches 1–5 began this increment with 48 implemented / 20 partial / 7 planned (27 open). Current tracker: 54 implemented / 14 partial / 7 planned of 75 (72.0%; 21 open). Overall: 72 implemented / 75 partial / 33 planned of 180. Target was to close 20 of the 27, leaving 7; the target has not been met. Batches 6–12 task statuses are unchanged in this increment.

Development closure: PFA-03-05 canonical lifecycle reference constraints (PostgreSQL migration 17, SQLite guards); PFA-03-13 scoped artifact storage ports; PFA-03-14 scoped secret reference port and GitHub signing; PFA-04-01 bound GitHub source identity; PFA-04-07 bounded offline npm dependencies; PFA-04-10 native S3 storage path using existing adapter, opt-in worker and read-only origin examples. PFA-05-02 reversible close/reopen lifecycle and migration 18 progressed but artifact reclamation remains partial.

Mock evidence: four isolated Node tests passed against exact Git-blob-matched copies of the committed artifact-storage, build-archive, website-plan, input and secret-bindings modules. These exercise artifact scope and metadata, offline lock integrity, real USTAR archive/checksum/link rejection, and secret authorization/redaction/zeroing. TypeScript transpilation of these copies succeeded; this is not a whole-workspace typecheck. Added full mock release lifecycle through real webhook/repository/worker/origin and a direct real S3 adapter test with in-memory AWS transport; these repository tests are not yet executed. Added mock Podman command tests and lifecycle DB regression code; full suite unexecuted.

Live qualification blockers: GitHub DNS resolution prevents repository checkout; pnpm, Podman and PostgreSQL are unavailable locally; live GitHub App, AWS S3/ACM/Route53/CloudFront and real runner credentials/resources are not supplied. No cloud writes or external deployment performed. Mocks are explicitly test-only and never report production resources as ready. Private static website secret injection remains a planned requirement needing scope correction; public artifacts must not receive credentials. Legacy package/dependency/API/dashboard parity, PostgreSQL host cutover, browser/OIDC regression and initial AWS infrastructure still require real development/verification, not placeholder mocks.


## Batches 6–12 development increment — OTA artifact staging

PFA-07-09, PFA-07-10 and PFA-07-11 advance from Planned to Partial: scoped Expo v1 manifest generation, SHA-256 base64url asset hashes, bounded immutable attempt storage with read-back, RSA PKCS#1 v1.5 SHA-256 signing via the existing mobile-signing secret binding, and independent trusted public-key verification. The host must supply the isolated export receipt, exact current durable fence and authorization, trusted asset origin and certificate/key binding. This is a staging primitive, not a live OTA driver, selection/rollback journal, public HTTP origin, Expo device qualification or release activation. The existing native driver continues to deny OTA; no automatic trigger, live resources or legacy auth are changed. Three regression tests added to the combined qualification suite; full workspace execution remains pending. Reference: https://docs.expo.dev/technical-specs/expo-updates-1/.

Development counts: Batches 6–12 remain 18 implemented / 64 partial / 23 planned (87 open). Batch 7: 2 implemented / 10 partial / 3 planned. Overall: 72 implemented / 78 partial / 30 planned (180 total; 40% development coverage). No task is marked Implemented solely for an unintegrated staging primitive.


### Runtime worker fencing and verification checkpoint

PFA-10-04/05 progressed: worker now serializes lease renewal, explicitly renews before provider dispatch and observation, rechecks authorization and lease before success, and makes exactly one settlement attempt even when the storage response is ambiguous. Exceptions and cancellation remain unknown rather than automatically redispatched. Cooperative abort still cannot terminate an arbitrary non-cooperative host driver, and provider-specific timeout/retry contracts remain incomplete; both tasks stay Partial. Three worker safety regression cases added to the combined qualification script; not yet run in the full workspace.

OTA isolated verification: all three Node regression tests passed using exact Git-blob-matched copies of the new OTA source (a73730e5b9633804e471289381e7f4093353edb1), test (a03b0d65218e32b90a89c32e9e28f74ae34ed049) and existing scope-binding module (8fbec5b46985823e6bde2a4ed972af8233b0a139), transpiled with TypeScript 5.8.3. Unused website-plan functions were fail-closed stubs in the isolated harness. Tests used in-memory storage and ephemeral RSA keys; not a full typecheck, Expo device test, real storage or complete runtime qualification. GitHub DNS resolution still prevents a full local checkout. Batches 1–5 unchanged; 87 open across batches 6–12, 18 implemented / 64 partial / 23 planned.


### Explicit OTA runtime-driver integration

PFA-07-11 moves to Implemented for development: actual scoped signing and asset hashing now run inside an opt-in mobile:ota RuntimeDriver, with independent approval, fence/authorization rechecks and independently observed signed-record verification (including a fresh driver instance). The driver composes existing staging and secret/storage ports; trusted host export, durable manifest selection and public HTTP delivery must still be supplied and qualified. PFA-07-09 and PFA-07-10 stay Partial; PFA-07-12 stays Planned. No default OTA host binding or live deployment enabled. Two additional mock host regression cases are added to the combined qualification script; full workspace and external device execution not claimed.

Reconciled development totals: Batch 7: 3 implemented / 9 partial / 3 planned; Batches 6–12: 19 implemented / 63 partial / 23 planned (86 open of 105); all 180 tasks: 73 implemented / 77 partial / 30 planned. Batches 1–5 unchanged (54 implemented / 14 partial / 7 planned). The scope of the implemented signing task is deliberately narrower than production OTA release readiness.


### Isolated verification evidence

Eight of eight isolated Node regressions passed against exact Git-blob-matched source and test copies (OTA manifest: 3; opt-in OTA driver: 2; runtime worker fencing/settlement: 3). TypeScript 5.8.3 transpilation succeeded; Node 22.16.0 executed the suite. Additional matching blobs: OTA driver `70e0a1069283e9f1ea617bb92bd556d70c8276da`, driver test `59ac9d0402a580c1643f74d9e08078000e0a2253`, runtime worker `ac716882bffafe0082aa65bc7c95bacf8eb0b044`, worker test `e9850c7f85f9297e78de5042e93d8602515b64f7`. Mock storage, signing secrets, publish journal and runtime repository were used; telemetry was stubbed and unused website-plan functions fail closed. These are isolated unit/contract results, not a full workspace typecheck, CI run, provider deployment or device test. No new external dependencies or automatic CI triggers changed.


## Batches 8–12 — replication health and notification relay

- PFA-09-10 Implemented for the integrated PostgreSQL profile: scoped read-only Altair health API, optional reviewed host module, SDK client, and UI displaying observed ready/total instances, replica count, streaming count, replay lag, TLS and writable primary. Missing/unknown/unconfigured states do not invent counts; responses project safe fields, recheck persisted revision and use a bounded observation timeout. The existing CNPG reader/native SQL probe remain the host implementation; actual PostgreSQL failover and live operator qualification are pending.
- PFA-11-13 Partial: opt-in delivery outbox consumer uses the existing SDK transactional inbox writer and a stable scoped event/recipient idempotency key. Explicit unique scope-to-inbox bindings and host membership authorization; terminal-event message templates only. Operator host must bind the canonical store/recipient resolver and validate real delivery. No default notification sends or new persistence backend.
- PFA-08-15, 09-09, 09-11, 10-14 and 11-08 remain open; this read-only observation does not implement failover, automatic drift repair or general multi-engine inventory.
- Added three isolated health-view tests, two canonical SDK notification integration tests, and scoped route-policy regression to the qualification suite. Test execution and live provider evidence are separately recorded. No infrastructure changes or CI trigger changes.

Focused batches 6–12: 20 implemented / 63 partial / 22 planned of 105 (85 open, 19.0%); overall 74 implemented / 77 partial / 29 planned of 180 (41.1% development). Batches 1–5 unchanged (54/75).


### Replication health verification

Three isolated Node regression tests passed against exact Git-blob-matched source and test files from `ea8057c` (health projection `5ece4f3e98789cdec5f7173931329f72d2480767`, test `ba4aa8b68decd675e9419adcdb04e1bfa55b5c25`). TypeScript transpilation succeeded; this is not a full typecheck. Native health now distinguishes unobserved replication/TLS from measured zero or false; the native reader rechecks authorization before/after observation. The tested projection covers redaction, readiness evidence, degraded/unobserved counts, cancellation and error handling. Route policy, SDK/client/UI build, SDK inbox integration tests and live CNPG/PostgreSQL qualification remain unexecuted. GitHub DNS lookup prevents full checkout; no external writes or CI trigger changes.


## Minimum 60% per-batch development checkpoint

Baseline 74/180 implemented. Each batch must have at least 9/15 implemented; batches 1–5 already meet this requirement and must not regress. The resulting minimum overall is 117/180 (65%), not 108/180; 43 additional development closures were needed at baseline.

- PFA-10-01 Implemented for independent bounded Flow, Altair, website and outbox worker execution lanes. Each lane is single-flight, independent round-robin polling; failures cannot block peers, shutdown aborts and drains active ticks, durable repository leases still govern dispatch. Non-cooperative native processes must be fenced by host providers.
- PFA-10-14 remains Partial: opt-in operator-triggered PostgreSQL create reconciliation through scoped API, SDK and UI. Only independently observed native readiness can settle an unknown operation; no-write is never inferred from absence, no redispatch, deadline and revision CAS enforced. Other engines, operations and provider reconciliation hosts are pending.
- PFA-12-03 progressed: added route permission regressions and corrected native organization permission mapping for PostgreSQL health/reconciliation. Full adversarial/runtime tests remain pending.

Current implementation totals: 75 implemented / 76 partial / 29 planned of 180 (41.7%). Batch 10: 7 implemented / 7 partial / 1 planned (46.7%). 42 additional closures required for the per-batch minimum. Qualification tests added, not yet run; no automatic CI trigger changes or live provider operations.


### Shared provisioner identity increment

PFA-08-03 implemented as a reusable immutable scope/context/namespace UID registry, shared by CNPG create, resize and health. Denies invalid UUIDs, duplicate logical/physical namespace bindings and mismatched namespace identities; preserves the existing operation label hash. PostgreSQL reconciliation additionally requires exact requested storage sizing and expected replica tier, not merely a healthy database. Other provider adapters must use this boundary when implemented. Actual cluster identity and least-privilege IAM qualification remain open. Two new contract tests added.

Current totals: 76 implemented / 75 partial / 29 planned of 180 (42.2%); batch 8 now 4/15 and batch 10 7/15. 41 additional closures required to achieve at least 9 implemented in every batch. Five isolated Node tests passed against exact Git-blob-matched worker-lanes and reconciliation source/test copies from commit `6511abd` (source: `0810738f6e0ad5b9e085648f2c491ba3c9717581`, `b100b3b37e0e8dd15d9f448460600e245fee678f`; tests: `2abdde6cb96a2f7938425ff64ce573155c837357`, `aac28cf811f42ac4a514c03862bc8fb5e4ce9834`). These cover lane isolation, cooperative shutdown, duplicate configuration, pre-abort, late observation and CAS invocation. Transpilation only; full workspace checkout fails GitHub DNS resolution. Provider/route/SQLite/PostgreSQL/browser/CI qualification pending.


## 60% floor — remaining implementation milestone

Every batch must retain at least nine implemented rows. The baseline is 74/180; two development closures in this iteration give 76/180. Current deficit: 41 additional closures. Target: 117/180 (65% overall). These are proposed milestone task selections, not completed work or a reduction of the original 180-task scope. If a target is genuinely blocked, record the dependency and substitute a comparable open task in the same batch only with explicit tracker reconciliation. Never promote mocks or contracts to live qualification.

| Batch | Current implemented | Additional target | Proposed remaining task IDs | Acceptance / validation |
| --- | ---: | ---: | --- | --- |
| 10 | 7/15 | 2 | PFA-10-12, PFA-10-14 | Enforce resource budgets transactionally across both stores; native read-only provider reconciliation with exact revision and independent approval. Unknown writes remain fenced; no automatic replay. |
| 8 | 4/15 | 5 | PFA-08-04, PFA-08-06, PFA-08-07, PFA-08-10, PFA-08-11 | Reuse identity registry; concrete PostgreSQL/MongoDB operator adapters with read-back, native Mongo readiness, namespace network isolation and validated TLS endpoints. Negative cross-scope tests and separate operator qualification. |
| 6 | 1/15 | 8 | PFA-06-01, PFA-06-02, PFA-06-03, PFA-06-04, PFA-06-05, PFA-06-06, PFA-06-09, PFA-06-10 | Bound immutable source/build receipt, isolated builder with no host credential exposure, digest-pinned registry publication and signing verification, configured ECS/EKS deployment, scoped service discovery and observed readiness. Mock failure/replay tests plus separate live qualification. |
| 9 | 2/15 | 7 | PFA-09-02, PFA-09-03, PFA-09-04, PFA-09-05, PFA-09-07, PFA-09-09, PFA-09-14 | Provider-backed scheduled encrypted backup, restore and PITR, expand-only resize, independent failover observation and scoped lifecycle UI. Validate exact resource/backup binding and restore integrity; run restore drills separately. |
| 7 | 3/15 | 6 | PFA-07-01, PFA-07-02, PFA-07-05, PFA-07-06, PFA-07-09, PFA-07-10 | Commit-pinned Android/Linux and iOS/macOS isolated runner paths, authorized signing and signature verification, durable signed Expo update selection and scoped asset origin/read-back. Separate real device/store qualification. |
| 11 | 2/15 | 7 | PFA-11-03, PFA-11-04, PFA-11-06, PFA-11-07, PFA-11-08, PFA-11-09, PFA-11-13 | Scoped application/deployment, release, domain, database and backup views that distinguish observed from proposed state; canonical outbox/inbox integration and authorized recipient resolution. Browser accessibility and regression tests remain separate. |
| 12 | 3/15 | 6 | PFA-12-03, PFA-12-04, PFA-12-06, PFA-12-07, PFA-12-09, PFA-12-10 | Adversarial scope tests, redacted logs, real production dependency SBOM output, digest-bound attestations, reviewed and probed operator compatibility matrix, CI gates for regression evidence. No claim of production qualification without execution. |

Implement in dependency order: worker governance and scope/identity → provisioning and container delivery → database lifecycle and mobile delivery → UX and notification integration. Security and validation are cross-cutting gates, not postponed until the end. Keep Batches 1–5 unchanged in this milestone. All previously unselected tasks remain in the full roadmap.

### Validation evidence — independent lanes and provisioner identity

Seven isolated Node tests passed on exact Git-blob-matched source/test copies (five previously documented lane/reconciliation tests and two provisioner identity tests from `f69902b`, source `6dd41d9cb40993e7091d6efc00103c06bfe06883`, test `bb0b965b90c40d87ed156de2fb645c8559cc18f1`). The identity tests use a mock Kubernetes runner; they verify stable operation labels, scope/UID binding, immutable registry and negative cases. TypeScript transpilation succeeded for the three isolated modules, not the full workspace. Full checkout remains blocked by GitHub DNS; complete build, route authorization tests, SQLite/PostgreSQL integration and live provider qualification are unexecuted. No infrastructure, CI triggers or external resources changed.


### 60% milestone execution — resource reservation quotas

PFA-10-12 implemented for the runtime admission control plane: both SQLite BEGIN IMMEDIATE and PostgreSQL tenant-row-locked transactions now enforce a shared reservation budget after idempotency and lifecycle validation. Caps per project/tenant/environment: 80 vCPU, 320 GiB memory, 2,000 GiB replicated database storage, 120 Kafka replica-partitions, 20 scheduled jobs and 10 active mobile builds. Unknown and successful resource reservations are retained; cancellation/definitive failure frees unallocated capacity. Container revisions conservatively reserve maximum historical sizing per target/name; restore reserves up to 600 GiB, and successful delete does not yet reclaim reservation (qualified lifecycle cleanup pending). These are conservative policy defaults selected for this greenfield control plane, not measured usage, billing, or provider account quotas. Provider-side quotas remain independent. Tests added for budget accounting, SQLite scoped admission and PostgreSQL concurrent admission. No live provider calls.

77/180 implemented (42.8%), 74 partial, 29 planned; batch 10 now 8/15; 40 additional closures required to reach the per-batch floor. This is a development closure, not full workspace qualification.


### 60% milestone execution — MongoDB operator profile

PFA-08-06 and PFA-08-07 implemented for an opt-in MongoDBCommunity create-only profile. The adapter reuses the scoped namespace UID/operation identity registry, accepts only reviewed host version/storage/credential references, renders TLS/SCRAM and least-privilege app database roles, dry-runs then fenced creates, reads back exact declared resources, and requires observed member counts plus native hello, authenticated role and ping commands. Uses the reviewed MongoDBCommunity API described at https://www.mongodb.com/docs/kubernetes/current/reference/k8s-operator-community-specification/ . Dev/standard use one member and critical three; actual TLS, CNI enforcement, CRD compatibility, secret issuance, native driver transport and real operator qualification remain independent host requirements. Logs PVC overhead is separate from data storage budget. No live provider operations. Three mock contract regressions added; full integration qualification pending.

79/180 implemented (43.9%), 73 partial, 28 planned; batch 8 now 6/15, batch 10 8/15. 38 additional closures needed for the per-batch floor.


### 60% milestone execution — provider reconciliation control plane

PFA-10-14 implemented for explicit trusted provider profiles across Flow and Altair. A shared provider routing key is used for dispatch and reconciliation; the separate read-only profile registry exposes no execution method. Scoped operator API, typed SDK and UI reconcile an unknown revision only after independent authorization and verified observation, with no redispatch or fallback after uncertainty. Existing PostgreSQL health profile is retained; restart-safe MongoDB and CNPG resize observers can be registered via the read-only driver profile helper. Other providers require their own qualified observations. A host must configure an absolute trusted module via SAPLINGS_DELIVERY_RECONCILIATION_MODULE; no default live provider. Two new regression tests and updated route permission checks. Quota now includes MongoDB log PVC overhead; PostgreSQL test awaits scope isolation assertion.

80/180 implemented (44.4%), 72 partial, 28 planned. Batch 10 reaches 9/15 (60%); batch 8 remains 6/15 (40%). 37 additional closures required. Full workspace/provider qualification remains pending.


### 60% milestone execution — PostgreSQL resize verification

PFA-09-07 implemented for the supported single-data-PVC-per-instance CNPG profile. Existing expand-only UID/resourceVersion compare-and-test mutation now verifies the exact bound PG_DATA claims, owner UID, unique volume/instance identity, requested and actual capacity, and no filesystem-resize-pending condition. Native host connectivity remains required and cluster identity is rechecked before settlement. Separate WAL/tablespace profiles are rejected instead of silently accepting partial expansion. See https://cloudnative-pg.io/documentation/current/storage/ and https://cloudnative-pg.io/docs/devel/labels_annotations/ for the operator contract; host must pin and qualify a compatible version and expandable storage class. Two claim verification tests added plus existing resize integration fixture updated. Real cluster expansion remains unverified.

81/180 implemented (45.0%), 71 partial, 28 planned. Batch 9 now 3/15; batch 10 is 9/15 and batch 8 is 6/15. 36 additional closures remain for the minimum 60% per batch.

Validation from commit b628106: eight isolated Node regressions passed on Git-blob-matched copies. Quota source 7261e6d7121a52d594c6197954547ef6ec00e6fe / test a5257d1e0cf18bc69801f6c269c788a090b72d10; MongoDB source 8d71d235e71edb6c9a59528149678fecc5b5f621 and a89669bc6df7cb4b1c3c50e5ad6772a6da86af2d / test d798577f3905f932fb481f191425b0f0d91d4b3d; reconciliation router 447575ecc6b648f83f9a528ede28482646122af9 / test b145f7807a16ee9eaeb9d21780e97609c4b48a81. Dependency modules input, provisioner identity, provider key and reconciliation also matched. TypeScript transpilation succeeded, not workspace typecheck. SQLite/PostgreSQL integration, full routes/browser/CI and live provider tests remain unexecuted because full checkout cannot resolve github.com.


## Current 60% milestone reconciliation — 81/180 implemented

This supersedes earlier milestone snapshots without changing the original task inventory. Of the 41 milestone IDs at the beginning of this iteration, five have development closures: PFA-10-12, PFA-10-14, PFA-08-06, PFA-08-07 and PFA-09-07. Batches 1–5 are unchanged; Batch 10 now meets the floor.

| Batch | Implemented | Partial | Planned | Remaining milestone IDs | Deficit |
| --- | ---: | ---: | ---: | --- | ---: |
| 1 | 9 | 1 | 5 | Floor met | 0 |
| 2 | 13 | 1 | 1 | Floor met | 0 |
| 3 | 11 | 4 | 0 | Floor met | 0 |
| 4 | 11 | 4 | 0 | Floor met | 0 |
| 5 | 10 | 4 | 1 | Floor met | 0 |
| 6 | 1 | 9 | 5 | PFA-06-01, PFA-06-02, PFA-06-03, PFA-06-04, PFA-06-05, PFA-06-06, PFA-06-09, PFA-06-10 | 8 |
| 7 | 3 | 9 | 3 | PFA-07-01, PFA-07-02, PFA-07-05, PFA-07-06, PFA-07-09, PFA-07-10 | 6 |
| 8 | 6 | 6 | 3 | PFA-08-04, PFA-08-10, PFA-08-11 | 3 |
| 9 | 3 | 9 | 3 | PFA-09-02, PFA-09-03, PFA-09-04, PFA-09-05, PFA-09-09, PFA-09-14 | 6 |
| 10 | 9 | 5 | 1 | Floor met | 0 |
| 11 | 2 | 11 | 2 | PFA-11-03, PFA-11-04, PFA-11-06, PFA-11-07, PFA-11-08, PFA-11-09, PFA-11-13 | 7 |
| 12 | 3 | 8 | 4 | PFA-12-03, PFA-12-04, PFA-12-06, PFA-12-07, PFA-12-09, PFA-12-10 | 6 |

**Current floor progress:** 6/12 batches at or above 60%; 81/180 (45.0%) implemented; 36 additional closures to 117/180 (65.0%). No task was removed or substituted. All unselected open tasks remain in the roadmap.

### Verification evidence

Ten isolated Node tests passed on exact Git-blob-matched copies of the four new test suites. The eight earlier quota/MongoDB/reconciliation tests passed again; the two PostgreSQL storage evidence tests from `270431d` also passed (source `1200d7b9d27c2d0d7dc7890d05e791601f72f60b`, test `0fba992b0c9ceb949a499214cf20f6169ea3efa2`). Transpilation of the isolated modules succeeded. Full workspace typecheck/build, SQLite/PG transaction fixtures, HTTP/browser integration and real operator/provider tests remain unexecuted: git ls-remote still fails to resolve github.com in the runtime, and pnpm is unavailable. No production deployment, credential access, CI trigger changes or live resource operations occurred. The new resource ceilings are conservative engineering defaults, not actual infrastructure capacity; reclamation remains pending. The MongoDB and CNPG implementations are opt-in profiles requiring trusted TLS/credential and operator qualification.


### Batch 6 — immutable container image delivery profile

PFA-06-01/02/03/04: implemented opt-in source/build contract, offline rootless Podman single-stage build profile, Skopeo OCI archive publication with digest preservation and registry read-back, and Ed25519 scope/source/destination/digest-signed receipts using the existing artifact evidence canonicalization. A deployment wrapper checks a trusted signed receipt and exact registry digest before authorizing/dispatching/observing ECS/EKS operations. Build runs on a reviewed disposable credential-free builder; registry and signing are trusted separate publication capabilities. Operator host supplies immutable checkout, durable dispatch and receipt persistence, reviewed signing key and immutable repository tag policy. No live build or push is configured by default. The supported Dockerfile subset requires pinned preloaded base, explicit numeric non-root user, no ADD, remote stages or mounts. Full Podman/Skopeo runner isolation, registry TLS/immutability and host qualification remain separate acceptance evidence; no production qualification asserted. Four isolated regression cases added, not yet executed.

Batch 6: 5/15 implemented (33.3%); four milestone closures remain (06-05/06/09/10). Overall 85/180 implemented, 70 partial, 25 planned. Other batch task rows unchanged.


### Batch 6 — qualified container provider profiles

PFA-06-05/06/09/10: added opt-in fixed-replica private Fargate service deployment (pre-provisioned cluster/service/Service Connect namespace), create-only scoped EKS deployment using the shared infra renderer, exact Service Connect/EndpointSlice ownership checks, task digest and rollout evidence, and native scoped HTTP readiness gates. The combined container host composition routes only explicitly configured profiles and requires signed image receipts. ECS binds exact account/region, service, network and execution role, registers a tagged task definition, updates only the bound service, and verifies actual running healthy tasks plus native service reachability. EKS checks namespace UID, server dry-run, managed labels and exact rendered objects, never overwrites foreign or uncertain resources. Autoscaling, traffic promotion, logs, separate SSR/Node profiles and full end-to-end qualification remain open. Real AWS/EKS, registry and sandbox qualification are unexecuted; host must supply durable fence, reviewed network/identity policy and native probe. Three new mock regressions added.

Batch 6 milestone development count: 9/15 (60%). Overall 89/180 implemented (49.4%), 66 partial, 25 planned; 28 more milestone closures across other batches. No other batch task rows changed.


## Current 60% milestone reconciliation — Batch 6 development target met

This supersedes earlier milestone snapshots without changing any task outside Batch 6. Exactly eight selected rows moved to Implemented: PFA-06-01, PFA-06-02, PFA-06-03, PFA-06-04, PFA-06-05, PFA-06-06, PFA-06-09, PFA-06-10. The supported implementations are opt-in host profiles, not production-qualified infrastructure. No task was removed or substituted.

| Batch | Implemented | Partial | Planned | 60% milestone deficit |
| --- | ---: | ---: | ---: | ---: |
| 1 | 9 | 1 | 5 | 0 |
| 2 | 13 | 1 | 1 | 0 |
| 3 | 11 | 4 | 0 | 0 |
| 4 | 11 | 4 | 0 | 0 |
| 5 | 10 | 4 | 1 | 0 |
| 6 | 9 | 4 | 2 | 0 |
| 7 | 3 | 9 | 3 | 6 |
| 8 | 6 | 6 | 3 | 3 |
| 9 | 3 | 9 | 3 | 6 |
| 10 | 9 | 5 | 1 | 0 |
| 11 | 2 | 11 | 2 | 7 |
| 12 | 3 | 8 | 4 | 6 |

**Current development floor:** 7/12 batches at or above 60%; Batch 6 is 9/15 (60%); 89/180 overall (49.4%); 28 remaining milestone closures. The six other Batch 6 tasks remain open: PFA-06-07, PFA-06-08, PFA-06-12, PFA-06-13, PFA-06-14, PFA-06-15. They are outside the selected eight-task milestone.

### Verified isolated regression evidence

Seven Node tests passed in an isolated TypeScript-transpiled fixture on exact Git-blob-matched sources/test copies from `1341b69`. The fixture uses the actual shared infrastructure workload renderer (mapped to the package entry point locally), not a replacement renderer. The build and registry host, AWS API, Kubernetes runner, dispatch and private HTTP probe are mocked. Sources: `container-image.ts` 51ff95953a9a0faeaa3bd1597bd1c6963116e352; `container-build-runner.ts` 936978cc8b99cd21748c086de73d5cd0696ca51e; `artifact-evidence.ts` fb564d823cc708d52b0e1dcea3a32e5dd4a1952c; `container-target.ts` 18e1ebdd59d59cdd0426057a5a27facbbac2c012; `ecs-container-driver.ts` 63ff1dc1f33dc068a71c2ec2dc52b1daa61c3e00; `eks-container-profile.ts` 615f1c211b681a123ea243120d4fbea7ddc257c9; `provisioner-identity.ts` 7f468d1efbb61e2db8ec40a86abb560f426ce91c; `input.ts` 2ad20b7f71d3ae59e21659f9660bee73348fc22e; shared `workload.ts` 4786eddd1384939fce741a38f6a45c1837d6609b. Test blobs `container-image.test.mjs` 7765ef47814aa0a5cfaa17742e2b1d644295ffc0 and `container-provider-profile.test.mjs` a504239e6e269f8112c36338ac7269e12d144742. Four image/profile tests and three provider/endpoint tests passed. This validates contract behavior, scoped identity, rejection cases and mocked readiness, not actual Podman/Skopeo commands, AWS/EKS compatibility, production sandbox security, durable host dispatch/receipt integration, or the full workspace typecheck. Checkout DNS remains unavailable and pnpm, Podman, Skopeo, kubectl and AWS CLI are absent in this runtime. No live resources, credentials, deployment, or CI trigger changes occurred. Host configuration must supply the reviewed immutable checkout, dedicated builder/registry, signing and receipt persistence, durable fencing, private network probe and IAM qualification. The Fargate profile requires an existing private service and the EKS profile is create-only; these are deliberate bounded implementation choices, not general provider support.


### Batch 6 — durable publication journal

Added `SqliteContainerImageJournal` and `journaledImageBuildHost` as a concrete host composition on the existing authoritative SQLite tenant database. Immutable build/source/destination/digest/builder identity is claimed before registry I/O, and claimed/unknown publications cannot be replayed. Only a submitted matching build can settle a verified signed receipt. Scoped readback survives restarts and feeds the signed ECS/EKS gate. The registry must independently enforce immutable tags. PostgreSQL equivalent and manual reconciliation of stuck claims remain pending; do not silently open a separate persistence backend. Two SQLite tests added. Existing eight milestone closures and all task rows are unchanged; Batch 6 remains 9/15 (60%).


Batch 6 publication hardening: Skopeo now hashes the source manifest, preserves its digest during copy, and reads the exact immutable build tag back over verified TLS before declaring submission. The pipeline additionally checks the digest-addressed image. Any mismatch leaves the durable publication uncertain, not retryable. Two registry command-fixture tests added. Journal claim rejects noncanonical source repository casing. The two earlier journal tests passed on exact committed blobs (`98c00d2`: journal `531ca2f5fa0eaea01afb5911440f3463ff0668c7`, image pipeline `9ed23b8d5272a5afe98fd7ee87a1a1c7a4e15cfd`, evidence `fb564d823cc708d52b0e1dcea3a32e5dd4a1952c`, test `62bbf28bbd58291873a8d37ee999abb106b94640`), using actual SQLite and mocked registry. No change to tracker task statuses or live infrastructure.


### Batch 6 — final isolated publication verification

At `379987f`, four new regression cases passed in a local Node 22.16.0 fixture using exact Git-blob-matched source/test copies: two actual SQLite journal tests (restart persistence, scoped readback, duplicate/uncertain claim fencing, immutable identity) and two mocked Skopeo command tests (digest-preserving copy, exact tag readback, foreign repository/tag denial and wrong-tag failure). Final journal source `b6f891338ac905c9c42d9b97d917205e21aca720`; registry source `814a4cf81141c9c99b44a7dd645804c66c7400bd`; image pipeline `9ed23b8d5272a5afe98fd7ee87a1a1c7a4e15cfd`; artifact evidence `fb564d823cc708d52b0e1dcea3a32e5dd4a1952c`; tests `62bbf28bbd58291873a8d37ee999abb106b94640` and `5b1bd1cb474f70b17929e56c6d88a0aa99b7eea0`. Isolated TypeScript transpilation succeeded; full workspace typecheck/build remains unexecuted due to GitHub DNS failure and missing pnpm. Combined with the seven earlier image/provider tests documented above, this gives eleven passing isolated Batch 6 cases across these increments (not a single full-workspace run). PostgreSQL journal equivalence, immutable registry policy, operator reconciliation for claimed/submitted-but-unverified publications, real Podman/Skopeo and AWS/EKS qualification remain pending. No live resources or CI triggers changed. Batch 6 meets the development floor: 9 implemented, 4 partial, 2 planned; overall 89 implemented / 66 partial / 25 planned of 180 (49.4%), 7/12 batches meet 60%, 28 additional milestone closures elsewhere. The remaining six Batch 6 tasks are unchanged.


### Batch 1 — canonical dashboard/API integration increment

PFA-01-11: canonical pre-normalization request contracts for mobile releases, databases, scheduled jobs, containers and lifecycle operations added to @saplings/types/delivery, with a typed domain SDK request entry point. Integrated forms use the canonical types rather than legacy standalone contracts. PFA-01-12/13: mobile/database/job forms, scoped kind filtering, direct UUID detail lookup (not limited to 100 recent operations) and a redacted authorized API/SDK read path. Canonical project/tenant/environment and existing approval journal retained; no legacy token or arbitrary provider URL introduced. Added request/validation and authorization regressions. Legacy Flow/Altair full dashboard/API parity, team/service metadata mapping, raw release logs, OTA rollout mutation and independent worker/provider behavior remain unverified or incomplete; do not claim full parity. PFA-01-11/12/13 move from Planned to Partial. No other task rows change. Batch 1 remains 9 implemented / 4 partial / 2 planned. Global tracker: 89 implemented / 69 partial / 22 planned. Build and workspace dependency consolidation remain open.


### Batch 1 — workspace boundary and parity verification

Shared Flow/Altair request enums and types now drive both server validation and structured forms; the SDK uses the canonical domain mapping. Added explicit fixture workspace exclusions, a root workspace/legacy-import audit, and a repeatable build and functional regression entry point. Existing manually selected CI qualification runs the actual audit without changing triggers. See [Batch 1 parity inventory](FLOW-ALTAIR-BATCH1-PARITY.md) for the full legacy operation mapping and outstanding gaps. Complete recursive tree inspection at 463cd69 confirmed 7,870 blobs, no retired root paths, 38 Flow and 39 Altair fixture blobs. Full content-reference audit, dependency/fixture retirement and build/browser parity remain unexecuted. PFA-01-10 and PFA-01-15 advance to Partial; PFA-01-09/11/12/13 remain Partial pending full evidence. Batch 1: 9 implemented / 6 partial / 0 planned (60%); overall 89 implemented / 71 partial / 20 planned. No other batch status changes.


### Batch 1 — owning-domain contract layout

The public `@saplings/types/delivery` entry point now re-exports owning-domain `delivery/flow.ts`, `delivery/altair.ts` and shared `delivery/scope.ts` modules. Website/mobile/container contracts belong to Flow; database, lifecycle, scheduled-job and health contracts belong to Altair. The typed domain request union retains all nine operation kinds and every existing public export; UI, API and SDK continue through the same stable package entry point. Original standalone fixtures remain untouched for regression comparison. This completes the active-domain contract organization (PFA-01-11 development closure); historical application-profile metadata and behavior migration remain tracked under dashboard/API parity (PFA-01-12/13). No standalone fixture manifests removed. The two exact-blob path/workspace audit tests passed at `a5cf96e` (source `8e79437375b3761829e87cf2dbe5d60d1b600c60`, test `59a6f55e749c20821c0f314c235b7d764b0afd41`). Root lock inspection confirmed Podium importer and no Flow/Altair fixture importers, pinned pnpm 10.11.0, and canonical SDK/types/infra workspace links. Full content audit, dependency retirement, dashboard/API parity and build qualification remain open. Batch 1: 10 implemented / 5 partial / 0 planned; overall 90 implemented / 70 partial / 20 planned of 180. No other batch task rows changed.


### Batch 1 — exact-blob contract validation

Local strict TypeScript checking (`tsc --strict --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext`) succeeded for the four exact Git-blob-matched contract modules at `2b94e7c`: barrel `5d7880fc52f81d3f873bfcb94861e63982467f1c`, Flow `44840b94925c5077d1291eb9cf2984c457ff2d95`, Altair `c78539a432de7ef52b279c6888a98688a750e27d`, scope `fac612acb8419aef1d3fe63516c3a39115eb0e00`. The two earlier audit tests passed. The new domain API/SDK regression and route/browser tests are added but not executed; full workspace install/build remains blocked by GitHub DNS resolution and unavailable pnpm. The five partial Batch 1 tasks remain PFA-01-09, 01-10, 01-12, 01-13 and 01-15. No other batch changed. Current total 90/180 (50.0%) implemented; 70 partial, 20 planned. No live resources or automatic CI triggers changed; the existing manually selected qualification job now invokes the actual workspace/path audit.


### Batch 1 — consolidated dashboard and mobile identity metadata

Added a scoped Flow/Altair overview and bounded recent activity API, shared typed SDK, and UI consuming the authoritative runtime journal. SQLite reads counts and events in one transaction; PostgreSQL uses a single snapshot statement. Cross-operation activity includes only operation ID, kind/name, revision, status, actor and timestamp, not plan secrets or provider responses. Counts cover all scoped journal records, not live resource inventory or cost. Mobile release contracts/forms now preserve optional validated Android application and iOS bundle identifiers on immutable request plans; host must independently verify native artifact identity. This advances PFA-01-12/13; standalone mobile project profile creation/update, service metadata, actual rollout/asset parity, fixture retirement and full verification remain incomplete. Tests added for SQLite dashboard aggregation, scope, redaction, mobile ID validation, native route permission and PostgreSQL contract. No status changes until qualification evidence. Batch 1 remains 10/15.


### Batch 1 — canonical mobile project management

Added create/list immutable mobile profiles scoped to canonical project, tenant and environment, with repository, framework and optional native application identifiers. Both persistence paths support the profile repository; PostgreSQL migration 20 adds its table. The UI and SDK use scoped Podium identity, and release admission checks an explicitly selected profile's exact identity under the same transaction. Ad hoc release proposals remain supported. Profile limit 100 per scope; identical create is idempotent, conflicting binding rejected. Original fixture source unchanged. Added pure validation/schema tests, SQLite transaction integration and PostgreSQL/role contract tests. Mobile build signing and store publication must still independently verify native identity; this is metadata management, not provider qualification. PFA-01-12/13 advanced, but remain Partial pending the remaining Altair service/rollout/asset/API and dashboard parity gaps. Batch 1 remains 10/15; no other rows changed.


### Batch 1 — active root dependency ownership

PFA-01-10 is implemented for the active application dependency graph: Podium and shared packages use the pinned root pnpm workspace and single root lock; the audit now checks every direct dependency/devDependency/optionalDependency specifier, resolution, workspace link target and stale importer entry. Connector inspection of the actual lock `9338782ba4df31f57b745559daa8edd4c93a3b1d` at `1d9fc26` found all 28 manifest entries matched and all 18 workspace links pointed to tracked package manifests, with no Flow/Altair fixture importers. The 77 historical fixture blobs (including manifests) remain explicitly excluded and separately reproducible for parity comparison; they are not active dependency graphs. Retirement of these historical fixture manifests remains contingent on PFA-01-12/13/15, not required to change the active root graph. This scope decision preserves historical functionality rather than deleting unverified inputs. Frozen installation and full build remain PFA-01-15 verification obligations.

PFA-01-10 development closure moves Batch 1 to 11/15 (73.3%), 4 partial, 0 planned. Remaining PFA-01-09, 01-12, 01-13 and 01-15. Overall 91/180 implemented (50.6%), 69 partial, 20 planned. Other batch rows unchanged. Three new isolated mobile-profile/schema/dashboard tests and two prior audit tests passed on exact Git blobs at `1d9fc26`; strict TypeScript checking of the four shared contract modules passed. This does not validate the full repository, PostgreSQL migration execution, browser/UI, route integration or provider qualification.


## Current Batch 1 closure checkpoint

At `2fc627e`, all six isolated tests passed on exact Git-blob-matched copies: three profile/schema/dashboard tests and three path/workspace/lock audit tests. Node 22.16.0 actual SQLite schema fixture, not a real provider. Source `mobile-project-profile.ts` 70e11be189da4fc4f404736e2021f0c69a5f4ac5; `runtime-dashboard.ts` c22feb30bd91112cedfd2c0be45984752d059453; shared operations 5c8dd536389252ea79b84b6248b102d4eebb80af; input 2ad20b7f71d3ae59e21659f9660bee73348fc22e; profile tests 3d05e3a7cef36aaf733344d700363e6a104f7872; audit 2f37daeaafa0b4f6da533e0e095d82968bf25a3c and test e5ad07d09e391b5efc7674a3b693a07a4f1d3171. Strict TypeScript checking of the actual four contract modules succeeded (barrel df5663e4b24294cadc9e946662a281840dc1ca96, Flow 2996fef3922fc53160137b8951263f3d0b618808, Altair c78539a432de7ef52b279c6888a98688a750e27d, scope fac612acb8419aef1d3fe63516c3a39115eb0e00). Package entry was mapped to the exact transpiled shared contract fixture. Full runtime-store, PostgreSQL migration 20, native route and browser integration tests are added but not executed. Local checkout continues to fail GitHub DNS and pnpm is unavailable; no workflow-dispatch capability in the connected tool. No live provider calls or automatic CI trigger changes.

| Remaining task | Required closure evidence |
| --- | --- |
| PFA-01-09 | Run repository-wide content audit and correct any obsolete references; external consumers not verified by Git tree inspection |
| PFA-01-12 | Finish Altair service/application repository metadata mapping, remaining release/rollout/log and audit dashboard parity, verify browser flows |
| PFA-01-13 | Complete corresponding canonical API behavior, including OTA update selection/asset serving and verified lifecycle paths, preserve stricter authorization |
| PFA-01-15 | Frozen root install, complete workspace build, functional parity tests and isolated PostgreSQL migration/contract execution |

Batch 1: 11/15 (73.3%), 4 partial, no planned. Overall 91/180 (50.6%) implemented, 69 partial, 20 planned. No other batch rows changed. The 100% target is not achieved; historical fixture files remain intact until parity evidence is complete. The active root dependency graph is consolidated; preserving fixture manifests is deliberate and does not assert fixture retirement. Run the existing manual `podium_delivery` qualification on the PR branch for full build, audit and PostgreSQL evidence.


## Batches 1, 2 and 11 — canonical release visibility checkpoint

- PFA-11-04 development closure: canonical release detail is directly retrievable by UUID independently of the bounded inventory, through the authorized Podium API and typed SDK; UI displays repository, pinned commit, framework, status, attempts, time and verified artifact file count plus existing timeline. Existing mobile/container operation details and typed revision history cover journaled runtime releases. This is release metadata and journal visibility, not provider deployment inventory or native build qualification.
- PFA-11-05 advances to Partial: automatically refresh structured stage/diagnostic history every five seconds while selected release is nonterminal, abort on selection/unmount, stop at terminal or error, explicit manual refresh. Raw compiler logs and mobile/container build logs remain outstanding. No credentials or arbitrary build output added.
- PFA-01-12/13 and PFA-11-01/06 advanced: grouped canonical tenant navigation, direct release UI/API and structured operation history. PFA-02-14 advanced: read-only permission mapping for the new UUID route; canonical authorization and triple-scope repository lookup reused. Added SDK, route-policy, SQLite and PostgreSQL foreign-scope regression cases.
- Full build, browser, database and security regressions not executed: current local GitHub DNS lookup failed; pnpm is not installed. No CI trigger or provider changes. No legacy executable deletion or repository-wide audit performed; PFA-01-09/15 and PFA-02-14/15 remain open. Actual resource inventories, alerts, inbox composition, CLI/MCP and other Batch 11 work remain open.
- Batch 1: 11 implemented / 4 partial / 0 planned; Batch 2: 13 / 1 / 1; Batch 11: 3 / 11 / 1. Focus 27/45 implemented (60%), 18 open. Overall 92 implemented / 69 partial / 19 planned of 180 (51.1%). Only PFA-11-04 and PFA-11-05 status rows changed; other batch rows unchanged. These are development classifications, not production verification. Reference implementation checkpoint 573cc7a.


## Batches 1, 2 and 11 — scoped inventory and domain management checkpoint

- PFA-11-07 development implemented for canonical domain management: scoped DNS challenge/verification, ownership filter, read-only certificate/validation/distribution/DNS/invalidation dispatch summaries in both SQLite and PostgreSQL, operator recheck and explicit uncertain-outcome warnings. Counts describe journaled dispatches only; no claim of active routing, TLS health or provider qualification. Provider receipts, identifiers and fingerprints are not exposed.
- PFA-11-03/06/08/09 and PFA-01-12/13 progressed: runtime operation inventory supports validated domain/kind/status and deterministic keyset pagination (100 records per page), server-side filtering across the journal and shared SDK/UI next/previous navigation. All SQL queries retain project, tenant, environment and domain predicates. These remain Partial: live provider resource inventories, lifecycle observation, backup management, and remaining canonical API/UI functionality are still outstanding.
- PFA-02-14 progressed: bounded cursor input, no caller-supplied scope override, exact domain filtering and parameterized SQL; SQLite and PostgreSQL scope tests added. PFA-02-15 and PFA-01-15 remain open until integrated security/build/browser/database qualification runs. PFA-01-09 legacy removal and full repository reference audit remain outstanding; no compatibility layer added.
- Three isolated Node 22.16 tests passed on exact Git blob copies of runtime-inventory.ts (1d655bff7966d01236570ce31cdf7e3e0b4e1a49) and domain-dispatch-inventory.ts (f49d7e1fc303edffffbac13241b90a7d6c84939b), with local InputError and runtime-enum fixtures. These cover cursor/filter validation, pagination boundaries and domain projection/redaction; they are not workspace compilation or actual repository integration. New SQLite/PostgreSQL/SDK regression code remains unexecuted. Local DNS lookup of github.com failed; pnpm is not installed. No live provider action, CI trigger change or legacy deletion. Corrected a PostgreSQL source-generation defect before this checkpoint (dd4ba3f).
- Batch 1: 11 implemented / 4 partial / 0 planned; Batch 2: 13 / 1 / 1; Batch 11: 4 / 10 / 1. Focus 28/45 (62.2%), 17 open. Overall 93 implemented / 68 partial / 19 planned of 180 (51.7%). Only PFA-11-07 moves to Implemented; no other task status changes. Development classification is not production qualification. PR is still draft and GitHub previously reported it nonmergeable.


## Batches 1, 2 and 11 — package reuse and greenfield retirement checkpoint

- PFA-11-01 development implemented: canonical grouped tenant sidebar now uses the shared destination catalog, with search by tool/group, active destination retained, keyboard-native controls and no duplicated destination definitions. Existing responsive shell reused. Browser qualification remains PFA-11-15.
- PFA-11-14 development implemented for the explicitly read-only developer profile: `@saplings/cli` delivery dashboard/inventory commands and opt-in stdio MCP tools use the existing `@saplings/sdk/delivery` client and existing MCP registration/budget. The host fixes URL, credential, project, tenant, environment and domain; MCP takes no scope arguments. No mutation tools, redirects, or auth bypass. Existing Podium approvals remain browser-only. Full CLI/MCP integration verification remains pending.
- PFA-01-09 progressed: removed 77 historical standalone Flow/Altair tracked files from their runtime directories, including manifests, UI, API, workers and SDKs. Preserved 13 Markdown documents byte-for-byte under `docs/reference`; original source/examples remain in commit 7a7af8a. Updated root workspace, README, structure, parity supersession and audit/test fixtures. Complete recursive tree at f6f80df confirms zero old root or standalone runtime paths. Full repository text-reference audit and build not executed; do not mark PFA-01-09 or PFA-01-15 complete.
- PFA-01-12 and PFA-11-10/12 progressed: use existing `@saplings/charts` BarChart with journal-wide status aggregates and visible failed/unknown attention counts. Provider utilization, cost, historical metric series and external alert deliveries remain open; no fabricated observations.
- PFA-11-13 progressed: existing transactional SDK inbox + durable delivery outbox now have a host composition that validates original scoped source event/revision/timestamp, resolves the immutable requester through an explicit identity mapping, and rechecks membership. Event idempotency no longer changes with recipient mapping; conflicting replay is rejected. Real store/recipient mapping qualification remains pending; not enabled by default.
- PFA-02-14 progressed and PFA-02-15 enters Partial: all canonical delivery mutations inherit the existing enterprise MFA step-up policy including mobile profile creation and reconciliation. Previously verified SSO bearer may be used only for read-only delivery native membership checks; machine/emergency denial and browser mutation requirements remain. Added regression coverage; actual OIDC/browser execution remains unverified.
- Verification: five isolated Node 22.16 tests passed using exact source blob matches: workspace-navigation.ts 39efb8692019ceccda38c18199d64fd5258bb418; operation-volume.ts 9646262f09cb30639ba5c2e0e57335833eacd81e; delivery-read.ts b685a992ba7deb3d9e2afd79dd52e5549ca2bba1 (mocked SDK/HTTP); delivery-access-policy.ts d7b3c1c7b2e0dfeab2bde8d295a9a65c0a5fc826. Added repository regression tests for UX, CLI/MCP, notification composition, scope policy, and updated retirement audit; only the isolated tests ran. Local git remote lookup fails DNS and pnpm unavailable. No full build/typecheck, browser, database, repository-wide content audit or live integration run. No live provider actions or automatic CI trigger changes. PR remains draft/nonmergeable.
- Current scoped status: Batch 1 11 implemented / 4 partial / 0 planned; Batch 2 13 / 2 / 0; Batch 11 6 / 9 / 0. Focus 30/45 implemented (66.7%), 15 partial, 0 planned. Overall 95 implemented / 68 partial / 17 planned of 180 (52.8%). Only PFA-11-01 and 11-14 move to Implemented; 02-15 moves to Partial. All other task rows unchanged. Development classification is not production qualification.


## Batches 1, 2 and 11 — lifecycle, inventory and operational activity checkpoint

- PFA-11-09 development implemented for canonical backup management UI: scoped database lifecycle inventory (100 per page), per-resource filtering, backup proposal with retention and encryption reference, restore proposal from a recorded successful backup, explicit validation and independent approval through existing runtime request workflow. Live backup catalog/physical recoverability and native engine qualification remain separate provider obligations; no actual backup or restore was dispatched.
- PFA-01-12/13, PFA-11-03/08 progressed: website release inventory now has status filtering and shared deterministic keyset pagination, runtime inventory has an Altair-only validated resource filter, with canonical scope and typed SDK transport. SQL is parameterized in both SQLite and PostgreSQL; route verifies a database belongs to the current scope before related inventory. Actual live provider inventory is still open.
- PFA-11-05/06 progressed: selected runtime detail and history refresh independently of the inventory page, cancel stale requests on selection/scope change, retry a concurrent revision read, stop polling terminal/unknown states, and expose recorded provider outcome and history. This is structured journal visibility, not raw compiler log streaming or native provider detail qualification.
- PFA-11-10/12 progressed: seven-day UTC event counts from full scoped journal (not the bounded recent-event list), existing shared MultiLineChart with accessible value table, zero-filled missing dates. No claim of actual capacity, cost or external alert delivery.
- PFA-11-13/15 and PFA-02-14/15 progressed: added real SQLite-outbox-to-SDK-inbox regression with synthetic recipient mapping, browser scenarios for delivery tab keyboard navigation, backup proposal and tenant isolation, and additional dual-store scope/SDK cases. These integrated tests are authored, not executed here.
- PFA-01-09 progressed: retirement audit distinguishes actual legacy module imports from canonical HTTP route strings; regression covers both. Full tracked-text audit remains outstanding.
- Verification: 2 isolated Node 22.16 tests passed against exact Git blobs for runtime-activity.ts (87ed9368b91d989645219533e8f3e86c31c9849e) and runtime-activity.test.mjs (fd60ce17231ef4bdffcab78a66c52a0ce3409af9). 3 isolated tests passed using exact runtime-inventory.ts (bf45a2ebaec4b91fbd46e3fb8cd0d80f7ea420a1) and website-inventory.ts (1c41c8da9a93b66b5ccb603e4e5f711fe24a09f8) with local InputError/runtime enum fixtures. These validate aggregation, filters, cursor and page boundaries; do not certify full workspace, actual databases or browser. Local GitHub DNS still fails and pnpm is absent. GitHub reported mergeable at 8920b39; PR remains draft. No automatic CI trigger changes or live provider actions.
- Batch 1: 11 implemented / 4 partial / 0 planned; Batch 2: 13 / 2 / 0; Batch 11: 7 / 8 / 0. Focus 31/45 implemented (68.9%), 14 partial, 0 planned. Overall 96 implemented / 67 partial / 17 planned of 180 (53.3%). Only PFA-11-09 moves to Implemented; remaining rows unchanged. Development classification is not production qualification. Current implementation commits ffeb1e6, c393414, 8920b39 and 2519c16.


## Cross-batch UI and canonical API checkpoint

This iteration addresses PFA-01-12/13 plus user-facing work across all twelve batches. The greenfield architecture remains a single Podium application with shared `@saplings/types/delivery`, `@saplings/sdk/delivery`, `@saplings/murphi-ui` and `@saplings/charts`. UI development, provider integration, and qualification are separate; no fabricated provider readings or legacy entry points.

| Task | UI/control-plane implementation in this iteration | Remaining engineering / qualification |
|---|---|---|
| PFA-01-12 | Structured container, database lifecycle, rollback, provider inventory, metrics, diagnostics and delivery processing panels consolidated into Podium | Remaining service/application metadata, mobile staged rollout and end-to-end qualification; Partial |
| PFA-01-13 | Canonical scoped GET observations and per-operation diagnostics, shared typed SDK, native project read policy, bounded projection, outbox aggregates across both persistence stores | Concrete live provider readers, OTA selection/asset serving and lifecycle/native integration; Partial |
| PFA-04-12 | Website stage and diagnostic timeline already available | Raw runner log retention/streaming and qualification remain open |
| PFA-05-14 | Origin rollback and preview selection from inspected releases independent of inventory page; exact-revision confirmation; existing domain ownership/dispatch controls retained | Live DNS/TLS/CDN work remains tracked in other tasks; UI Implemented |
| PFA-06-14 | Runtime diagnostic API and expandable polling UI with fixed event codes | Concrete provider log adapters and execution evidence; moves Planned to Partial |
| PFA-07-14 | Mobile release proposal retains requested rollout percentage; direct detail approval/cancel with revision and independent operator checks | Actual staged rollout/selection and store verification remain Partial |
| PFA-09-14 | Structured database lifecycle forms: backup schedule, restore/PITR, resize, credential rotation and retained deletion, scoped history and existing proposal/approval path | Provider-specific execution and recovery tests remain tracked separately; UI Implemented |
| PFA-10-10 | Scheduled workload detail/history and structured provider diagnostic view | Actual job execution/log evidence remains Partial |
| PFA-11-03 | Application resource observations, bounded result table and direct operation drilldown | Real provider inventory readers and qualification remain Partial |
| PFA-11-05 | Website timeline plus runtime provider diagnostic view with active-operation polling | Native/isolated runner log sources and integrated verification remain Partial |
| PFA-11-06 | Direct deployment detail, refresh, revision history, observed state drilldown, approval/cancel/reconcile from inspected record and diagnostic panel | UI Implemented; actual provider-specific observation and browser execution remain separate |
| PFA-11-08 | Database observations, CPU/memory/storage values, direct lifecycle and PostgreSQL health drilldown | Real engine-specific readers and qualification remain Partial |
| PFA-11-10 | CPU, memory and storage snapshot chart selection with accessible values, seven-day journal trend | Native usage time series, billing and provider qualification remain Partial |
| PFA-11-12 | Derived provider attention indicators, journal failed/unknown counts, scoped outbox status | External alert delivery and configured provider telemetry remain Partial |
| PFA-11-13 | Scoped outbox processing status in dashboard; existing transactional inbox relay retained | Real recipient/inbox host mapping and integration qualification remain Partial; no personal messages or recipients exposed |
| PFA-11-15 | Expanded browser fixture covers scope isolation, metric selection, diagnostic view, container/backup/resize forms | Browser suite not executed here; Partial |

Provider observation/diagnostic host contracts are optional, fail closed, enforce full scope, operation association and revision where applicable, timeouts, 60-second freshness, fixed event codes, bounded results and fixture labels. Fixture mode restricted to development/test. No default live provider configured. Existing browser, security and approval controls retained. Outbox 'delivered' is an acknowledgement by the configured handler, not evidence of a recipient receiving a message.

Verification: two isolated Node 22.16 tests passed using exact Git blob copies of outbox-summary.ts (569d818b3a7ccf5a98dead44554b6b2e86829555) and outbox-summary.test.mjs (6e66feb87812dd8a34c712d39acecbb6c4f275e2). Provider/diagnostic contract tests and browser fixture scenarios are authored but not executed. Local git remote lookup still fails DNS; pnpm absent. No full build/typecheck, PostgreSQL, browser or live provider qualification. PR is draft; latest check at c4e58c9 reported nonmergeable. No CI trigger or provider execution changes.

Development classification: PFA-05-14, PFA-09-14 and PFA-11-06 move to Implemented for UI/control-plane scope only. PFA-06-14 moves Planned to Partial. Other rows remain unchanged. Overall 99/180 implemented (55.0%), 65 partial, 16 planned. Batches 1/2/11: 32/45 implemented (71.1%), 13 partial. PFA-01-12 and PFA-01-13 remain Partial rather than claiming unsupported complete closure.


## Parallel engineering and Planned-task initiation checkpoint

See [parallel engineering execution plan](FLOW-ALTAIR-PARALLEL-ENGINEERING.md) for exclusive ownership of all 180 tasks, fixture-first isolation, shared-file ownership, integration SOP and exact acceptance gates for the 16 previously Planned tasks. All sixteen now have starter code (three independent commits: 3326851, b6e0da7, f735000); 11 regression cases authored across three test files. All sixteen move Planned → Partial, none moves to Implemented. Qualification tasks have executable evidence gate starters, not actual production qualification; provider adapters, persistent CAS/host wiring and native test execution remain open. No new dependencies or live provider action. Workspace tests not executed: git remote DNS failure and no pnpm in local environment. Overall 99 Implemented / 81 Partial / 0 Planned of 180; development closure 55.0%, started 100%. Next target 115 Implemented / 65 Partial / 0 Planned after real closure of these sixteen. Current architecture is greenfield; the original legacy relocation language above is historical and superseded by the retirement checkpoint. No new PR or merge to main.


### Isolated starter verification

Node 22.16.0: 3/3 tests passed in `parallel-qualification-start.test.mjs` after type-stripping exact Git blob copies of `cost-attribution.ts` (687363cf04b834349ab3e3b6481346c5723d441e), `qualification-evidence.ts` (2cad10dee826c49f74c1369351c98743afdc7f1b) and `capacity-probe.ts` (65fb5162864f7baf7d111b38d29e43d2ce9a8eb3). Test blob 60950bbdf3ca2309e8e1aabc4b17350facfae4d9 matched as well. This is isolated cost/qualification logic and a synthetic local workload, not a workspace build, real OIDC/sandbox/backup qualification or measured production capacity. The other eight starter tests and full integration suite remain unexecuted. GitHub reported the draft PR nonmergeable at 998dae3; resolve/recheck before integration. No task status changes.
