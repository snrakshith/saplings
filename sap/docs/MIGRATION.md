# SAP engineering closure

SAP is greenfield; there is no requirement to preserve old URLs, internal import paths, database schemas, or API compatibility. Preserve the original applications, not their deployment architecture. Reimplement their functional behavior with native modules.

## Batch 01 — Source preservation and greenfield boundaries

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| SAP-01-01 | Seven products inventoried; Atlas excluded | Complete |
| SAP-01-02 | Original Git tree and historical copy hashes recorded | Complete |
| SAP-01-03 | All original root paths unchanged | Complete |
| SAP-01-04 | No duplicate reference tree in active SAP checkout | Complete |
| SAP-01-05 | UI and API module metadata independent of legacy paths | Complete |
| SAP-01-06 | Repository boundary verification command and runtime guard tests added | Complete (implementation) |

Source baseline: [source-baseline.json](source-baseline.json). The initial copy remains in commit `034ee885096c0cca4bdf1be54424ade74e3a4c15` and all original applications remain in their original directories. The source inventory counts tracked blobs; Kingsman excludes nested Pigeon to avoid double counting. Historical code does not participate in SAP builds.

## Engineering batches

| Batch | Scope | Status | Remaining work |
| --- | --- | --- | --- |
| 01 | Source preservation and boundaries | Complete | Source-preservation checks passed in SAP qualification |
| 02 | Unified React UI | Complete | Typecheck, build and three browser tests passed against reviewed lockfile |
| 03 | Express and MongoDB | Complete | Reviewed lockfile committed; unit/HTTP/Mongo tests and dependency audit passed |
| 04 | Identity, RBAC, tenancy | Implementation complete; external qualification pending | Live OIDC provider registration and credentialed browser verification; repository-wide SAST recheck |
| 05 | Siza | Native closure priorities addressed; original parity partial | Ten remaining priority areas now have implementations. Original advanced-domain parity, infrastructure qualification and repository-wide gates remain open; see Batch 05 closure matrix |
| 06 | Podium | Partial | Project APIs, delivery workers, storage, templates, provisioning |
| 07 | Harbor | Partial | Gateway routing, admin, metrics, policy and authorization |
| 08 | Kingsman | Partial | Mongo-backed identity and policy, enforcement across modules |
| 09 | Pigeon | Partial | Templates, channels, delivery, outbox, provider semantics |
| 10 | Pulse | Partial | Analytics, flags, experiments, errors, project credentials, SDK |
| 11 | Kubera | Partial | Billing, payments, integer money, ledger, webhook idempotency, jobs |
| 12 | Shared services and reuse | Planned | Identify common contracts and eliminate duplicate functionality |
| 13 | MongoDB integrity | Planned | Native schema/index design, transaction boundaries, test fixtures; no live data cutover |
| 14 | End-to-end functional parity | Planned | Inventory and map capabilities; contract, browser and concurrency tests |
| 15 | Production readiness | Planned | Security, CI, observability, deployment and operational checks |

Functional parity refers to behavior, not legacy route/schema compatibility. The preview is not production-ready. No live migration or deployment is authorized. Existing CI gates are unchanged; a standalone SAP qualification workflow is added as the sole infrastructure exception to the SAP-only boundary. Qualification remains separate from implementation.

## Batch 02 — Native React foundation

| ID | Item | Implementation |
| --- | --- | --- |
| SAP-02-01 | Strict TypeScript entry point and persistent layout | Implemented |
| SAP-02-02 | Seven native deep-link routes, active navigation and overview | Implemented |
| SAP-02-03 | Shared responsive styling, accessible controls, panels and errors | Implemented |
| SAP-02-04 | Memory-only operator session and typed cancellable API client | Implemented |
| SAP-02-05 | Separate native Siza/Pulse screens; truthful planned states | Implemented |
| SAP-02-06 | Lazy loading, route error boundaries and unknown-route handling | Implemented |
| SAP-02-07 | Browser tests for routing, interactions and mobile layout | Complete — passed on audited dependency set |
| SAP-02-08 | Dependency-backed typecheck and production build | Complete — passed on audited dependency set |

## Batch 03 — Native Express/MongoDB foundation

