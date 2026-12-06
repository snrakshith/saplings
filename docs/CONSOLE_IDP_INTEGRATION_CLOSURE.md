# Console integration closure plan

Baseline: dbbfcaef644e0a8c77ca187624eb28c1fac04633 (merged PR #98). Do not apply historical patches wholesale or mark tasks closed based on code presence.

| Sequence | Scope | Current disposition |
|---|---|---|
| 1 | Batch 8 infrastructure | AWS graph/UI, authenticated cursors, rollback health, declared-field drift and durable dispatch journal implemented; 11/11 isolated tests passed; runtime, browser and live acceptance pending |
| 2 | Batch 9 template/MCP | Pinned template provenance/review evidence, reviewed candidate filter, archive hash binding and MCP cancellation enhanced; 26/26 exact-source isolated cases passed; full route/browser/transport and golden-path integration pending |
| 3 | Batch 10 governed storage | Starter router, Console proxy, permission-gated upload/download/metadata/usage/delete UI and signed-fixture HTTP regression submitted; opt-in durable startup broker and bounded recovery worker wired; live broker, historical ledger migration, all-writer coverage and acceptance pending |
| 4 | Batches 18–20 distributed persistence | PostgreSQL v3 offline eight-table config rehearsal, scoped project/tenant adapter operations, session key rotation and health; active domain cutover, remaining migration, production driver selection, replica acceptance, ingress and restore pending |
| 5 | Batches 7,16–17 | Opt-in scoped managed identity/config saga, fixed inverse driver adapters, independent approval and reconcile-only recovery wired; actual broker/inverse enforcement, immutable artifact resolver, UI and live acceptance pending |
| 6 | Batches 26–30 | Initial proposal artifact linkage and history now atomic; isolated SQLite persistence boundary 4/4 passed; rollback/remediation linkage, provider preflight, discovery and plan recovery pending |
| 7 | All 45 batches | Exact-head test execution, task-by-task acceptance and tracker reconciliation |

## Initial implementation acceptance

- Existing infrastructure governance, role gates, writer fencing and deployment mutation behavior retained. Diagnostics are read-only, scoped to exact targets, with strict query shape and bounded history. Remediation returns metadata, not generated manifest. Host optional readinessTimeoutSeconds is validated by existing readinessRunner.
- Template registry uses canonical MCP preview/archives; only admins can mutate version lifecycle. Existing wizard and scaffold flows retained. Snapshot loads lazily. Draft source and usage access denied to delegates; archives are hash checked.
- Do not enable actual storage mutations until a provider implements the complete governed contract. Do not assume a generic presigned PUT or HEAD-then-delete is sufficient.
- Central MCP guard now wraps active tool execution. Local scan/quality CLI startup flags are trusted standing authorization for their exact fixed argument-free tools; custom host plugins require an explicit confirmMutation callback. Default budget is 100 operations per server instance, concurrency 2, timeout 30s. Cancellation is cooperative; providers that ignore signals may still finish. SDK and transport integration tests remain unexecuted.

## Reproduction after checkout and workspace build

```sh
pnpm install --frozen-lockfile
pnpm run build:all
pnpm --filter @saplings/console run typecheck
pnpm exec vitest run tests/console-infrastructure.test.mjs tests/console-infrastructure-batch8.test.mjs tests/console-batch-9-integration.test.mjs tests/console-governed-storage-integration.test.mjs tests/starter-governed-storage-composition.test.mjs packages/mcp/tests/regression.test.mjs
pnpm --filter @saplings/console run test:engineering:node
pnpm --filter @saplings/console run test:engineering:integration-fixtures
```

Run existing browser and focused concurrency suites separately; extend browser coverage for the new mounted views. No complete workspace or HTTP/browser runtime tests executed in the current editing environment: git ls-remote failed DNS resolution and pnpm was unavailable. No CI workflow changes or troubleshooting. No status promotions; all canonical tasks remain in their original states pending evidence.

## Second integration pass — MCP and governed storage

- Node v22.16.0: 4/4 isolated guard regressions passed using `node --experimental-strip-types --test console/fixtures/batch-9-mcp.test.mjs`. Exact Git blobs: guard `650c068e1515b22eec345021eee4ba786def513b`, fixture `995452baa3f932d180a4b240f4507f3a126b8645`. This verifies the guard itself, not the new SDK registration, CLI or transport.
- Storage route factory accepts only a trusted application-injected service. Existing local and durable Starter startup do not supply the factory, so the default route fails closed; no production adapter is activated. The signed fixture is test-only. Existing direct storage routes are unchanged and cannot be represented as governed ledger coverage.
- The Console proxy accepts the fixed storage-governance route only for admin/operator roles excluding emergency grants. Application actor permissions and exact project/tenant/environment checks remain mandatory. Action field allowlists prevent scope fields being injected. Signed URLs use no-store and are not displayed in the generic result viewer. No actual browser file transfer or provider mutation is attempted by this submission.
- UI exposes exact object key/version, metadata revision, independent deletion request IDs, explicit review, and ledger usage. Upload recovery clears the operation only on known terminal state. New signed fixture HTTP regression exercises reservation, quota, metadata CAS, versioned download and legal hold/approval/reconciliation. It is not executed here.
- Remaining gates: production provider composition and immutable create-only signing, conditional deletion with native protection, durable provider evidence, ledger migration and all-writer enforcement, recovery scheduler, native browser/HTTP and persistent store concurrency acceptance. Do not close Batch 10 tasks solely on mounted route presence.

## Third integration pass — durable governed storage composition

- Durable Starter server and worker share the new provider factory. Local startup remains disabled; the production configuration must be explicitly opted in. Missing/partial configuration or a broker that does not attest the full contract prevents enrollment. Never point this at the legacy S3 bucket or expose its namespace to legacy writers.
- First enrollment requires an empty exclusive namespace and empty governed ledger, and stores an immutable binding in the tenant transaction. Subsequent startup requires the same project, tenant, environment, broker endpoint, namespace and signed URL origins. No historical object or quota data is silently imported. Existing data migration remains outstanding; the ledger covers only the exclusive governed namespace, not the legacy storage inventory or all application writers.
- Provider transport binds every request and response to a unique request ID, scope, namespace and operation. HTTPS only, no redirects, bounded response, exact response schemas and fixed signed URL origins. Broker attestation is a declared contract, not proof of live conformance.
- Author roles gain governed usage/proposal permissions; reviewer roles gain usage/approval/execution permissions. SDK independent-actor approval and native legal hold checks remain mandatory. No broad legacy delete permission is used for governed actions.
- Recovery worker scans up to three upload and three deletion ledger rows per tick, on a minimum 60-second cadence. Tenant transactions fence settlement; durable cursor revisions prevent lost cursor updates between workers. Errors retain reservations/claims; the cursor wraps to retry. It performs only evidence inspection/reconciliation, never upload signing or new delete dispatch. Broker must explicitly authorize the internal starter-storage-recovery principal for evidence and head calls across this bound tenant, never for issuing grants or deleting objects.
- Added three focused tests for empty-namespace enrollment, configuration and response-scope rejection, signed URL origin restrictions, and bounded cursor restart/wrap and tenant isolation. Repository checkout DNS and missing pnpm prevent execution here. No live provider, build, HTTP, browser or multi-replica acceptance claimed.

### Remaining P0 gates

Implement and verify the actual storage broker service (including conditional deletion and terminal evidence semantics), prove exclusive namespace IAM, migrate existing objects through a separately reviewed reconciliation/backfill workflow, validate quota and legal-hold consistency across all writers, test database restore and multi-replica races, and complete HTTP/browser acceptance. PostgreSQL migration of the separate ConsoleStore remains pending; the Starter already uses Drizzle/PostgreSQL and this does not replace the Console domain repository.

## Fourth integration pass — distributed persistence foundation

- PostgreSQL migration v2 adds durable principal epochs, revoked-session tombstones and retention indexes without rewriting migration v1. Session renewal, rotation, cleanup and stale principal rejection use scope-scoped transactions/advisory locking. Wrong-key reads do not consume pending login state. The current PostgreSQL readiness probe checks table accessibility only; proactive ciphertext re-encryption/key retirement acceptance remains pending.
- The active browser authentication and MFA consumers now await synchronous or asynchronous session stores, and startup uses the existing shared SQLite auth limiter. PostgreSQL fixed-window rate limits isolate durations and offer a bounded cleanup API; no production PostgreSQL maintenance scheduler is selected yet. The earlier experimental raw-scope PostgreSQL rate windows are not migrated to the new duration-scoped keys; a deployment upgrade must explicitly reconcile or expire them.
- Two-instance HTTP test updated to use asynchronous SQLite adapter, pinned OIDC discovery, signed nonce-bound ID token and CSRF-protected logout. PostgreSQL contract expanded for two independent pools, callback one-time consumption, wrong-key handling, renewal, local/global revocation, concurrent rate checks and bounded cleanup. Disposable local DB runner: `templates/starter/backend/test/console-postgres.mjs`.
- Production Console startup continues to use SQLite. No claim of PostgreSQL domain parity, remote hosting or multi-replica readiness. No public bind guard removed. Full workspace build, HTTP and live PostgreSQL acceptance not run; Node 22.16.0 available, pnpm/psql absent, GitHub checkout DNS unavailable. No CI workflow changes or checklist promotions.
- [Pending metrics and acceptance register](./CONSOLE_IDP_PENDING_METRICS.md): 668 unique tasks, 232 documented closed, 415 internal pending, 21 external blocked; original internal estimate 1784 hours, not remaining effort. Includes proposed operational targets and reproducible acceptance commands.

## Fifth integration pass — migration rehearsal and key lifecycle

- Additive PostgreSQL migration v3 retains v1/v2 digests and adds configuration/discovery tables and original tenant JSON text. Offline import reads a frozen SQLite snapshot using read-only access, quick/foreign-key checks, bounded row/byte budgets, eight fixed tables and a per-table manifest. Destination must be empty, import is atomic under advisory/table locks; exact replay is read-only and changed target is rejected. Unmigrated table counts reported without row contents. Import is explicitly not cutover authorization.
- PostgreSQL repository gains scoped project and tenant paging, separate revision-fenced rename/config updates and discovery-managed rename guards. Existing SQLite routes remain authoritative. No dual writing or production driver selection. Other domains and large-database migration remain pending.
- PostgreSQL key health now verifies readable live state and reports active, predecessor and unreadable counts. Bounded key rotation uses the stored cookie digest as authenticated data, verifies all live state before rewrites and serializes against session mutations. No cookies are recovered, no ciphertext is returned. All replicas must first accept both old and new keys, then switch active key, rotate, validate zero predecessor/unreadable rows, and retire old keys only after old writers are gone and recovery policy is approved.
- Dedicated config migration CLI rehearsal and live contract tests added; expanded existing two-pool session acceptance for rotation and key retirement. No new tests executed here: Node 22.16.0 available, pnpm/psql missing, GitHub checkout DNS fails. Public hosting remains NO-GO. See [pending metrics](./CONSOLE_IDP_PENDING_METRICS.md) for exact checkpoint, commands and remaining gates.

## Sixth integration pass — GAP-05 identity and provider compensation

- Expose SDK provider operation driver API via workflows subpath, add owner-scoped workflow status and reconciliation-only forward advance using persisted or deterministic provider operation IDs. Existing generic workflow behavior retained by default.
- New fixed-target HTTPS broker adapter composes identity-create then configuration-create, with configuration-undo then identity-undo on terminal failure, stable durable claims and original operation IDs. Scope/request/operation-bound responses, pinned endpoint identity, bounded payload and no user-provided broker URL. Current approved platform digest/revision required for forward progression; reconciliation-only remains possible after draft changes. The broker must implement immutable artifact lookup, real operations, ownership and native protection; no production provider implemented or enabled.
- Durable single-case ledger; independent approval valid for 15 minutes, same owner executes each reverse step; route restricts admin/scoped operator, no emergency grant, fresh browser MFA for enterprise mutations. Startup is opt-in and disallows simultaneous legacy runtime; separate SQLite journal must be included in backup/restore. Existing legacy tracing now preserves configured and offboarding capabilities.
- Added fixture regression tests for reverse order, ambiguous evidence, independent/expired approval, project/environment/role boundaries and broker rebinding. No live provider, HTTP/browser acceptance or full workspace build run. Case handoff, stale no-dispatch abort, final outcome audit/export and full provider-specific inverse drivers remain outstanding. GAP-05 is partial, not closed. See [identity provisioning contract](./CONSOLE_IDP_IDENTITY_PROVISIONING.md) and [pending metrics](./CONSOLE_IDP_PENDING_METRICS.md).

## Seventh integration pass — atomic deployment artifact linkage and batch reconciliation

Four isolated Node 22.16.0 SQLite tests passed (4/4, zero failures) on exact infrastructure-store.ts Git blob ee925a7f7f474cb8c26cb9c0d94e5213decd5249, reconstructed locally and verified by git hash-object. ESM shim uses the deploymentKey implementation; link callback uses the real governance table schema and direct SQL, not the full governance class. Tests cover rollback after link insertion, commit and stale CAS, nonproposal/foreign scope rejection, failed update preserving prior revision and history. Full workspace/HTTP test and live provider remain unexecuted (pnpm absent, git checkout DNS failure).

Initial governed deployment proposal now uses a proposal-specific CAS repository that writes history and the immutable release link in the same SQLite transaction; rechecks published source and exact workload before commit. No network calls inside the DB transaction. Existing non-governed mode retained. IDP-09-010 remains Partial because rollback/remediation lineage and exact-head HTTP acceptance are not yet complete. No CI or canonical task changes.

[Batch-wise pending backlog](./CONSOLE_IDP_BATCH_PENDING_BACKLOG.md) derives every outstanding task from the frozen assignments and current canonical checklist, verifies all 668 unique tasks, and distinguishes 309 triage/development rows, 106 verification rows and 21 external acceptance blockers. 13 batches fully historically closed and five verification-only batches offer 54 evidence-first closure candidates.

## Batch 08 follow-up — infrastructure diagnostics and dispatch

Fresh exact-source isolated Node 22.16.0 results: 11/11 passed, 0 failed, 0 skipped, including real SQLite two-connection dispatch tests. Reconstructed source and tests locally and verified all six Git blob hashes before executing:
- AWS graph collector: `192ca1c4ca60327468c80c7e955201d635ef692b`; native test: `65f65ce018dfc71b53ddd3ed510940de58aac454` (4/4).
- Declared field diff: `18c4e682375a62f883fbadbef800d0b42029939f`; native test: `d3353c1a57961cb9ed9e443e2f9b58c1661271c9` (4/4).
- Dispatch journal: `a4bcd124ae5d8a6af0adbb64ff91599933d2a041`; native test: `4c4339321e4a67aeb1e83ed4f9f59e2425b8d938` (3/3).
Command: `node --experimental-strip-types --test console/test/batch-8-inventory-graph.test.mjs console/test/batch-8-deployment-diff.test.mjs console/test/batch-8-dispatch.test.mjs`.
The historical 15 isolated fixture cases remain historical, not rerun. Updated Vitest cases, HTTP/browser integration, full workspace build/typecheck, real AWS/Kubernetes and host worker fencing are not executed. Node available, pnpm absent, git ls-remote failed DNS. No CI or canonical task statuses changed.

Actual implementation: bounded graph API and UI with explicit workload bindings, authenticated cursors, read-only command deadlines, fail-closed readiness and rollback observation, redacted field-level drift projection, and durable single-host dispatch claim journal. [Detailed Batch 08 task-by-task evidence](../console/batches/batch-8/acceptance.md). Canonical Batch 08 remains 15 Open; full acceptance and GAP-06 rollback/remediation artifact lineage remain pending.

## Batch 09 follow-up — reviewed template identity and MCP operation budget

Fresh exact-source tests on Node v22.16.0: **26/26 passed**, zero failed or skipped (14 existing domain, 4 existing MCP guard and 8 new review/cancellation cases). Reconstructed the following six files locally and verified each against the exact Git blob before running; no workspace mocks or dependency substitution in these suites:
- `console/batch-9/core.mjs`: `e9a1c369e71529d91ef725bfbfb6a7c6da4c8f8a`.
- `console/fixtures/batch-9.test.mjs`: `a65cac5c737e7afb7fd9fbea37dec3eca84e91b0`.
- `packages/mcp/src/batch-9-guard.ts`: `2b5f9c1c083ba96df6adb4a0c6847ec503b57ad0`.
- `console/fixtures/batch-9-mcp.test.mjs`: `995452baa3f932d180a4b240f4507f3a126b8645`.
- `console/batch-9/review-evidence.mjs`: `d88604be86604382c5ba5fd768439fba4e8bc906`.
- `console/test/batch-9-reviewed-evidence.test.mjs`: `6055ad92595d708046615f67916191b423ec8d41`.

Command from repository root: `node --experimental-strip-types --test console/fixtures/batch-9.test.mjs console/fixtures/batch-9-mcp.test.mjs console/test/batch-9-reviewed-evidence.test.mjs`.

The six exact-source files are the tested boundary. Node 22.16.0 is available locally, but the repository declares a newer Node version, pnpm is unavailable, and git ls-remote fails GitHub DNS resolution. Workspace compilation, archive test against built MCP, SQLite route/lifecycle integration, HTTP, browser, and actual MCP transport cancellation remain unexecuted. No new canonical task closure or CI change claimed.

New implementation pins template/profile and exact plan/catalog/compatibility evidence, manifests' declared runtimes, and known clean checkout commit; explicit review hash/revision approval; admin-only authority retained, no mandatory second local admin. Reviewed-only candidate filter excludes legacy and unknown provenance, while existing release wizard remains unchanged. Archive digest validation, required profile packages, canonical validation messages, successor lineage and host cancellation hardening committed. [Batch 09 acceptance and per-task gaps](../console/batch-9/acceptance.md). Canonical 15 Open retained, no new closure.

## Batch 10 follow-up — storage policy and deletion claim safety

Fresh exact-source Node v22.16.0 isolated test: **5/5 passed**, 0 failed, 0 skipped. Both files reconstructed locally and checked with git hash-object before execution:
- `templates/starter/backend/src/deployment/providers/storage-policy.ts` blob `d95e961b1eeffa9f2d95a135def3b1f6adccd2d9`.
- `console/test/batch-10-storage-policy.test.mjs` blob `86d0277e52775cf48ccc26a94d703bc03176510e`.

Command: `node --experimental-strip-types --test console/test/batch-10-storage-policy.test.mjs`. The five cases cover cursor key configuration, deterministic quota fingerprint, stale policy rejection, reservation-bound signed headers, and headerless download grants. Historical 15 isolated cases are not fresh results. Expanded governance, composition and HTTP tests are committed but unexecuted; Node 22.16.0 is available, pnpm is unavailable and GitHub checkout DNS fails. No workspace build, persistent DB concurrency, browser transfer or live broker/native provider result is claimed.

Durable runtime cursor secret, persisted quota identity and transaction fence, signed grant restriction, ledger/revision integrity, exact deletion review, append-only audit, and known pre-dispatch blocked-claim settlement implemented. Native broker and migration, actual database multi-replica/hold races, browser transfer and full workspace acceptance remain pending. Existing SDK storage wildcard export verified and retained. [Batch 10 task-level evidence](../console/batch-10/ACCEPTANCE.md), [provider SOP](./CONSOLE_GOVERNED_STORAGE_BROKER.md), [batch backlog](./CONSOLE_IDP_BATCH_PENDING_BACKLOG.md). Canonical 15 Open unchanged.

## Post-merge master reconciliation — 2026-12-06

Merged main fa6ec3d8acede68d810e7fc4866900e5780cea3c; canonical statuses corrected: 232 Closed, 369 Verification pending, 29 Partial, 2 Needs enhancement, 15 Open, 21 External blocked. 35 documented further engineering, 11 assessment. 289 transitions, no new Closed claims. Original iteration counts above are historical. [Current batch backlog](./CONSOLE_IDP_BATCH_PENDING_BACKLOG.md). No runtime or CI changes.

## PR #100 development follow-up

- IDP-06-020: PR #100 implementation 6878044, 895829f, 7c2275b; scoped approved release-matching candidates, immutable template/review hash on save and current eligibility checks before start/advance. Existing unpinned application lifecycle retained; previously saved legacy pins must be reviewed and saved in draft. Three isolated Node 22.16.0 cases passed using exact wizard-binding and review-evidence blobs 84a07c191e553361abffca06a271fb39edc57a54 and d88604be86604382c5ba5fd768439fba4e8bc906 with exact untrustedPreview function copied into a minimal module. Integrated SQLite/HTTP/browser and migration acceptance pending.
- IDP-10-033: PR #100 implementation d250ecb and test 15b1f07; signed finding-specific remediation proof restored, binds scan digests and proof epoch, rejects pre-scan assertion and downgrade, preserves unsigned unverified evidence and independent finding status. Native attestation regression expanded but not executed; integrated acceptance pending.

Current canonical queues: 232 Closed, 387 Verification pending, 15 Partial, 2 Needs enhancement, 11 Open (all assessment), 21 External blocked. Development queue 17 (5 P0, 12 P1). No full workspace execution; no CI changes. Remaining provider and integration work stays open.

## PR #100 — Batch 09/10 follow-up

- IDP-06-022: PR #100 d16fa93: stable Node/pnpm and catalog package range checks in active template workspace; undeclared and unsupported syntax reported explicitly. 15 isolated logic assertions across compatibility and capability cases passed using the serialized function definitions. Full workspace/browser, generated profile build and general semver acceptance pending.
- IDP-06-023: PR #100 d16fa93: active template workspace projects required, optional and development packages from exact generated manifests for selected profile/foundation/references; existing selectors preserved. Isolated manifest classification assertion passed; browser and generated category acceptance pending.
- IDP-06-036: PR #100 a79c190: opt-in trusted host child-process runner wired to scan, quality and plugin tools; cancellation/deadline kills child and retains concurrency until close. Four exact-source isolated Node 22.16.0 tests passed after transpilation. Real MCP transport cancellation, per-request/session budget semantics and remote/descendant side-effect fencing remain.
- IDP-12-067: PR #100 13bb284, c02c8f9, 46ae2cb: host-only quota migration for existing digest-bound ledgers; persisted independent review, ledger and pending-work checks, CAS and audit. Composition tests committed, not executed. Historical backfill, maintenance-host wiring, all-writer/native enforcement and persistent-store acceptance remain.
- IDP-12-068: PR #100 7350811: transactional pending upload/delete projections, bounded prioritized recovery with deduplication and legacy revisit/backfill lanes. Composition regression committed, not executed. Native terminal evidence, persistent-store concurrency/restart and scale acceptance remain.

Reproduce after workspace build: `node --test console/test/batch-9-compatibility-matrix.test.mjs console/fixtures/batch-9-isolated-host.test.mjs`; `pnpm exec vitest run tests/starter-storage-quota-migration.test.mjs tests/starter-governed-storage-composition.test.mjs`. No native provider or full workspace result claimed.

## PR #100 — native broker and MCP v2 cancellation

- IDP-06-036: PR #100 707a66c: corrected MCP SDK v2 context.mcpReq.signal propagation; per-call dispatch/deadline and server-instance operation/concurrency budget; POSIX process-group cancellation plus invocation ID/deadline for trusted isolated host adapters. In-memory transport and actual stdio regressions committed, not run. Local cancellation code submitted; remote provider side-effect idempotency/fencing and actual SDK transport acceptance remain provider/integration gates.
- IDP-12-063: PR #100 cc274fa, 0df26cb: real SQLite native broker with authenticated scoped control, signed expiring create-only PUT, exact byte and declared MIME checks, native actor/domain ACL, replay protection and durable grants; exact-source native tests 7/7 passed including real loopback HTTP. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-064: PR #100 cc274fa, 0df26cb: native version-specific short-lived GET capability, scoped actor/domain ACL, immutable version and content hash check, no application credentials on transfer. Exact-source native tests 7/7 passed. Full Starter/browser/TLS and separate AWS S3 acceptance pending.
- IDP-12-066: PR #100 9716c98, 0df26cb: native tenant/domain accounting, frozen actual-byte verified inventory, bounded historical import and independently reviewed transactional SDK ledger adoption preserving metadata/history. Native suite 7/7 and adapted isolated migration suite 2/2 passed. Remaining development: actual legacy S3 inventory extraction and complete writer cutover/parity outside the dedicated broker namespace; production durable ledger and integration acceptance pending.
- IDP-12-067: PR #100 cc274fa, 9716c98, 0df26cb: native quota checks serialize reservations and actual writes, frozen native quota migration and existing independent SDK quota approval share digest; native tests 7/7 and adapted isolated migration tests 2/2 passed. Remaining development: enforce all legacy writer paths/cutover outside the exclusive broker namespace and production provider-specific policy migration wiring; durable app-store multi-replica acceptance pending.
- IDP-12-068: PR #100 cc274fa, 0df26cb: native durable upload completion and expiry tombstones fence late grants, terminal evidence supports existing transactional pending-work recovery. Native tests 7/7 passed including reopen, expiry and independent DB handles. Starter recovery integration, DB scale and separate AWS provider acceptance pending.
- IDP-12-072: PR #100 cc274fa, 0df26cb: native conditional delete executes exact current version, native hold and retention checks atomically with durable operation receipt; pre-dispatch receipt fence denies later execution. Native tests 7/7 passed including holds, drift and replay. Full SDK durable DB/HTTP, cloud-native hold and provider acceptance pending.
- IDP-12-073: PR #100 cc274fa, 0df26cb: exact operation/key/version terminal deletion receipts persist across restart and commit atomically with deletion; unknown absence stays pending, recovery can fence an unissued operation. Native tests 7/7 passed. Full SDK recovery/fault acceptance and separate AWS S3 provider receipts pending.

Reproduce native tests with `node --test console/storage-broker/native-broker.test.mjs`; after workspace build run `pnpm exec vitest run tests/starter-native-inventory-migration.test.mjs tests/starter-native-storage-broker.test.mjs packages/mcp/tests/cancellation-transport.test.mjs`. Only native standalone and adapted migration suites executed. No production or cloud-native provider acceptance.

### Legacy S3 extraction and one-way writer cutover (current)

- IDP-12-066: PR #100 50a6115, 7a5a5a3, 4480c93, 446cedc: bounded tenant-scoped legacy S3 extraction uses current inventory, expected bucket owner, ETag/version checks, actual byte hashes, legal hold/retention, stable native version aliases and preserved actor ownership. Independently approved persisted manifest staging is wired to frozen native import; prior reviewed SDK ledger adoption remains mandatory. Source extraction/import and native owner regression tests submitted, not executed. Live IAM freeze, source-specific compatibility, archive retention, persistent-store parity and integrated acceptance remain.
- IDP-12-067: PR #100 80ddf0f, 50a6115: mutually exclusive legacy S3/governed startup settings, durable one-way binding, transaction-fenced legacy CRUD and guarded signing, disabled direct SDK fallback. Existing reviewed native/SDK quota migration and native reservation enforcement retained. Four isolated Node v22.16.0 tests passed against exact storage-cutover.ts blob 7624be8e4649b19750da981adbf73df82f5ea9d3 using a serial transaction fixture. Workspace composition tests submitted, not run; old binaries, external IAM writers and grants must be revoked at cutover. Multi-replica database, real AWS and production acceptance pending.

Current development: 23 tasks (10 P0, 13 P1). Batch 09 and Batch 10: each 15 verification, 0 development, 0 Closed. Implementation queue exhausted for the bounded reference scope, not deployment readiness. No new Closed claims. No production AWS migration, full workspace or integrated browser/transport result.

Reproduce after workspace build: `pnpm exec vitest run tests/starter-storage-cutover.test.mjs tests/starter-legacy-s3-migration.test.mjs tests/starter-native-inventory-migration.test.mjs tests/starter-native-storage-broker.test.mjs`; `node --test console/storage-broker/native-broker.test.mjs`. No new full workspace or actual AWS tests executed.

### Batches 15–20 follow-up (current)

- IDP-03-034: PR #100 b6971ce: trusted HTTPS scope-bound runtime inspection reads the actual Starter Kingsman IdentityPlatform realm and allowlisted client metadata; verifies configured realm, exact target, request ID and bounded response. Console GET route and workspace wired; no mutation, client secret or draft-as-live status. New regression submitted; HTTP/browser and real deployment acceptance pending.
- IDP-03-036: PR #100 ab2141d, b6971ce: canonical validateRedirectUris shared by realm config and scoped Console dry-run form/route; strict array, URL, wildcard, credential, fragment, duplicate and whitespace checks. No runtime registration performed. New regression submitted; integrated browser and role/scope tests pending.
- IDP-03-042: PR #100 b6971ce: actual Starter Harbor Gateway onEvent collects bounded redacted 60-minute service/route metrics tied to loaded config digest and running instance; scoped authenticated inspection and Console display wired. Per-instance volatile metrics, not a cluster aggregator or policy activation. New regression submitted; HTTP and deployed gateway acceptance pending.
- IDP-04-019: PR #100 ab2141d: canonical Kingsman already implements used-token replay family/session revocation; new issuance transaction rechecks live account/session, family revocation and expiry before persisting replacement, and disabled refresh grants reject renewal. Existing encrypted Console browser state retained. New regression submitted; integrated provider/session and external IdP replay acceptance pending.
- IDP-05-010: PR #100 1515799: typed async PlatformRepository boundary and PostgreSQL implementation for platform read/save/review/promotion submitted. Active Console routes remain on synchronous SQLite ConsoleStore; full repository contract adoption and single-source runtime cutover remain development.
- IDP-05-011: PR #100 1515799: added PostgreSQL platform draft CAS, independent review, cross-environment promotion lineage and tenant-row locking, with disposable two-pool contract runner. Not selected in active runtime. Remaining domain migration, runtime driver, transactional grant/release/other service parity and production validation remain.
- IDP-05-044: PR #100 1515799: private chart enforces single-replica minAvailable=1 and at least 60 seconds termination grace for existing 45-second shutdown deadline. Multi-replica durable runtime and failover acceptance still blocked; no public ingress or HA claim.

Current development: 19 tasks (7 P0, 12 P1). Within Batches 15–20: 9 historical Closed, 75 Verification pending, 6 development (035, 037, 05-010, 05-011, 05-040, 05-044). No new Closed claims. No full workspace, live PostgreSQL, Helm, browser or provider acceptance executed. Public ingress and multi-replica startup remain deliberately blocked.

### Batch 15 and Batch 18 follow-up (current)

- IDP-03-035: PR #100 2dc992a, c49ec03, 3d7f3fe: canonical Kingsman persistent managed public PKCE client create/update/revoke, revision CAS, exact redirect validation, transaction-bound audit/idempotency and stale code/access/refresh token rejection; separate host-bound admin credential, scoped Console API, MFA for SSO mutation and UI. Bootstrap and confidential clients remain host-managed; offline JWT-only consumers need issuer introspection or short TTL. Regression tests submitted, not executed.
- IDP-03-037: PR #100 2dc992a, c49ec03, 3d7f3fe: canonical realm organization ordinary-member add/remove with revision fencing, protected owner/privileged memberships, atomic session revocation and pending invitation cleanup, audit/retry receipt, trusted scoped admin transport and UI. Existing realm users only; organizations must be enabled. Regression tests submitted; live provider/HTTP/browser acceptance pending.
- IDP-05-010: PR #100 fbb8d8b, 3d7f3fe: active project, tenant, setup and platform API routes now depend on backend-neutral DraftRepository with SQLite adapter and matching PostgreSQL implementation; tracked async request drain. Remaining domains (grant/emergency authorization, release/catalog, audit, infrastructure and other services) still use SQLite. Full shared runtime contract adoption remains Partial.
- IDP-05-011: PR #100 fbb8d8b, 5969978, 3d7f3fe: PostgreSQL draft CRUD/setup CAS/approval/promotion repository; schema v4 preserves prior migration SQL, reviewed offline grant/emergency/release/source/event migration with exact history reconciliation and config-digest binding. Legacy emergency grants fail closed in generic PG lookup. Two-pool and migration contract runners added, not executed. Actual PostgreSQL driver selection, emergency/release safety parity, remaining domain migration and single-source runtime cutover remain Partial.

Current development: 17 tasks (5 P0, 12 P1). Batch 15: 15 Verification pending, 0 development; Batch 18: 1 historical Closed, 12 Verification pending, 2 Partial. No new formally Closed tasks. Full workspace, PostgreSQL, HTTP/browser and provider acceptance not executed. Public ingress and multi-replica startup remain blocked.
