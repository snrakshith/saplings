# C02 and C03 — migration-first closure plan

Scope PR #149, original trees immutable. One React UI, Express server and Mongo authority. First promote original reusable logic and tests, then adapt persistence, session and provider boundaries, then qualify. Do not replace already working SAP functionality unless original behavior comparison justifies it. Do not expose copied standalone listeners, legacy databases, direct provider calls or unadapted imports.

| ID | Existing source to adopt | Remaining native integration and acceptance |
| --- | --- | --- |
| C02-01 | shared controllers/configController.js, dcsController.js, release-policy.mjs, config/DCS models | Compare dimension, flag and SDK contracts; scoped Mongo revisions and rollback; SDK tests |
| C02-02 | modules/cms/apps/api/src/content-rules.mjs, reference-lifecycle.ts, schema.ts and editor UI | Typed models, locale, SEO, publication revision fences, asset references; port editor screens and tests |
| C02-03 | modules/forma/src/form-rules.ts, formRoutes.ts, responseRoutes.ts | Adapt Zod/SDK dependencies and answer IDs to shared validation; private access, consent, branching and integration parity |
| C02-04 | modules/lms/src/learning-rules.js, learning.routes.js, course.controller.js | Original grading wired; migrate chapters/sections, assessment attempts, certificates and provider seams |
| C02-05 | modules/task-master/src/controllers/task.controller.js, taskQueryBuilder.js | Safe literal search, status/due/favorite filters, scheduling and reminders; no raw regex input |
| C02-06 | modules/vaulta/src/controllers and utils/storageService.js | File/folder trash restore, stars, search, sharing and provider adapter; preserve isolation and quota |
| C02-07 | modules/business-suite/apps/api/src domain contracts, support rules, integration routes and shared catalogs; original domain UI | Compare existing workflows; adopt remaining support, HR, finance, marketing and compliance without enabling external side effects |
| C02-08 | Original colocated domain tests and sap/tests/source/siza | Port tests by dependency group, run native Mongo, HTTP and browser suites, record parity gaps |
| C03-01 | catalog/catalog-components.ts, catalog-team-repositories.ts, directory-search.ts, governance/managed-grants.ts | Existing project catalog; team/application directory and project-level grant enforcement |
| C03-02 | shared templates core, compatibility-matrix, review-evidence, wizard-binding; routes/batch-9.ts; templates assets | Rules promoted; source-backed generator, deterministic safe archive, persisted version/approval, download and fixtures |
| C03-03 | projects/provisioning preview, mock-scm, worker, qualification, store | Mongo operation journal and lease, mock SCM then explicit live adapter, register once, original wizard |
| C03-04 | flow website-plan, website-worker, website-domain, container-driver; delivery runtime | Port source contracts and pure plans; Mongo job lifecycle, static/container artifact validation, domains/TLS mock qualification |
| C03-05 | flow mobile-driver, ota-manifest, ota-rollback, ota-rollout-port, mobile-project-profile | Artifact and release approval, signed manifests, rollback and rollout using explicit mock provider; port panels |
| C03-06 | infrastructure inventory graph, deployment diff, operations; delivery runtime-inventory, quota, cost-attribution | Scoped inventory, drift and cost/readiness reports, mock infrastructure provider; original views |
| C03-07 | governance rules, scorecard assessment/measurements/release gates, runtime storage and telemetry | Adopt policy and scorecard rules before Mongo repositories; storage quota, audit and scoped observability |
| C03-08 | Original portal catalog, projects, delivery, governance and tests/source/podium | Reuse screen components with shared navigation/API; port original acceptance fixtures by capability, browser and role tests |

## Execution order

1. Exact promotion of pure modules and associated type declarations; manifest entries move to native-exact only when original bytes are preserved. Copy original tests with path adaptations, keep original fixtures until disposition is recorded.
2. Functional vertical slices: Siza domain rules + existing repositories + UI; Podium catalog/templates → SCM → delivery → mobile → inventory/governance. Adapt shared identity and database once, not independently per legacy app.
3. Original acceptance parity and negative tests, local/mock provider qualification, then separately track live provider qualification. Never label copied sources or a validation-only endpoint as complete generation.

## First migration increment

Eight Podium template library source records and three Siza CMS/LMS rule records promoted byte-for-byte. Podium catalog search and parameter validation use original rules. No generator invoked. Siza original grade function uses options mapped from native choices and retains original rounding; CMS rules have original unit coverage but are not yet wired into native content schema. Original tests remain as historical inputs. All other acceptance items retain their existing status until evidence supports a change.

## Second source promotion

Two Siza support rule records and two Podium drift/scorecard records promoted exactly. Original support and drift tests are adapted; scorecard tests exercise conservative evidence handling. Catalog default foundations and authenticated read access preserved. No native provider, drift inventory or scorecard repository claimed complete.

## Delivery increment 3 — prioritized runtime integration

1. C03-02/C03-03: source preflight and original MCP bounded archive/path parser port; original generator needs its catalog snapshot and missing shared security asset. Do not generate a partial scaffold. Restore source assets and construct reviewed catalog, then integrate generation/download and durable mock SCM.
2. C02-01/C02-07: audited config restore with optimistic fence and original support merge/priority rules wired to native repository. Remaining dimensions, customer portal and domain parity remain open.
3. C03-06: original declared-resource diff wired to admin fixture preview API and UI. Live inventory, workloads, cost and remediation are separate.
4. Next delivery: finish generator and durable SCM first, then CMS/Forma/LMS/TaskMaster/Vaulta and Flow/Altair/mobile/governance integration. Acceptance requires original tests, Mongo, browser, CI and security evidence. No mock or source preflight implies production readiness.

## Iterations 4–5

Adopt original MCP generator and required assets, with a pinned minimal standalone catalog. Generated archive and explicit mock project registration use SAP session/Mongo/audit. The mock is not a real SCM provider or original worker implementation. Original CMS validation and Forma settings integrated at native record boundaries; full schema relations, immutable published snapshots and original editor/provider parity remain. Verify archive generation for all three categories and Mongo registration replay before claiming closure.

## Combined iterations 4–7 closure increment

Native durable mock provisioning job queue and manual fenced worker tick, source compatibility engine, immutable CMS model versions and publication snapshots, keyed Forma answers, LMS chapters/sections, TaskMaster filters and Vaulta digest binding. Original OTA manifest and rollback rules now run against scoped Mongo fixture artifacts and an ephemeral test key; AWS inventory graph uses bounded fixture input. Live providers and complete original editor/runtime parity remain separate evidence gates.