| ID | Item | Implementation |
| --- | --- | --- |
| SAP-03-01 | Typed app composition and module router registry | Implemented |
| SAP-03-02 | Shared API contracts and runtime request validation | Implemented |
| SAP-03-03 | Central Mongo connection, repository interfaces and indexes | Implemented |
| SAP-03-04 | Config version concurrency and event deduplication/conflict detection | Implemented |
| SAP-03-05 | Local-only startup, graceful shutdown, request IDs, auth, rate limiting and error handling | Implemented |
| SAP-03-06 | Health, readiness, static UI and API-not-found separation | Implemented |
| SAP-03-07 | Unit, HTTP contract and real Mongo integration tests | Passed |
| SAP-03-08 | Generated standalone dependency lockfile | Complete — generated, verified and committed |
| SAP-03-09 | Dependency-backed typecheck, HTTP/Mongo verification | Passed |

Historical Batch 03 preview used an operator token; Batch 04 replaces it with local account sessions and tenant-scoped repositories. Production remains disabled. Config bump defaults to patch; an explicitly selected minor bump now follows standard semver. Event ID reuse with changed payload is rejected. No old application or schema compatibility is needed.

### Qualification evidence (first SAP run)

GitHub Actions [49142160375](https://github.com/snrakshith/saplings/actions/runs/49142160375), commit fb81ee008f1d7f1e9219754082c4cf2ce17a43cb: source verification, TypeScript, 8 unit/HTTP tests, production build, 1 real MongoDB test and 3 Chromium tests passed. Audit failed on the MongoDB 6.x driver and React Router 6.x. Upgrade to the audit-recommended mongodb 7.10.0 and react-router-dom 7.18.7; repeat all checks on the replacement lockfile before marking the batches complete.

### Batch 02–03 closure evidence

GitHub Actions [49142402006](https://github.com/snrakshith/saplings/actions/runs/49142402006), commit b8bcde609af247c44438099e7ab77da2e2b1bf47: source verification, npm ci, strict typecheck, 8 unit/HTTP tests, build, 1 Mongo integration test, 3 Playwright browser tests, and high-severity audit passed. The run's only failed gate was the requirement for a committed lockfile. This is resolved by committing the exact artifact lockfile, Git blob b867df6af39dcbbc1af00b815a98ad465fc07c0e, SHA-256 14cd5a041f8a1657d2fd8a1eba675e706492b31546cb4e4e2251859deeba4818. The bootstrap lockfile generation is removed; future runs require the committed lockfile and use npm ci. The final commit is subject to normal CI rerun. Other repository-wide security findings remain separate from SAP foundation qualification; no existing application or security workflow is modified.

## Batch 04 — Identity, tenant boundaries and RBAC

| ID | Scope | State |
| --- | --- | --- |
| SAP-04-01 | Bootstrap tenant owner and local account credentials (scrypt) | Implemented |
| SAP-04-02 | Opaque session issuance, hashed persistence, expiry, inventory, individual revocation and logout | Implemented |
| SAP-04-03 | Owner/admin/editor/viewer permissions and member administration | Implemented |
| SAP-04-04 | Tenant-scoped config, events and Siza repositories | Implemented |
| SAP-04-05 | Shared sign-in, sign-out, password change, session settings and role-aware actions | Implemented |
| SAP-04-06 | Audit events for identity and feature mutations | Implemented — replica-set transaction wraps identity/config/Pulse/Siza mutations and audit/outbox; replica-set qualification passed |
| SAP-04-07 | External OIDC, account recovery, invitation and tenant lifecycle | Implemented — local codes, CLI provisioning/resume, owner suspension, OIDC PKCE/state/nonce and explicit issuer-subject linking; live provider verification pending |
| SAP-04-08 | Real Mongo isolation, role and session qualification | Passed local identity and injected OIDC adapter integration, including transactional rollback; live provider qualification pending |

## Batch 05 — Siza native implementation

| ID | Priority | Native implementation delivered | Qualification / residual boundary |
| --- | --- | --- | --- |
| SAP-05-R01 | Configuration | Independent environment versions, optimistic revision checks and JSON export | Local qualified; original additional configuration dimensions not claimed |
| SAP-05-R02 | DCS | Account rules, deterministic rollout, grouped AND/OR predicates, expiring/revocable environment SDK keys and typed server client | Local qualified; full original provider SDK/transport behavior not claimed |
| SAP-05-R03 | CMS | Structured editor, revision snapshots, Vaulta-backed image registration, public rendering and HTML export | Local qualified; advanced original editing and asset types remain outside bounded implementation |
| SAP-05-R04 | Forma | Conditional fields, server-side answer validation, paginated CSV and persisted-response CRM/support conversion with affirmative marketing consent | Local qualified; external integrations and original branching variants remain unverified |
| SAP-05-R05 | LMS | Chapters/sections, cohorts, attendance, question bank, assessments, certificates and TaskMaster assignments, HR identity-linked enrollment and certificate sync | Local qualified; external learning providers and advanced original workflows remain unverified |
| SAP-05-R06 | TaskMaster | Assignments, board, favorites, duplication, revision-bound scheduled reminders and recipient inbox | Local qualified; external reminder channels remain a separate integration |
| SAP-05-R07 | Vaulta | 8 MiB files, chunk uploads, 64 MiB committed tenant quota, 1,000 items, bounded recursive copy/move/trash/restore/purge, private sharing and expiring public links | Local qualified; distributed object storage, arbitrary-size files and production quotas remain; recursive copy qualification pending |
| SAP-05-R08 | Content Studio | Shared image assets, review/publication, revision-fenced persisted schedule and local delivery | Local qualified; external distribution and rich editor parity remain |
| SAP-05-R09 | Web Builder | Multi-page immutable HTML snapshots, local hosting, version history, rollback and unpublish | Local qualified; cloud deployment, custom domains and advanced component/layout parity remain |
| SAP-05-R10 | Business Suite | 105 resource definitions, 23 capabilities, role/record/tenant checks, workforce schedule/leave/time-entry guards, presales handoff, coverage/leave reports, ticket messages/tags/escalation, elapsed-time SLA clocks, guarded assignment and merge, Vaulta attachment links and staff-recorded feedback, consent-aware CRM, CMS/knowledge and HR/LMS bridges, payroll preview | Local qualified for exercised scenarios; **partial** for complete original support portal, configurable calendar, queue capacity/advanced routing, independent attachment uploads/customer CSAT, advanced domain-specific workflows, campaign attribution and tailored UIs |

All ten previously identified priority areas have native code. These are bounded local implementations, not an assertion of feature-for-feature parity with every original Siza route, screen and provider. The production deployment boundary remains closed. Do not mark Batch 05 complete on the basis of generic resource counts or passing local tests alone.

Every new feature uses typed validation, tenant-scoped persistence, editable records with state-dependent restrictions, explicit state transitions and optimistic revision checks. These are real initial workflows, not full original feature parity. No original data is migrated. New tenant-scoped collections deliberately do not import the previous development preview records. Audit/outbox share MongoDB transactions with HTTP mutations. Form submission and learning progress write a publication interaction fence in the same transaction; responses reference immutable revision snapshots. Keep production disabled. Full closure requires these gaps and external OIDC to be resolved and tests to pass.

Batch 04 evidence: [49144039418](https://github.com/snrakshith/saplings/actions/runs/49144039418) passed replica-set Mongo transactions, invitation/recovery, tenant isolation, rollback and browser checks. OIDC uses openid-client with PKCE, nonce, browser-bound state, signature verification and explicit prelinked subject; no email auto-link. Local integration uses an injected provider; live provider registration is not configured. Production remains disabled.

OIDC candidate [49144245688](https://github.com/snrakshith/saplings/actions/runs/49144245688) passed 11 unit/HTTP, 4 Mongo integration, 4 browser checks and audit (zero vulnerabilities); only the reviewed lockfile gate failed. The generated lockfile is now committed, Git blob 2586661246cc9ae0f0036c2af2c53daa20bd68ff; CI uses frozen npm ci again. New Siza functionality needs its own qualification run.

Vaulta and Business Suite now have separate native workspaces. The Business Suite catalog is based on the original 105-resource registry (23 capabilities), with explicit native schema definitions, tenant and record ownership, per-capability grants and extra private-HR grant. This is broad resource-management coverage, not evidence that all original domain-specific workflow guards or actions are implemented. Financial data is local bookkeeping; campaign measurement is explicitly a mock provider, no live spend. Vaulta originally used 128 KiB payloads and read-only member sharing. The later closure iteration implements bounded 8 MiB chunk uploads, recursive move/trash/restore/purge, quota accounting and revocable public download links; see the current matrix. Additional Mongo integration tests are included.

### Latest qualification and remaining gates

- [49144675229](https://github.com/snrakshith/saplings/actions/runs/49144675229): OIDC committed lockfile, publishing and learning passed.
- [49145286258](https://github.com/snrakshith/saplings/actions/runs/49145286258): Vaulta and Business Suite passed 12 unit/HTTP, 7 real Mongo and 4 Chromium tests; dependency audit passed.
- [49145819986](https://github.com/snrakshith/saplings/actions/runs/49145819986): 14 unit/HTTP, 7 real Mongo and 6 Chromium tests passed, typecheck/build, baseline preservation and dependency audit passed.
- [49146011801](https://github.com/snrakshith/saplings/actions/runs/49146011801): SAP qualification passed after token/selector security hardening. Opaque token derivation uses a new version; existing local sessions, pending invitations/recovery and OIDC challenges must be reissued. Password hashes are unchanged. Broader SAST verification is separate.

Targeting/export qualification passed in run 49146308385. No Batch 06 work has started. Batch 04's eight engineering checklist items have implementations and local qualification; live SSO remains an external gate, not a proven integration. Batch 05 remains partial for full original-domain parity, although all ten remaining priority areas now have native implementations. Keep original apps and required security checks unchanged. Do not mark a mock campaign provider, local-only storage, generic resource registry or bounded report as equivalent to every original workflow.

### Batch 05 closure iteration evidence

- [49147351931](https://github.com/snrakshith/saplings/actions/runs/49147351931): environment configuration, conditional forms and scheduled work passed.
- [49147573161](https://github.com/snrakshith/saplings/actions/runs/49147573161): bounded chunk upload, recursive folder lifecycle and public sharing passed.
- [49147806092](https://github.com/snrakshith/saplings/actions/runs/49147806092): workforce guards, SDK credentials and segment targeting passed.
- [49147992493](https://github.com/snrakshith/saplings/actions/runs/49147992493): shared assets and versioned local hosting passed.
- [49148120900](https://github.com/snrakshith/saplings/actions/runs/49148120900): LMS administration passed.
- [49148260438](https://github.com/snrakshith/saplings/actions/runs/49148260438): internal integrations and response pagination passed.
- [49148456978](https://github.com/snrakshith/saplings/actions/runs/49148456978): 17 unit/HTTP, 15 real MongoDB integration, 6 Chromium tests passed; source preservation, typecheck, build and dependency audit passed.
- [49148646052](https://github.com/snrakshith/saplings/actions/runs/49148646052), implementation commit `c407cf94d79c7a26587a3c1c0553087f0a56b34b`: all substantive stages including source preservation, frozen install, typecheck, unit/HTTP tests, build, real Mongo integration, Chromium and dependency audit passed. Workflow completion and broader repository gates must be checked on the actual final PR head.

### Engineering decisions and limits

- Local storage is intentionally bounded; unfinished uploads expire after an hour. Committed quota includes trash; permanent purge requires confirmation. Public share links grant single-file read access until expiry or revocation. No cloud storage or external provider is enabled.
- Image assets are immutable registered snapshots (PNG/JPEG, 128 KiB each). Deployed sites embed public asset snapshots; removing a library asset does not erase existing immutable site deployments. Unpublish or replace the affected site. Local site deployment does not provision a public cloud host.
- Scheduler uses revision checks, tenant/member authorization and Mongo transactions, with local inbox delivery. Invalidated jobs become stale; this is not an external notification provider.
- Integrations are explicit local transactional operations. Marketing consent is bound to the stored form revision. HR training completion requires a matching certificate. Payroll is preview-only; no financial transfer or external request is performed.
- Remaining original support portal, advanced queue/routing automation, business-hour calendar, independent attachment uploads/customer CSAT, and advanced application-specific UX must be implemented and qualified before claiming complete original parity. Repository-wide CI and DevSecOps remain merge gates. No original application, existing security workflow, or Batch 06 implementation is modified by this iteration.

### Batch 05 — Support closure increment (qualification pending)

- New ticket SLA metadata is initialized transactionally; existing preview tickets initialize from their last update, not a reconstructed creation history. Fixed elapsed-time priority targets, pause/resume, response and resolution tracking, deadline tightening and resolution guards are wired into the generic ticket lifecycle. Replies while paused require resume. Tenant-configurable policies, timezone/business calendars and SLA reporting remain open.
- Admin assignment requires an active member with ticket write access and a matching revision. Merge is admin-only, same customer and owner, non-chaining and replay-safe. Source is closed and linked, with its conversation retained separately; no ownership expansion. Queue configuration, queue membership and routing remain open.
- Staff can attach existing Vaulta files (20 links per ticket); downloads require BOTH ticket and Vaulta authorization. This is a link, not an independent immutable upload. Staff-recorded 1–5 feedback on a resolved/closed ticket is not customer-authenticated CSAT. Customer portal and customer-side intake remain open.
- Dedicated ticket controls added to the existing Business Suite UI. Mongo integration regression covers pause guard/rollback, resume, cross-tenant denial, merge/replay, attachment authorization and rating restrictions. Assignment browser/API coverage, full integration execution and repository-wide gates still need qualification. No Batch 06 or original application changes.

### Batch 05 — Vaulta recursive copy increment (qualification pending)

Folder copy now traverses at most 500 descendants, excludes trash, enforces owner consistency and checks the entire destination against tenant item/byte quotas before writing. Each copied row has a new ID and caller ownership; no private/public shares or stars are inherited. Existing file-copy API and audit transaction are reused. Name conflicts roll back the entire transaction. UI exposes recursive folder copy and Mongo tests exercise nested bytes, trash exclusion, authorization, quota accounting and rollback. Distributed object storage remains open.

### Batch 05 — Native queues and routing (qualification pending)

Tenant admins create queues and manage active eligible members; priority rules route new tickets. Ticket reads/writes are scoped to owner, queue membership plus CareOS grant, or tenant admin. Membership changes update the materialized ticket access list transactionally (bounded at 5,000 tickets per queue); access is revoked for removed members unless they independently own the ticket. Explicit move/assignment requires current revision; merge requires the same queue and rejects chain/move expansion. Queue UI and real Mongo isolation/routing/revocation/assignment regression added. Queue capacity, round-robin, customer portal and business-calendar policies are still outside this increment. Qualification is not yet claimed.

### Batch 05 — Source-reuse closure increment (qualification pending)

- Copied original Siza closure rules and type declarations unchanged from `apps/siza/server/src/closure-rules.cjs` (blob c95ea34c978dea6cff47ba5b5f6bbe01f12c0ffe) and `closure-rules.d.cts` (blob bea361e22f6e7c45c3bb0b7126327db91178d8f8). Native Mongo ticket creation snapshots tenant-admin configured priority targets and timezone/weekday/holiday calendars; pause/resume uses the original working-time functions. Existing tickets retain their policy; legacy elapsed-time tickets remain supported. Original tag normalization is reused.
- Adapted Forma source rules for email/number/date, numeric bounds, placeholders, availability windows and authenticated single-response enforcement; existing ordered answer contract retained. Public and authenticated submissions share server validation. Window/single-response fields remain configurable through the existing JSON editor.
- CMS, Content Studio and Web Builder share code/divider blocks and move/duplicate controls; static HTML output escapes user content. These are incremental source-aligned editing capabilities, not a claim of advanced original layout or rich editor parity.
- Source reuse does not introduce another runtime, PostgreSQL, or original path dependency. Full original customer portal, independent attachments, distributed object storage, complete advanced CMS/Builder/LMS/Business Suite/provider parity and final qualification remain open.

### Batch 05 — Direct source transfer (user-directed)

Copied 310 source files (152 UI source/assets, 150 server source/tests within domains, 8 shared server tests) from original Siza into `sap/ports/siza/` using original Git blob IDs, with exact per-file provenance in [siza-source-import.json](siza-source-import.json). All original apps and currently active SAP code are retained. This transfer replaces reconstructing missing code from scratch with a source-first migration. Unadapted code is staged outside the active TypeScript/Vite/runtime roots; old SQL persistence, auth, dependencies and entry points are not wired into SAP. No standalone manifests/locks, environment/deployment config or stored user uploads copied. Copy completion is distinct from native integration completion. The single runtime and existing security gates remain unchanged. The original source-derived calendar tests are also wired into SAP's active unit tests. Batch 05 remains partial until staged functionality is adapted and qualified.

### Batches 06–11 — Direct source transfer of all remaining platforms

Source-first transfer from original Git blobs at 8e8ed5b3e355fe036df0472901a62a0ab2643c65. Original code and current native SAP runtime retained. Podium templates are inert source payloads (including scaffold manifests); no separate runtime workspaces enabled. Exclude stored runtime data, credentials/environment files, standalone deployment settings and root package/lock files. Preserve source documentation including Kubera PDFs by blob copy.

| Product | Files | Categories |
| --- | ---: | --- |
| podium | 1056 | docs: 38, runtime: 3, shared: 23, server: 269, ui: 198, templates: 316, tests: 185, tools: 24 |
| harbor | 110 | docs: 9, ui: 41, server: 60 |
| kingsman | 28 | docs: 5, server: 9, ui: 14 |
| pigeon | 13 | docs: 7, server: 3, ui: 2, shared: 1 |
| pulse | 11 | docs: 3, server: 3, ui: 2, shared: 3 |
| kubera | 22 | docs: 14, ui: 2, server: 2, shared: 4 |

Total 1240 files across six products. Per-product manifests in `sap/docs/*-source-import.json`. Transfer is not feature parity; active runtime integration requires shared identity, tenant-scoped Mongo persistence, native Express routes and unified React navigation. Atlas remains excluded. No batch promoted to implemented from source transfer alone.

### Native integration following platform source transfer

- Pulse: exact original shared flag/evaluation engine (blob a3c9c53ad375bc29116a6f7dd6da5dbd78b70d11) adopted in `sap/shared/pulse.ts`; validated flag definitions, tenant/project/environment scoped Mongo storage, optimistic versioning, existing shared identity/audit, native list/save/evaluate routes and React workspace. Existing event routes unchanged. Experiment lifecycle, analytics and external SDK ingestion remain separate.
- Podium: original provisioning contracts (blob 37af2b415793f80a0da0835fbf74050e8350a7b4) copied into active shared code; native authenticated catalog and React view expose original categories. No live provisioning or template generation claimed.
- Kingsman: existing native identity/member/session/audit/OIDC-link administration surfaced in product navigation without a second identity store. Original realms/groups parity remains open.
- Harbor, Pigeon and Kubera: source transfer verified; runtime adapters not yet wired. No live gateway, delivery provider or payment execution enabled.
- Qualification pending for this increment.

### Native foundation wiring — Harbor, Pigeon, Kubera

- Harbor: original Project model fields and active/inactive state adapted to tenant-scoped Mongo projects, unique names, revision-checked changes, admin-only routes and React list/create/update. Route graph, policies, proxy and live gateway remain unintegrated.
- Pigeon: source notification template key/channel/subject/body adapted to Mongo with unique key/channel and optimistic revision. Admin-only list/save/preview supports a deliberately restricted simple plain-text interpolation subset of original Handlebars; no provider execution, credential storage or message sending. Services and delivery outbox still open.
- Kubera: original product schema/validation adapted to Mongo with bounded integer minor units, uppercase currency, admin-only list/create and audit. Checkout, settlement, invoices, ledger, entitlements and subscriptions still open.
- All seven product navigation entries now have native screens. This is foundation functionality, not full platform parity or permission to run original entry points. All source port manifests remain unchanged.

## Unified folder consolidation (new eight-batch execution plan)

All 1550 imported source records are mapped to canonical destinations under UI, server, shared, templates, tests, scripts and docs. Four exact source records refer to already-adopted native code instead of duplicate copies. The top-level ports directory is removed; original source inputs remain under explicit _source boundaries until adapted. Prior batch numbers in this historical tracker remain unchanged. Use [SAP-CONSOLIDATION-PROPOSAL.md](SAP-CONSOLIDATION-PROPOSAL.md) and [SAP-CONSOLIDATION-TRACKER.md](SAP-CONSOLIDATION-TRACKER.md) as the new execution plan and current progress tracker. Source integrity is not functional parity. Latest SAP qualification before relocation: [49200188993](https://github.com/snrakshith/saplings/actions/runs/49200188993), passed. Repository-wide CI and DevSecOps remain blocked by secret scanning and SAST findings; gates not weakened.
