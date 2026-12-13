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
| 01 | Source preservation and boundaries | Complete | CI execution of guards pending |
| 02 | Unified React UI | Partial | Typed shell, module routes, design system, layout, browser coverage |
| 03 | Express and MongoDB | Partial | Typed contracts, module router registry, repositories, lockfile, integration tests |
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

Functional parity refers to behavior, not legacy route/schema compatibility. The preview is not production-ready. No live migration or deployment is authorized. Root CI is unchanged. Qualification remains separate from implementation.
