# Project Self-Service — Master Engineering Tracker

> Saplings Internal Developer Platform (IDP) · Engineering planning baseline · 2026-12-08
>
> Scope: self-service project creation from a selected template through automatic GitHub repository creation, initial source publication, and IDP catalog registration. This is a planning document, not evidence that the functionality is implemented.

## 1. Objective and success criteria

A developer can choose a supported template, configure the project, review an immutable provisioning plan, and explicitly select **Create & Publish**. The IDP creates a new authorized GitHub repository, publishes the exact reviewed source, applies mandatory governance, registers the project, and exposes operation status and repository links. No manual download or copy is required for the supported path.

Example: select API as a Service, project slug `inventory-management`, a server-authorized GitHub owner, and private visibility. The example is illustrative; no repository is created by this document.

### Scope

- In: unified wizard, versioned template selection, validation, source generation, provider authentication, GitHub repository creation, initial commit, governance, catalog registration, durable operation tracking, audit, mock and live qualification.
- Out: automatic production deployment, infrastructure provisioning without separate review, unrestricted existing-repository adoption, repository deletion, multi-SCM implementation and unrelated IDP refactors. Existing application/tenant/deployment handoff remains available as a separate governed flow.
- Preserve existing project-only creation, tenant onboarding, scaffold download/local installation, release publication and GitHub evidence behavior. Reuse existing packages and contracts; add new modules only where capability is missing.
- Private by default. Public visibility requires explicit policy authorization and acknowledgement. Never grant arbitrary owner/installation access or overwrite an existing repository.

## 2. Baseline and reuse map

