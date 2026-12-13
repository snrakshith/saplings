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
| 05 | Siza | Partial | All nine workspaces have native operations; remaining domain-specific parity and infrastructure dependencies are listed below |
| 06 | Podium | Planned | Project APIs, delivery workers, storage, templates, provisioning |
| 07 | Harbor | Planned | Gateway routing, admin, metrics, policy and authorization |
| 08 | Kingsman | Planned | Mongo-backed identity and policy, enforcement across modules |
| 09 | Pigeon | Planned | Templates, channels, delivery, outbox, provider semantics |
| 10 | Pulse | Partial | Analytics, flags, experiments, errors, project credentials, SDK |
| 11 | Kubera | Planned | Billing, payments, integer money, ledger, webhook idempotency, jobs |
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

| Feature | Initial working scope | Remaining original capability parity |
| --- | --- | --- |
| Configuration | Version create/list/latest/history, expected-revision guard, displayed JSON export | Environment-specific configuration and targeting beyond DCS |
| DCS | Flag create/list/enable/disable, account overrides, stable percentage rollout and ordered attribute rules (eq/neq/in) | Full original SDK/provider behavior and complex segment expressions |
| CMS | Document drafts, publishing, archiving, revision history, structured block editor, public rendering and HTML export | Asset library and advanced original editor behavior |
| Forma | Structured questions and six field types, revision-bound public submission, response analytics, bounded CSV export | Integrations, conditional form logic and unbounded/paginated exports |
| LMS | Course lessons, publishing, enrollment approvals, assessments, grading, certificates, reporting | Cohorts, chapters/sections, attendance, question banks and external assignments |
| TaskMaster | Tasks, states, revisions, comments, due/priority fields, member assignment, board summary, per-user favorites, duplication | Scheduled reminder delivery and advanced original workflows |
| Vaulta | Native binary files (128 KiB), folders, owner access, member sharing, search, stars, copy/move/rename, trash/restore | Large object storage, recursive folder operations, public sharing and quotas |
| Content Studio | Article draft/review/publish, revision history, structured blocks and public HTML export | Assets, scheduled publication and advanced editor behavior |
| Web Builder | Structured page blocks, visual editing/preview, history and public HTML export | Project-level hosting/deployment, advanced layout/components |
| Business Suite | 105 resource definitions across 23 capabilities, domain grants, owner scoping, validated references, create/edit/lifecycle/search/report/export, CRM conversion/forecast and simulated ad budgets | Full original domain-specific guards/actions, integrations and tailored screens |

Every new feature uses typed validation, tenant-scoped persistence, editable records with state-dependent restrictions, explicit state transitions and optimistic revision checks. These are real initial workflows, not full original feature parity. No original data is migrated. New tenant-scoped collections deliberately do not import the previous development preview records. Audit/outbox share MongoDB transactions with HTTP mutations. Form submission and learning progress write a publication interaction fence in the same transaction; responses reference immutable revision snapshots. Keep production disabled. Full closure requires these gaps and external OIDC to be resolved and tests to pass.

Batch 04 evidence: [49144039418](https://github.com/snrakshith/saplings/actions/runs/49144039418) passed replica-set Mongo transactions, invitation/recovery, tenant isolation, rollback and browser checks. OIDC uses openid-client with PKCE, nonce, browser-bound state, signature verification and explicit prelinked subject; no email auto-link. Local integration uses an injected provider; live provider registration is not configured. Production remains disabled.

OIDC candidate [49144245688](https://github.com/snrakshith/saplings/actions/runs/49144245688) passed 11 unit/HTTP, 4 Mongo integration, 4 browser checks and audit (zero vulnerabilities); only the reviewed lockfile gate failed. The generated lockfile is now committed, Git blob 2586661246cc9ae0f0036c2af2c53daa20bd68ff; CI uses frozen npm ci again. New Siza functionality needs its own qualification run.

Vaulta and Business Suite now have separate native workspaces. The Business Suite catalog is based on the original 105-resource registry (23 capabilities), with explicit native schema definitions, tenant and record ownership, per-capability grants and extra private-HR grant. This is broad resource-management coverage, not evidence that all original domain-specific workflow guards or actions are implemented. Financial data is local bookkeeping; campaign measurement is explicitly a mock provider, no live spend. Vaulta uses bounded MongoDB binary payloads and read-only member sharing; large files, recursive trees and externally accessible links are not implemented. Additional Mongo integration tests are included.

### Latest qualification and remaining gates

- [49144675229](https://github.com/snrakshith/saplings/actions/runs/49144675229): OIDC committed lockfile, publishing and learning passed.
- [49145286258](https://github.com/snrakshith/saplings/actions/runs/49145286258): Vaulta and Business Suite passed 12 unit/HTTP, 7 real Mongo and 4 Chromium tests; dependency audit passed.
- [49145819986](https://github.com/snrakshith/saplings/actions/runs/49145819986): 14 unit/HTTP, 7 real Mongo and 6 Chromium tests passed, typecheck/build, baseline preservation and dependency audit passed.
- [49146011801](https://github.com/snrakshith/saplings/actions/runs/49146011801): SAP qualification passed after token/selector security hardening. Opaque token derivation uses a new version; existing local sessions, pending invitations/recovery and OIDC challenges must be reissued. Password hashes are unchanged. Broader SAST verification is separate.

Latest targeting/export changes require their own CI run. No Batch 06 work has started. Batch 04's eight engineering checklist items have implementations and local qualification; live SSO remains an external gate, not a proven integration. Batch 05 remains partial for full original-domain parity, even though all nine workspaces are operational within their documented scope. Keep original apps and required security checks unchanged. Do not mark a mock campaign provider, local-only storage, generic resource registry or bounded report as equivalent to every original workflow.
