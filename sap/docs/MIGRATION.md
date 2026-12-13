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
| 04 | Identity, RBAC, tenancy | Planned | OIDC/session, tenant permissions, scoped queries and auditing |
| 05 | Siza | Partial | Flags, CMS, Forma, LMS, TaskMaster, Vaulta, Content Studio, Web Builder, Business Suite |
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
| SAP-03-07 | Unit, HTTP contract and real Mongo integration tests | Authored; execution pending |
| SAP-03-08 | Generated standalone dependency lockfile | Complete — generated, verified and committed |
| SAP-03-09 | Dependency-backed typecheck, HTTP/Mongo verification | Awaiting SAP qualification run |

The preview remains restricted to loopback and refuses production mode until Batch 04 establishes real identity and tenant boundaries. The operator token is not a tenant authorization system. Config bump defaults to patch; an explicitly selected minor bump now follows standard semver. Event ID reuse with changed payload is rejected. No old application or schema compatibility is needed.

### Qualification evidence (first SAP run)

GitHub Actions [49142160375](https://github.com/snrakshith/saplings/actions/runs/49142160375), commit fb81ee008f1d7f1e9219754082c4cf2ce17a43cb: source verification, TypeScript, 8 unit/HTTP tests, production build, 1 real MongoDB test and 3 Chromium tests passed. Audit failed on the MongoDB 6.x driver and React Router 6.x. Upgrade to the audit-recommended mongodb 7.10.0 and react-router-dom 7.18.7; repeat all checks on the replacement lockfile before marking the batches complete.

### Batch 02–03 closure evidence

GitHub Actions [49142402006](https://github.com/snrakshith/saplings/actions/runs/49142402006), commit b8bcde609af247c44438099e7ab77da2e2b1bf47: source verification, npm ci, strict typecheck, 8 unit/HTTP tests, build, 1 Mongo integration test, 3 Playwright browser tests, and high-severity audit passed. The run's only failed gate was the requirement for a committed lockfile. This is resolved by committing the exact artifact lockfile, Git blob b867df6af39dcbbc1af00b815a98ad465fc07c0e, SHA-256 14cd5a041f8a1657d2fd8a1eba675e706492b31546cb4e4e2251859deeba4818. The bootstrap lockfile generation is removed; future runs require the committed lockfile and use npm ci. The final commit is subject to normal CI rerun. Other repository-wide security findings remain separate from SAP foundation qualification; no existing application or security workflow is modified.