Static assessment of main at [e2180b5](https://github.com/snrakshith/saplings/commit/e2180b564fcaef0043a80dae2e8743fa1b9d1f82). No live console or GitHub provisioning validation performed for this baseline.

| Existing source (relative to repository root) | Baseline behavior | Planned reuse |
| --- | --- | --- |
| [ProjectForm.tsx](../console/src/web/projects/ProjectForm.tsx), [Console.tsx](../console/src/web/app/Console.tsx) | Project ID/name creation only | Extend onboarding with a separate template wizard |
| [projects.ts](../console/src/server/routes/projects.ts) | Adds internal project record | Preserve legacy contract; add governed provisioning API |
| [Batch9Workspace.tsx](../console/src/web/catalog/scaffolding/Batch9Workspace.tsx), [batch-9.ts](../console/src/server/routes/batch-9.ts) | Registry, parameter validation, previews and downloads | Reuse approved versions and generation contracts |
| [ScaffoldPreview.tsx](../console/src/web/catalog/scaffolding/ScaffoldPreview.tsx), [MCP scaffolds](../packages/mcp/src/generators/scaffolds.ts) | Preview/download and optional configured host-local install | Reuse deterministic source generation, not arbitrary execution |
| [Shared template governance](../console/shared/templates/core.mjs) | Template governance primitives | Validate approved versions, digests and capability constraints |
| [github-evidence.ts](../console/src/server/github-evidence.ts) | Reads host-configured repository evidence | Keep read integration; add separate write-scoped SCM adapter |
| [Catalog evidence](../console/src/server/catalog-repository-evidence.ts), [catalog routes](../console/src/server/routes/catalog-components.ts) | Catalog repository evidence and components | Register provider-confirmed identity and source provenance |
| [Application lifecycle](../console/src/server/applications/application-lifecycle.ts), [GoldenPathWorkspace.tsx](../console/src/web/catalog/scaffolding/GoldenPathWorkspace.tsx) | Existing release/tenant application flow | Reuse lifecycle concepts and offer optional handoff; do not misrepresent mock execution as deployment |
| [Server bootstrap](../console/src/server/index.ts) | Configured evidence, opt-in scaffold installation, mock application driver | Add explicitly enabled provisioning worker and provider configuration |

## 3. Proposed architecture and execution model

```mermaid
flowchart TD
  UI[Project wizard] --> API[Provisioning API]
  API --> AUTH[RBAC and destination policy]
  AUTH --> PLAN[Template review and immutable plan]
  PLAN --> DB[(Durable operation and reservation store)]
  DB --> WORKER[Provisioning worker]
  WORKER --> GEN[Existing MCP generator and artifact store]
  WORKER --> SCM[SCM provider adapter]
  SCM --> GH[GitHub repository and commit]
  WORKER --> POL[Repository governance]
  WORKER --> CAT[Project and software catalog]
  WORKER --> AUDIT[Audit and telemetry]
  UI --> STATUS[Status and recovery API]
  STATUS --> DB
```

Proposed module boundaries (names subject to implementation review): `console/src/web/projects/self-service/`, `console/src/server/projects/provisioning/`, `console/src/server/routes/project-provisioning.ts`, and a reusable SCM provider contract. Keep provider credentials server-side and reuse existing MCP/template packages and persistence abstractions.

### API proposal (relative to existing API mount)

| Method and path | Contract |
| --- | --- |
| GET /project-provisioning/destinations | Authorized owner/installations and permitted capabilities only |
| POST /project-provisioning/preview | Validated parameters -> immutable plan ID/digest, manifest, warnings, expiry |
| POST /project-provisioning/operations | Reviewed plan ID/digest + idempotency key -> accepted operation ID and state |
| GET /project-provisioning/operations/:id | Scoped durable state, safe receipts and next actions |
| POST /project-provisioning/operations/:id/cancel | Authorized, state-aware cancellation |
| POST /project-provisioning/operations/:id/retry | Retry only classified safe failures |
| POST /project-provisioning/operations/:id/reconcile | Authorized reconciliation; unknown effects never blindly replayed |

These are proposed contracts, not currently available endpoints. Existing POST /projects must remain backward compatible.

### State and reliability model

- Operation: `queued -> running -> succeeded`; alternate states `retryable_failed`, `permanent_failed`, `reconciliation_required`, `cancelled`. Explicit transitions and terminal/recovery rules belong in Batch 01.
- Steps: validate authorization and review, reserve identities, resolve exact source, create repository, publish/verify commit, apply required policies, finalize project/catalog registration.
- Persist step attempts and provider receipts; worker leases and fencing must prevent concurrent remote mutations. Same idempotency key and same plan return the same operation; different payload conflicts.
- Provider timeouts can mean a side effect already occurred. Reconcile immutable repository ID/commit and trusted operation evidence before retrying. If ownership cannot be proven, stop for review. Never blindly delete, adopt or overwrite remote repositories.
- A partial repository is visible as a partial failure, not a successful project. Required policy failure prevents success; optional policy exceptions are explicit. CI run readiness is tracked separately and cannot be fabricated from a successful push.
- Mock mode never performs remote writes and never counts as live verification. Live mode is opt-in, allowlisted and initially private-only unless approved policy permits otherwise.

## 4. Master metrics and reconciliation matrix

All rows initially **Open**: these are new integration deliverables, not a reclassification of already implemented reusable code. No development is claimed closed.

| Metric | Baseline |
| --- | ---: |
| Total batches | 10 |
| Total tasks | 100 |
| P0 | 74 |
| P1 | 26 |
| P2 | 0 |
| Open | 100 |
| In progress / Partial / Verification pending / Blocked / Closed | 0 each |
| Closed task coverage | 0% |
| Estimated engineering effort | 464 hours |

Estimates are rough person-hours (implementation, review preparation and task-level tests), not elapsed time or commitments; external approval and wait time excluded. Re-estimate once contracts are reviewed.

| Batch | Workstream | Depends on | Tasks | P0 | P1 | Hours | Open | Closed |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 01 | Domain architecture and contracts | — | 10 | 9 | 1 | 38 | 10 | 0 |
| 02 | Unified self-service project wizard | 01 | 10 | 9 | 1 | 45 | 10 | 0 |
| 03 | Template registry and deterministic source generation | 01 | 10 | 8 | 2 | 48 | 10 | 0 |
| 04 | GitHub App authentication and authorization | 01 | 10 | 9 | 1 | 46 | 10 | 0 |
| 05 | Repository creation and initial source publication | 01,03,04 | 10 | 9 | 1 | 48 | 10 | 0 |
| 06 | Durable orchestration, persistence and recovery | 01,03,04,05 | 10 | 10 | 0 | 54 | 10 | 0 |
| 07 | CI/CD, DevSecOps and repository governance | 03,04,05,06 | 10 | 4 | 6 | 47 | 10 | 0 |
| 08 | IDP catalog, project dashboard and application handoff | 01,05,06,07 | 10 | 5 | 5 | 45 | 10 | 0 |
| 09 | Observability, audit and operational readiness | 04,06,08 | 10 | 2 | 8 | 42 | 10 | 0 |
| 10 | End-to-end qualification, rollout and release gates | 02,03,04,05,06,07,08,09 | 10 | 9 | 1 | 51 | 10 | 0 |
| **Total** | | | **100** | **74** | **26** | **464** | **100** | **0** |

### Tracker conventions

- ID format: `PSS-Bxx-yyy`; immutable once assigned. Priority P0 = core/release-blocking, P1 = production hardening/operability, P2 = optional expansion.
- Statuses: Open (not started), In progress (active), Partial (some acceptance missing), Verification pending (implementation done, evidence absent), Blocked (named prerequisite), Closed (all acceptance criteria met with evidence).
- Each task has one accountable role (batch default until named), priority, effort, explicit acceptance and status. Evidence column must link PR/commit, exact test command/results, and relevant live receipt or explain missing evidence. Never substitute a code stub, documentation, mock receipt or passing unrelated CI for required acceptance.
- Update task rows and reconciliation totals in the same PR. Record remaining development separately from verification and external blockers. Coverage = Closed / Total; implementation-only coverage may be reported separately with a documented denominator. A batch closes only when all its tasks close.
- Batch dependencies are integration/closure dependencies; independent design, fixture and interface work may proceed in parallel. Keep changes scoped, no unrelated refactors, and preserve prior functionality.

## 5. Individual engineering tasks by batch

### Batch 01 — Domain architecture and contracts

**Accountable role:** Platform/backend · **Dependencies:** — · **Estimate:** 38h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B01-001 | P0 | 3 | Inventory existing project, scaffold, release and catalog contracts | Map reuse and gaps against main; document boundaries and existing route compatibility. | Open | — |
| PSS-B01-002 | P0 | 4 | Define provisioning request schema | Validate project slug, template/version, owner, repo, visibility, team and capabilities; reject unknown fields. | Open | — |
| PSS-B01-003 | P0 | 4 | Define canonical provisioning plan | Version and digest normalized inputs, generated manifest and policy; same inputs produce same plan digest. | Open | — |
| PSS-B01-004 | P0 | 4 | Design project and repository identity mapping | Unique project ID and provider repository ID; define reservation vs active state and ownership. | Open | — |
| PSS-B01-005 | P0 | 5 | Define provider-neutral SCM interface | Typed create, inspect, publish, policy, reconcile and capability methods with normalized outcomes. | Open | — |
| PSS-B01-006 | P0 | 4 | Define lifecycle and error taxonomy | Specify valid transitions, terminal states, retryable/permanent/unknown errors and recovery ownership. | Open | — |
| PSS-B01-007 | P0 | 4 | Define API contracts and authorization matrix | Preview, submit, status, cancel, retry and reconciliation contracts with role and scope rules. | Open | — |
| PSS-B01-008 | P0 | 3 | Define deployment and credential trust boundaries | Identify host-only secrets, allowed destinations and disabled/live/mock configurations. | Open | — |
| PSS-B01-009 | P1 | 3 | Document architecture decisions and compatibility | Record decisions, alternatives, explicit non-goals and legacy create behavior. | Open | — |
| PSS-B01-010 | P0 | 4 | Add contract and invariant tests | Schema fixtures cover invalid fields, state transitions, digest stability and provider capability errors. | Open | — |

### Batch 02 — Unified self-service project wizard

**Accountable role:** Frontend · **Dependencies:** 01 · **Estimate:** 45h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B02-001 | P0 | 4 | Add Create from template entry point | Accessible from project onboarding; existing create-record-only path remains functional. | Open | — |
| PSS-B02-002 | P0 | 5 | Render searchable template selection | Use existing registry; show type, version, description, lifecycle and no-results states. | Open | — |
| PSS-B02-003 | P0 | 5 | Implement dynamic template parameter form | Render server schema; enforce constraints and display field-level validation. | Open | — |
| PSS-B02-004 | P0 | 4 | Capture project name, slug and description | Normalize safely; display final slug and detect invalid/colliding identifiers. | Open | — |
| PSS-B02-005 | P0 | 5 | Implement repository destination selector | Display only server-authorized owners/installations and permitted visibility; private default. | Open | — |
| PSS-B02-006 | P0 | 5 | Implement capability selection | Offer only supported capabilities and explain dependencies/incompatibilities. | Open | — |
| PSS-B02-007 | P0 | 4 | Add plan review step | Show exact destination, template version, file manifest, policies and any unsupported choices. | Open | — |
| PSS-B02-008 | P0 | 4 | Submit reviewed plan | Bind submission to digest and idempotency key; block duplicate clicks and stale review. | Open | — |
| PSS-B02-009 | P1 | 4 | Implement wizard state and accessibility | Keyboard navigation, focus/error summary, responsive layout and safe draft restoration without secrets. | Open | — |
| PSS-B02-010 | P0 | 5 | Add wizard integration tests | Cover happy path, invalid input, stale plan, denied owner, duplicate submit and legacy project creation. | Open | — |

### Batch 03 — Template registry and deterministic source generation

**Accountable role:** MCP/templates · **Dependencies:** 01 · **Estimate:** 48h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B03-001 | P0 | 4 | Inventory supported generator profiles | Map starter, React, Node, project-management and category profiles to actual supported registry entries. | Open | — |
| PSS-B03-002 | P0 | 5 | Resolve approved template versions | Pin immutable version/digest; reject unpublished, revoked or incompatible versions according to policy. | Open | — |
| PSS-B03-003 | P0 | 5 | Reuse MCP generation plans | Adapt current generators; avoid duplicating template implementation or executing arbitrary commands. | Open | — |
| PSS-B03-004 | P0 | 5 | Validate parameter and package compatibility | Resolve dependency/capability constraints server-side; return actionable violations. | Open | — |
| PSS-B03-005 | P0 | 5 | Generate canonical source manifest | Produce normalized paths, modes and hashes with stable ordering and bounded file count/bytes. | Open | — |
| PSS-B03-006 | P0 | 5 | Validate generated paths and content | Reject traversal, symlinks, unsafe modes, collisions, embedded secrets and policy-disallowed files. | Open | — |
| PSS-B03-007 | P0 | 5 | Create reviewed artifact snapshot | Persist exact immutable source bytes or verified content-addressed references; no regeneration drift. | Open | — |
| PSS-B03-008 | P1 | 4 | Inject project-specific metadata | Generate package names, README, project metadata and catalog descriptor without leaking host configuration. | Open | — |
| PSS-B03-009 | P1 | 5 | Verify supported template outputs | Build/test each advertised profile in isolated fixtures; hide unsupported templates until qualified. | Open | — |
| PSS-B03-010 | P0 | 5 | Test digest and archive integrity | Prove preview and publish bytes match; tampering, oversize and traversal fail closed. | Open | — |

### Batch 04 — GitHub App authentication and authorization

**Accountable role:** Security/integrations · **Dependencies:** 01 · **Estimate:** 46h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B04-001 | P0 | 5 | Define GitHub authentication modes | Prefer GitHub App installation for eligible organizations; explicitly determine supported personal-account path and permissions. | Open | — |
| PSS-B04-002 | P0 | 5 | Configure host secret references | Load key/credential references through approved secret mechanism; never return credentials to browser or logs. | Open | — |
| PSS-B04-003 | P0 | 5 | Implement scoped short-lived token exchange | Cache safely with expiry/refresh; isolate installations and handle revocation. | Open | — |
| PSS-B04-004 | P0 | 5 | Discover and allowlist destinations | Bind owner identity to permitted installation/credential and verify authorization at request and execution time. | Open | — |
| PSS-B04-005 | P0 | 4 | Implement project-create RBAC | Enforce server-side actor, team and owner authorization; reject cross-scope requests. | Open | — |
| PSS-B04-006 | P0 | 4 | Enforce visibility policy | Default private, explicitly authorize public repositories and require acknowledgement/approval where configured. | Open | — |
| PSS-B04-007 | P0 | 4 | Validate provider permissions and capabilities | Preflight repository administration, contents, workflows and policy permissions; show unsupported plan restrictions. | Open | — |
| PSS-B04-008 | P0 | 5 | Harden outbound HTTP transport | Fixed GitHub API origin, timeouts, bounded responses, safe redirects, redaction and rate-limit classification. | Open | — |
| PSS-B04-009 | P1 | 4 | Provide admin integration diagnostics | Expose sanitized readiness and installation identifiers only; document credential rotation/revocation. | Open | — |
| PSS-B04-010 | P0 | 5 | Test auth and isolation boundaries | Cover expired/revoked credentials, wrong installation, forbidden visibility, token leakage and unauthorized actor. | Open | — |

### Batch 05 — Repository creation and initial source publication

**Accountable role:** SCM/backend · **Dependencies:** 01,03,04 · **Estimate:** 48h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B05-001 | P0 | 4 | Implement GitHub repository availability check | Distinguish absent, inaccessible, existing and unknown outcomes; never claim inaccessible names are free. | Open | — |
| PSS-B05-002 | P0 | 5 | Create private repository through authorized API | Use correct user/org endpoint for supported credential; verify returned immutable repository ID, owner and visibility. | Open | — |
| PSS-B05-003 | P0 | 5 | Persist remote identity receipt | Store provider ID, canonical URL, owner, name and operation correlation before advancing. | Open | — |
| PSS-B05-004 | P0 | 5 | Implement safe initial source commit | Publish reviewed bytes using supported Git data or controlled equivalent; handle executable modes and initial branch semantics. | Open | — |
| PSS-B05-005 | P0 | 5 | Verify remote tree against artifact manifest | Read back commit/tree, paths and blob hashes; fail on mismatch or ambiguous result. | Open | — |
| PSS-B05-006 | P0 | 4 | Configure and verify default branch | Use configured branch, do not overwrite existing history; read back branch and commit. | Open | — |
| PSS-B05-007 | P0 | 5 | Handle name collisions and existing repos | Never adopt or overwrite a pre-existing repo automatically; require separate authorized adoption design. | Open | — |
| PSS-B05-008 | P0 | 5 | Reconcile ambiguous create/push responses | Recover only from provable operation identity; pause on uncertainty and prohibit duplicate mutation. | Open | — |
| PSS-B05-009 | P1 | 4 | Return canonical repository and clone links | Expose provider-confirmed links, commit SHA and safe error details; no credential-bearing URLs. | Open | — |
| PSS-B05-010 | P0 | 6 | Add provider contract and sandbox tests | Simulate conflicts, rate limits, timeouts and partial commits; live sandbox proves create, push and read-back. | Open | — |

### Batch 06 — Durable orchestration, persistence and recovery

**Accountable role:** Backend/platform · **Dependencies:** 01,03,04,05 · **Estimate:** 54h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B06-001 | P0 | 6 | Persist provisioning operation and step journal | Durable records with actor, scope, digest, timestamps, attempt, receipt, error and version. | Open | — |
| PSS-B06-002 | P0 | 5 | Implement project/repo reservation | Atomic uniqueness, concurrent reservation and release semantics; prevent duplicate projects and destinations. | Open | — |
| PSS-B06-003 | P0 | 5 | Implement idempotent submit | Same key and payload return same operation; differing payload rejected; durable across restart. | Open | — |
| PSS-B06-004 | P0 | 6 | Implement worker execution and fencing | Bounded leases, compare-and-set claims, heartbeats and fencing prevent concurrent side effects. | Open | — |
| PSS-B06-005 | P0 | 5 | Implement state machine step sequencing | Preflight → generate → create repo → publish → policies → catalog → complete; mandatory failures block completion. | Open | — |
| PSS-B06-006 | P0 | 5 | Implement bounded retry policy | Respect retry-after, exponential backoff and jitter; no blind retry after uncertain mutation. | Open | — |
| PSS-B06-007 | P0 | 6 | Implement crash recovery and reconciliation | Restart before/after side effects, recover receipts and quarantine unknown outcomes for review. | Open | — |
| PSS-B06-008 | P0 | 5 | Implement cancel and compensation policy | Cancel safely before side effects; preserve partial repos by default; destructive cleanup requires separate explicit authorization. | Open | — |
| PSS-B06-009 | P0 | 5 | Implement supported database migrations | Cover active SQLite/Postgres deployment paths or explicitly gate unsupported runtime; test upgrade and restart. | Open | — |
| PSS-B06-010 | P0 | 6 | Add concurrency and fault-injection tests | Crash at each boundary, concurrent workers, replay, cancellation and storage outage; prove no duplicate repo or commit. | Open | — |

### Batch 07 — CI/CD, DevSecOps and repository governance

**Accountable role:** DevSecOps · **Dependencies:** 03,04,05,06 · **Estimate:** 47h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B07-001 | P0 | 5 | Generate CI workflows for supported templates | Use applicable existing standards; validate syntax, least privilege and reproducible install/build/test commands. | Open | — |
| PSS-B07-002 | P0 | 5 | Generate security gates | Include appropriate SAST, SCA, secret, IaC/container checks; avoid duplicate pipelines and fail closed on mandatory checks. | Open | — |
| PSS-B07-003 | P0 | 4 | Define workflow credential and action policy | Pin third-party actions per policy, minimize token permissions and prohibit embedded secrets. | Open | — |
| PSS-B07-004 | P1 | 5 | Apply repository rulesets/branch protection | Use provider capability and subscription-aware policy; verify enforcement or report explicit blocker. | Open | — |
| PSS-B07-005 | P1 | 5 | Assign repository team access | Apply least privilege for authorized teams; verify effective access and report unsupported personal-account operations. | Open | — |
| PSS-B07-006 | P1 | 4 | Generate CODEOWNERS and contribution docs | Use authorized team mappings and ensure required review rules have valid owners. | Open | — |
| PSS-B07-007 | P1 | 4 | Configure repository metadata | Apply description, topics and approved settings; read back actual settings. | Open | — |
| PSS-B07-008 | P1 | 5 | Connect GitHub evidence to generated repository | Extend fixed-repo evidence safely with verified per-project bindings; preserve existing evidence behavior. | Open | — |
| PSS-B07-009 | P1 | 5 | Track initial CI run evidence | Record commit-bound workflow result separately from provisioning; distinguish pending/failed/skipped from success. | Open | — |
| PSS-B07-010 | P0 | 5 | Verify mandatory policy and workflow files | Test missing permissions, unsupported rules, invalid YAML, secrets and required-policy failure; no false compliance. | Open | — |

### Batch 08 — IDP catalog, project dashboard and application handoff

**Accountable role:** Platform/frontend · **Dependencies:** 01,05,06,07 · **Estimate:** 45h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B08-001 | P0 | 5 | Finalize internal project record | Activate reserved project only with required remote and policy receipts; preserve legacy internal-only semantics. | Open | — |
| PSS-B08-002 | P0 | 5 | Register software catalog component | Bind canonical repository ID, URL, template version, source digest, owner and lifecycle. | Open | — |
| PSS-B08-003 | P0 | 4 | Associate developer team and ownership | Use existing team registry and authorization boundaries; reject invalid team or cross-project mappings. | Open | — |
| PSS-B08-004 | P0 | 5 | Ensure catalog registration is idempotent | Retry registration without duplicating project/component/team associations; recover partial writes. | Open | — |
| PSS-B08-005 | P1 | 4 | Display project overview and repository link | Show real repository, template, commit, ownership and provisioning status; distinguish mock from live. | Open | — |
| PSS-B08-006 | P1 | 5 | Expose operation history and progress | Show durable step status, attempts, timestamps, failure reason and safe recovery action. | Open | — |
| PSS-B08-007 | P1 | 4 | Add retry/cancel/reconcile controls | Role-aware controls reflect server state and disable disallowed actions; explicit confirmation for consequential operations. | Open | — |
| PSS-B08-008 | P1 | 4 | Connect application golden-path handoff | Offer existing release/tenant/application lifecycle after provisioning; do not silently deploy infrastructure. | Open | — |
| PSS-B08-009 | P1 | 4 | Connect quality and operational readiness views | Surface verified CI/security status and missing runtime/tenant setup separately. | Open | — |
| PSS-B08-010 | P0 | 5 | Test catalog and dashboard isolation | Verify registration, replay, cross-project access, mock labeling and partial failure visibility. | Open | — |

### Batch 09 — Observability, audit and operational readiness

**Accountable role:** SRE/security · **Dependencies:** 04,06,08 · **Estimate:** 42h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B09-001 | P0 | 4 | Add structured audit events | Record actor, action, scope, plan digest, operation, result and remote receipt for all mutations. | Open | — |
| PSS-B09-002 | P0 | 4 | Enforce redaction and data minimization | Tests show credentials, private keys, sensitive parameters and source contents are absent from logs/events. | Open | — |
| PSS-B09-003 | P1 | 4 | Add provisioning metrics | Count results, latency, retries, queue age, reconciliation and policy failures with bounded labels. | Open | — |
| PSS-B09-004 | P1 | 4 | Add distributed tracing | Correlate UI/API/worker/provider calls without putting secrets or source into spans. | Open | — |
| PSS-B09-005 | P1 | 4 | Add operational alerts and dashboard | Document alert thresholds for queue stalls, unknown outcomes, provider auth/rate limits and failures. | Open | — |
| PSS-B09-006 | P1 | 4 | Implement worker readiness and health | Report queue/database/provider configuration state without leaking credentials. | Open | — |
| PSS-B09-007 | P1 | 5 | Define artifact and operation retention | Enforce bounded artifact retention with active-operation pinning, audit retention and safe cleanup. | Open | — |
| PSS-B09-008 | P1 | 4 | Write operator recovery runbook | Cover collisions, ambiguous outcomes, partial repos, expired credentials, retries and escalation. | Open | — |
| PSS-B09-009 | P1 | 4 | Write configuration and onboarding guide | Document setup, permissions, secret references, mock/live switch and sandbox setup. | Open | — |
| PSS-B09-010 | P1 | 5 | Test observability and operational failure paths | Verify redaction, metrics, trace correlation, readiness and alerts in representative failures. | Open | — |

### Batch 10 — End-to-end qualification, rollout and release gates

**Accountable role:** QA/platform · **Dependencies:** 02,03,04,05,06,07,08,09 · **Estimate:** 51h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B10-001 | P0 | 5 | Create deterministic mock SCM provider | Emulate create, push, policy, reconcile and failure contracts without network; clearly mark receipts mock. | Open | — |
| PSS-B10-002 | P0 | 6 | Run browser-to-backend mock golden path | Select template, configure, review, submit, verify progress and registered project using actual UI and worker. | Open | — |
| PSS-B10-003 | P0 | 6 | Run browser negative and authorization suite | Cover cross-scope access, unsafe template, duplicate submission, stale plan and policy rejection. | Open | — |
| PSS-B10-004 | P0 | 6 | Run live GitHub sandbox golden path | With approved isolated destination, create private repo, publish exact bytes and verify catalog links and remote receipts. | Open | — |
| PSS-B10-005 | P0 | 5 | Run live permission and failure scenarios | Exercise missing permissions, collision, rate-limit/timeout recovery and required policy failures without touching production repos. | Open | — |
| PSS-B10-006 | P0 | 5 | Run restart and persistence qualification | Restart API/worker at each boundary against supported durable stores; verify recovery and data consistency. | Open | — |
| PSS-B10-007 | P1 | 5 | Run performance and accessibility qualification | Measure realistic concurrent requests, large valid templates, keyboard navigation and screen-reader labels. | Open | — |
| PSS-B10-008 | P0 | 5 | Run regression suite for existing console | Confirm legacy onboarding, template downloads, evidence, catalog, tenancy and application lifecycle remain intact. | Open | — |
| PSS-B10-009 | P0 | 4 | Implement feature flags and rollout gates | Default live provisioning off until verified; enable by approved scope, with kill switch and no loss of operation history. | Open | — |
| PSS-B10-010 | P0 | 4 | Publish release evidence and reconcile tracker | Attach commit/test evidence and live receipt IDs; leave unverified or external-blocked tasks open; obtain release sign-off. | Open | — |

## 6. Delivery sequence and release milestones

| Milestone | Batches | Exit gate |
| --- | --- | --- |
| M1 — Design foundation | 01 | Approved contracts, security boundaries and compatibility plan |
| M2 — Reviewable creation experience | 02, 03, 04 | Wizard selects qualified template, exact source preview and authorized destination; no live mutation required |
| M3 — Core provisioning | 05, 06 | Durable mock end-to-end with remote receipt reconciliation; live provider code and permission checks ready for qualification |
| M4 — Governed project registration | 07, 08 | Required policy checks, catalog association and developer-visible recovery status |
| M5 — Operational release | 09, 10 | Regression, security, live sandbox, runbooks, feature flag and sign-off evidence |

Suggested implementation order: Batch 01 first; Batches 02–04 may progress concurrently after contracts. Build Batch 05 against the mock provider contract while Batch 06 develops persistence/worker fencing. Integrate mandatory policy and catalog stages before enabling live qualification. Keep production live mode disabled until release approval.

## 7. Acceptance test matrix and external prerequisites

| Scenario | Required result | Task evidence |
| --- | --- | --- |
| Valid template and authorized private destination | One actual new repository; exact reviewed source at verified commit; one registered project | B05-010, B08-010, B10-004 |
| Duplicate submit / concurrent workers | Same operation and one remote repository/commit; mismatched key rejected | B06-003, B06-010 |
| Unauthorized owner/team or public request | Rejected before remote mutation; audited | B04-010, B10-003 |
| Existing repository name | No overwrite/adoption/deletion; visible conflict | B05-007 |
| Changed/revoked template or tampered artifact | Fail before publication; no stale review acceptance | B03-002, B03-010 |
| Timeout after provider mutation / worker crash | Reconcile or pause; no blind repeat; resume safe steps | B05-008, B06-007, B10-006 |
| Required policy unavailable | Explicit failed/blocked step; not successful | B07-010 |
| Catalog persistence fails after publish | Preserve repo receipt; recover without duplicate repo | B08-004 |
| Cancel after remote creation | Preserve partial remote state and show recovery guidance | B06-008 |
| Mock versus live | Clearly labeled evidence; mock cannot close live-only gate | B10-001, B10-004 |
| Existing console regressions | Prior project, template, tenant and evidence flows remain working | B10-008 |

External prerequisites (not yet verified; record actual blocker only when encountered):
- Approved disposable GitHub organization/account and installation or explicitly supported personal-account authentication method; repository creation permissions and owner restrictions.
- Appropriate contents/workflows/administration permissions, supported repository plan/features and team policy. Confirm GitHub API behavior using official documentation and sandbox tests at implementation time.
- Secure credential delivery, worker deployment and supported durable storage configuration.
- Authorized live test cleanup policy. No automatic production repository deletion.
- Live test operator approval and access; if unavailable, mark live tasks Blocked or Verification pending with reason, never Closed from mock-only evidence.

## 8. Definition of done and release checklist

- [ ] All P0 tasks closed with linked evidence, all mandatory controls enforced and no open critical security/data-integrity issues.
- [ ] P1 tasks closed for the production-readiness target; any deferred P1 explicitly approved and documented (not counted as closed).
- [ ] A developer completes a real browser-to-GitHub flow for an approved supported template in a sandbox; remote repository and tree are independently read back.
- [ ] Fault, authorization, concurrency, restart, cancellation and regression suites pass on supported runtime configurations.
- [ ] Mock/live distinction, redaction, feature flags, worker readiness, audit and runbook verified.
- [ ] Tracker totals reconcile; owners record exact commit, commands/results and live verification references. No undocumented partials or external blockers hidden by percentage metrics.
- [ ] Release approver authorizes live enablement for specific destinations. No deployment or production infrastructure is implicitly provisioned.

## 9. Iteration log and evidence template

| Date | Batch / task | PR / commit | Change and acceptance evidence | Remaining gap / blocker | Status |
| --- | --- | --- | --- | --- | --- |
| 2026-12-08 | Planning baseline | This document | Static source inspection; task backlog created | All integration tasks open; no live provisioning performed | Open |

For each implementation PR record:

```text
Batch and task IDs:
Implementation commit(s):
Acceptance criteria satisfied:
Test commands and results:
Live provider receipts (redacted, if required):
Remaining development:
Verification pending / external blockers:
Updated status and reconciliation counts:
```

This tracker is the source of truth for self-service project provisioning delivery; cross-reference the existing IDP engineering backlog instead of silently changing its task statuses.
