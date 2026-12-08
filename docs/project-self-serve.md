# Project Self-Service — Master Engineering Tracker

> Saplings Internal Developer Platform (IDP) · Engineering planning baseline · 2026-12-08
>
> Scope: self-service project creation from a selected template through automatic GitHub repository creation, initial source publication, and IDP catalog registration. This is a planning document, not evidence that the functionality is implemented.

## 1. Objective and success criteria

A developer can choose an existing, qualified application template from the repository's `templates/` directory, configure the project, review an immutable provisioning plan, and explicitly select **Create & Publish**. The IDP creates a new authorized GitHub repository, publishes the exact reviewed source, applies mandatory governance, registers the project, and exposes operation status and repository links. No manual download or copy is required for the supported path.

Example: select API as a Service, project slug `inventory-management`, a server-authorized GitHub owner, and private visibility. The example is illustrative; no repository is created by this document.

### Scope

- In: unified wizard, selection of existing application templates only, validation, reuse of existing CLI/MCP source generation, provider authentication, GitHub repository creation, initial commit, governance, catalog registration, durable operation tracking, audit, mock and live qualification.
- Out: new application templates, new scaffold profiles, template authoring/upload/publishing, external template imports, arbitrary template paths, capability-composition engines, duplication of starter source or CI/security assets, modifications to `templates/` as part of this initiative, automatic production deployment, infrastructure provisioning without separate review, unrestricted existing-repository adoption, repository deletion, multi-SCM implementation and unrelated IDP refactors. Existing application/tenant/deployment handoff remains available as a separate governed flow.
- Preserve existing project-only creation, tenant onboarding, scaffold download/local installation, release publication and GitHub evidence behavior. Reuse existing packages and contracts; add new modules only where capability is missing.
- The `templates/` directory is read-only for this initiative. If existing assets are insufficient for a template to qualify, record the gap and block that option; any remediation to the template itself requires a separately approved scope. Existing template and scaffold tooling elsewhere in the console remains unchanged.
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

### 2.1 Existing application template inventory — fixed scope

Source of truth: [templates/README.md](../templates/README.md), [templates/manifest.json](../templates/manifest.json), [templates/starter-assets.json](../templates/starter-assets.json), [CLI entry point](../packages/cli/src/index.ts), [MCP category generator](../packages/mcp/src/generators/category-templates.ts) and [MCP scaffolding tools](../packages/mcp/src/tools/scaffolding/index.ts), inspected on main at the baseline above.

| Existing path | Role in the self-service flow | Existing foundation / limitation |
| --- | --- | --- |
| [templates/api-as-a-service/](../templates/api-as-a-service/README.md) | Selectable candidate: API as a Service | Defaults to starter when available; existing local foundation supported; usage metering and SDK machine-key paths, application-level production gates remain |
| [templates/internal-enterprise-tools/](../templates/internal-enterprise-tools/README.md) | Selectable candidate: Internal Enterprise Tools | Defaults to starter when available; existing local foundation supported; internal requests/approvals, application-specific integrations remain |
| [templates/mobile-saas/](../templates/mobile-saas/README.md) | Selectable candidate: Mobile SaaS | Local-first bare React Native with 27 TypeScript screens; local foundation only; production identity and native device qualification are separate |
| [templates/starter/](../templates/starter/README.md) | Reused canonical React/Express full-stack foundation and integration reference | Not a standalone category ID in the current CLI/MCP category manifest; do not invent a new ID or raw-copy the reference checkout |
| [templates/_shared/](../templates/_shared/) | Shared asset source for existing generators | Not a selectable application template |
| [templates/starter/scaffolds/](../templates/starter/scaffolds/README.md) | Existing separate scaffold library | Preserve existing scaffold workflows; not additional selectable category templates in this initial project wizard |

**Initial allowlist:** `api-as-a-service`, `internal-enterprise-tools`, `mobile-saas`. These are the three category IDs in the existing manifest, not a claim that they are already qualified for GitHub publication. The UI should derive metadata from the existing manifest-backed MCP catalog and intersect it with the fixed server-side allowlist and qualification status. Fail closed for missing, unsupported or unqualified assets; display an actionable reason. Do not offer removed categories, expansion plans, standalone React/Node/project-management scaffolds, arbitrary repository paths or new template profiles in this wizard. A standalone Starter option is out of this initial scope unless explicitly approved later using an already supported export path.

### 2.2 Existing generation contract — reuse, do not reimplement

The existing CLI supports `sapling templates list` and `sapling create --template <id> --name <name> --path <directory> --confirm`. The MCP exposes `list_category_templates` and `create_category_application`, backed by `categoryTemplates` and `categoryApplication`. Use the existing in-process generator and its reviewed plan contract; the CLI remains a reference for parity, not a shell command executed from user input. Do not write into the source template tree or copy the entire monorepo.

- Pin the source catalog snapshot/commit, manifest and asset digests, category ID, existing foundation and resolved Saplings package versions. The review must include the exact source manifest and any allowed deterministic substitutions.
- Preserve the existing default foundation: starter for API/enterprise when available, local for mobile. Expose only existing supported foundation values if the UI needs a choice. No silent downgrade from starter to local; missing default assets must be surfaced before review.
- Use existing generator substitutions, shared assets, workflow assets, dependency versions, documentation and application features. Do not add new capability toggles that synthesize code, new CI templates, business logic or another renderer. Any project-specific metadata or existing supported substitutions must appear in the reviewed artifact; repository settings and catalog registration are separate.
- The artifact must be independently consumable outside the Saplings checkout. Verify exact dependency versions, lockfile/install behavior, relative paths, required shared assets and released or explicitly approved packed SDK packages. A checkout-only build is not proof of standalone installability.
- Qualify all three existing categories against the exact generated outputs; distinguish source-publication readiness from live payments, identity, cloud deployment and native device readiness. If a template cannot qualify without source changes, record a blocker and do not enable it. No new application template is a prerequisite for this feature.

## 3. Proposed architecture and execution model

```mermaid
flowchart TD
  UI[Project wizard] --> API[Provisioning API]
  API --> AUTH[RBAC and destination policy]
  AUTH --> PLAN[Existing category selection and immutable plan]
  TEMPLATES[Existing templates manifest and assets] --> GEN
  PLAN --> DB[(Durable operation and reservation store)]
  DB --> WORKER[Provisioning worker]
  WORKER --> GEN[Existing categoryApplication and artifact store]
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
| GET /project-provisioning/templates | Existing allowlisted manifest categories, supported foundations and qualification status; no authoring |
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

Scope revision: original 100 task IDs and priorities are preserved for traceability. Existing-template integration replaces new/generalized template work; estimates are recalculated from individual rows rather than assuming prior reuse is already verified.

The original baseline was all Open. Current reconciliation is the source-level assessment after increment 23 (section 26). Partial means development remains; Verification pending means source implementation or the qualification harness is present but actual acceptance evidence is missing. Two external-only live tests are parked, not waived. No tasks are claimed closed.

| Metric | Current reconciliation |
| --- | ---: |
| Total batches | 10 |
| Total tasks | 100 |
| P0 | 74 |
| P1 | 26 |
| P2 | 0 |
| Open | 0 |
| Partial | 0 |
| Verification pending | 98 |
| Blocked (external-only, parked) | 2 |
| In progress / Closed | 0 each |
| Closed task coverage | 0% |
| Source development readiness | 98% (unverified) |
| Source readiness excluding parked blockers | 100% (98/98; unverified) |
| Estimated engineering effort | 443 hours |

Estimates are rough person-hours (implementation, review preparation and task-level tests), not elapsed time or commitments; external approval and wait time excluded. Re-estimate once contracts are reviewed.

| Batch | Workstream | Depends on | Tasks | P0 | P1 | Hours | Open | Partial | Verification pending | Blocked | Closed |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 01 | Domain architecture and contracts | — | 10 | 9 | 1 | 38 | 0 | 0 | 10 | 0 | 0 |
| 02 | Unified self-service project wizard | 01 | 10 | 9 | 1 | 38 | 0 | 0 | 10 | 0 | 0 |
| 03 | Existing template integration and source materialization | 01 | 10 | 8 | 2 | 39 | 0 | 0 | 10 | 0 | 0 |
| 04 | GitHub App authentication and authorization | 01 | 10 | 9 | 1 | 46 | 0 | 0 | 10 | 0 | 0 |
| 05 | Repository creation and initial source publication | 01,03,04 | 10 | 9 | 1 | 48 | 0 | 0 | 10 | 0 | 0 |
| 06 | Durable orchestration, persistence and recovery | 01,03,04,05 | 10 | 10 | 0 | 54 | 0 | 0 | 10 | 0 | 0 |
| 07 | CI/CD, DevSecOps and repository governance | 03,04,05,06 | 10 | 4 | 6 | 42 | 0 | 0 | 10 | 0 | 0 |
| 08 | IDP catalog, project dashboard and application handoff | 01,05,06,07 | 10 | 5 | 5 | 45 | 0 | 0 | 10 | 0 | 0 |
| 09 | Observability, audit and operational readiness | 04,06,08 | 10 | 2 | 8 | 42 | 0 | 0 | 10 | 0 | 0 |
| 10 | End-to-end qualification, rollout and release gates | 02,03,04,05,06,07,08,09 | 10 | 9 | 1 | 51 | 0 | 0 | 8 | 2 | 0 |
| **Total** | | | **100** | **74** | **26** | **443** | **0** | **0** | **98** | **2** | **0** |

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
| PSS-B01-001 | P0 | 3 | Inventory existing project, category generator, release and catalog contracts | Map existing manifest, starter/shared assets, categoryApplication and legacy routes; document read-only reuse boundaries. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B01-002 | P0 | 4 | Define provisioning request schema | Accept only allowlisted existing category IDs and supported foundation/name inputs, project and destination metadata; reject arbitrary paths, custom templates and unknown fields. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B01-003 | P0 | 4 | Define canonical provisioning plan | Bind source commit/catalog digest, template asset digests, existing foundation, generator substitutions, reviewed artifact and policy; same canonical inputs produce same digest. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Shared validation, canonical MCP artifact, typed provider/receipt and durable operation contracts; sections 19–24 |
| PSS-B01-004 | P0 | 4 | Design project and repository identity mapping | Unique project ID and provider repository ID; define reservation vs active state and ownership. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Shared validation, canonical MCP artifact, typed provider/receipt and durable operation contracts; sections 19–24 |
| PSS-B01-005 | P0 | 5 | Define provider-neutral SCM interface | Typed create, inspect, publish, policy, reconcile and capability methods with normalized outcomes. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Shared validation, canonical MCP artifact, typed provider/receipt and durable operation contracts; sections 19–24 |
| PSS-B01-006 | P0 | 4 | Define lifecycle and error taxonomy | Specify valid transitions, terminal states, retryable/permanent/unknown errors and recovery ownership. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Shared validation, canonical MCP artifact, typed provider/receipt and durable operation contracts; sections 19–24 |
| PSS-B01-007 | P0 | 4 | Define API contracts and authorization matrix | Preview, submit, status, cancel, retry and reconciliation contracts with role and scope rules. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Shared validation, canonical MCP artifact, typed provider/receipt and durable operation contracts; sections 19–24 |
| PSS-B01-008 | P0 | 3 | Define deployment and credential trust boundaries | Identify host-only secrets, allowed destinations and disabled/live/mock configurations. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B01-009 | P1 | 3 | Document architecture decisions and compatibility | Record existing-template-only scope, no new authoring/renderer, legacy workflow compatibility and separate app readiness gates. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B01-010 | P0 | 4 | Add contract and invariant tests | Schema fixtures cover invalid fields, state transitions, digest stability and provider capability errors. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Shared validation, canonical MCP artifact, typed provider/receipt and durable operation contracts; sections 19–24 |

### Batch 02 — Unified self-service project wizard

**Accountable role:** Frontend · **Dependencies:** 01 · **Estimate:** 38h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B02-001 | P0 | 4 | Add Create from template entry point | Accessible from project onboarding; existing create-record-only path remains functional. | Verification pending | PR #112 — entry point implemented; browser verification pending |
| PSS-B02-002 | P0 | 3 | Render existing application template selection | List only the three manifest-backed categories from the server allowlist with readiness/disabled reasons; no raw starter, generic scaffold or removed category choices. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B02-003 | P0 | 3 | Bind existing generator inputs | Render only supported name and foundation parameters from categoryApplication; no generic schema authoring or arbitrary new parameters. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B02-004 | P0 | 4 | Capture project name, slug and description | Normalize safely; display final slug and detect invalid/colliding identifiers. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Wizard metadata, reviewed archive, operator draft and browser/API fixtures; sections 19–24 |
| PSS-B02-005 | P0 | 5 | Implement repository destination selector | Display only server-authorized owners/installations and permitted visibility; private default. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B02-006 | P0 | 2 | Display existing template capabilities | Read-only features and supported foundation choice; do not implement capability-composition toggles or synthesize code. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B02-007 | P0 | 4 | Add plan review step | Show existing category, pinned source commit, foundation, destination, file manifest, exact substitutions, workflow policies and readiness caveats. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Wizard metadata, reviewed archive, operator draft and browser/API fixtures; sections 19–24 |
| PSS-B02-008 | P0 | 4 | Submit reviewed plan | Bind submission to digest and idempotency key; block duplicate clicks and stale review. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B02-009 | P1 | 4 | Implement wizard state and accessibility | Keyboard navigation, focus/error summary, responsive layout and safe draft restoration without secrets. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Wizard metadata, reviewed archive, operator draft and browser/API fixtures; sections 19–24 |
| PSS-B02-010 | P0 | 5 | Add wizard integration tests | Cover the three category choices, reject unsupported IDs/foundations, stale plan, denied owner, duplicate submit and legacy project creation. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Wizard metadata, reviewed archive, operator draft and browser/API fixtures; sections 19–24 |

### Batch 03 — Existing template integration and source materialization

**Accountable role:** MCP/templates · **Dependencies:** 01 · **Estimate:** 39h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B03-001 | P0 | 2 | Bind the existing application template inventory | Reuse templates/manifest.json and list_category_templates; enforce three existing category IDs, exclude shared/starter reference as standalone and reject removed categories. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B03-002 | P0 | 4 | Pin existing template source and dependencies | Bind trusted catalog commit, manifest/asset digests, category, existing foundation and exact SDK versions; reject missing, changed or unauthorized source. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing MCP materialization, pinned package/asset inventory and standalone qualification harness; sections 19–24 |
| PSS-B03-003 | P0 | 3 | Reuse existing categoryApplication generation | Call existing in-process MCP category generator using the same parameters as CLI; no new template, renderer, shell execution or raw checkout copy. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B03-004 | P0 | 4 | Validate existing foundation and asset compatibility | Require supported starter/local foundations, existing shared assets and exact package versions; no silent fallback or capability composition. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing MCP materialization, pinned package/asset inventory and standalone qualification harness; sections 19–24 |
| PSS-B03-005 | P0 | 4 | Normalize existing generated source manifest | Use existing generation plan files with canonical path, mode and hash ordering; bound count and size without a new generator. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing MCP materialization, pinned package/asset inventory and standalone qualification harness; sections 19–24 |
| PSS-B03-006 | P0 | 5 | Validate generated paths and content | Reject traversal, unsafe modes, collisions, embedded secrets, unexpected files and symlinks; never modify templates/. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing MCP materialization, pinned package/asset inventory and standalone qualification harness; sections 19–24 |
| PSS-B03-007 | P0 | 5 | Create reviewed artifact snapshot | Persist exact existing-generator output bytes or verified content-addressed references; no regeneration drift. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B03-008 | P1 | 2 | Preserve existing project metadata substitutions | Use only existing generator-supported project naming and metadata; keep IDP metadata outside application files unless explicitly part of reviewed output. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B03-009 | P1 | 5 | Qualify all three existing template outputs | Verify default and exposed existing foundations in isolated standalone install/test/build fixtures; distinguish native device and live application gates, block unqualified choices. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing MCP materialization, pinned package/asset inventory and standalone qualification harness; sections 19–24 |
| PSS-B03-010 | P0 | 5 | Test digest, provenance and archive integrity | Prove preview/publish bytes match, source unchanged, CLI/MCP parity and rejection of unsupported category/path, tampering, oversize and traversal. | Verification pending | PR #112 — CLI materialization vs exact reviewed MCP archive across all three categories; tamper, bounds, traversal, case and reserved manifest fixtures. Runtime verification pending; see section 25. |

### Batch 04 — GitHub App authentication and authorization

**Accountable role:** Security/integrations · **Dependencies:** 01 · **Estimate:** 46h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B04-001 | P0 | 5 | Define GitHub authentication modes | Prefer GitHub App installation for eligible organizations; explicitly determine supported personal-account path and permissions. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B04-002 | P0 | 5 | Configure host secret references | Load key/credential references through approved secret mechanism; never return credentials to browser or logs. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B04-003 | P0 | 5 | Implement scoped short-lived token exchange | Cache safely with expiry/refresh; isolate installations and handle revocation. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-004 | P0 | 5 | Discover and allowlist destinations | Bind owner identity to permitted installation/credential and verify authorization at request and execution time. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-005 | P0 | 4 | Implement project-create RBAC | Enforce server-side actor, team and owner authorization; reject cross-scope requests. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-006 | P0 | 4 | Enforce visibility policy | Default private, explicitly authorize public repositories and require acknowledgement/approval where configured. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-007 | P0 | 4 | Validate provider permissions and capabilities | Preflight repository administration, contents, workflows and policy permissions; show unsupported plan restrictions. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-008 | P0 | 5 | Harden outbound HTTP transport | Fixed GitHub API origin, timeouts, bounded responses, safe redirects, redaction and rate-limit classification. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-009 | P1 | 4 | Provide admin integration diagnostics | Expose sanitized readiness and installation identifiers only; document credential rotation/revocation. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Installation token lifecycle, private-only scope, current permissions and provider readiness; sections 20–24 |
| PSS-B04-010 | P0 | 5 | Test auth and isolation boundaries | Cover expired/revoked credentials, wrong installation, forbidden visibility, token leakage and unauthorized actor. | Verification pending | PR #112 — Installation isolation, expiry, permission revalidation, revocation and sanitized-error HTTP fixtures. Runtime verification pending; see section 25. |

### Batch 05 — Repository creation and initial source publication

**Accountable role:** SCM/backend · **Dependencies:** 01,03,04 · **Estimate:** 48h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B05-001 | P0 | 4 | Implement GitHub repository availability check | Distinguish absent, inaccessible, existing and unknown outcomes; never claim inaccessible names are free. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Fixed regular-file publication, exact branch/tree receipts, destination inspection and read-only reconciliation; sections 20–24 |
| PSS-B05-002 | P0 | 5 | Create private repository through authorized API | Use correct user/org endpoint for supported credential; verify returned immutable repository ID, owner and visibility. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B05-003 | P0 | 5 | Persist remote identity receipt | Store provider ID, canonical URL, owner, name and operation correlation before advancing. | Verification pending | PR #112 — development complete; see sections 10–12; runtime evidence pending |
| PSS-B05-004 | P0 | 5 | Implement safe initial source commit | Publish reviewed bytes using supported Git data or controlled equivalent; handle executable modes and initial branch semantics. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Fixed regular-file publication, exact branch/tree receipts, destination inspection and read-only reconciliation; sections 20–24 |
| PSS-B05-005 | P0 | 5 | Verify remote tree against artifact manifest | Read back commit/tree, paths and blob hashes; fail on mismatch or ambiguous result. | Verification pending | PR #112 — development complete; see sections 10–12; runtime evidence pending |
| PSS-B05-006 | P0 | 4 | Configure and verify default branch | Use configured branch, do not overwrite existing history; read back branch and commit. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Fixed regular-file publication, exact branch/tree receipts, destination inspection and read-only reconciliation; sections 20–24 |
| PSS-B05-007 | P0 | 5 | Handle name collisions and existing repos | Never adopt or overwrite a pre-existing repo automatically; require separate authorized adoption design. | Verification pending | PR #112 — development complete; see sections 10–12; runtime evidence pending |
| PSS-B05-008 | P0 | 5 | Reconcile ambiguous create/push responses | Recover only from provable operation identity; pause on uncertainty and prohibit duplicate mutation. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Fixed regular-file publication, exact branch/tree receipts, destination inspection and read-only reconciliation; sections 20–24 |
| PSS-B05-009 | P1 | 4 | Return canonical repository and clone links | Expose provider-confirmed links, commit SHA and safe error details; no credential-bearing URLs. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Fixed regular-file publication, exact branch/tree receipts, destination inspection and read-only reconciliation; sections 20–24 |
| PSS-B05-010 | P0 | 6 | Add provider contract and sandbox tests | Simulate conflicts, rate limits, timeouts and partial commits; live sandbox proves create, push and read-back. | Verification pending | PR #112 — Added lost-create and rate-limit HTTP fixtures; existing exact-tree, lost-publish reconciliation and conflict tests. Live sandbox evidence explicitly tracked under parked B10-004/005. Runtime verification pending; see section 25. |

### Batch 06 — Durable orchestration, persistence and recovery

**Accountable role:** Backend/platform · **Dependencies:** 01,03,04,05 · **Estimate:** 54h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B06-001 | P0 | 6 | Persist provisioning operation and step journal | Durable records with actor, scope, digest, timestamps, attempt, receipt, error and version. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. SQLite journal/claims, bounded authorized worker, backoff and reopen fixture; sections 20–24 |
| PSS-B06-002 | P0 | 5 | Implement project/repo reservation | Atomic uniqueness, concurrent reservation and release semantics; prevent duplicate projects and destinations. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B06-003 | P0 | 5 | Implement idempotent submit | Same key and payload return same operation; differing payload rejected; durable across restart. | Verification pending | PR #112 — development complete; see sections 10–12; runtime evidence pending |
| PSS-B06-004 | P0 | 6 | Implement worker execution and fencing | Bounded leases, compare-and-set claims, heartbeats and fencing prevent concurrent side effects. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. SQLite journal/claims, bounded authorized worker, backoff and reopen fixture; sections 20–24 |
| PSS-B06-005 | P0 | 5 | Implement state machine step sequencing | Preflight → generate → create repo → publish → policies → catalog → complete; mandatory failures block completion. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B06-006 | P0 | 5 | Implement bounded retry policy | Respect retry-after, exponential backoff and jitter; no blind retry after uncertain mutation. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. SQLite journal/claims, bounded authorized worker, backoff and reopen fixture; sections 20–24 |
| PSS-B06-007 | P0 | 6 | Implement crash recovery and reconciliation | Restart before/after side effects, recover receipts and quarantine unknown outcomes for review. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. SQLite journal/claims, bounded authorized worker, backoff and reopen fixture; sections 20–24 |
| PSS-B06-008 | P0 | 5 | Implement cancel and compensation policy | Cancel safely before side effects; preserve partial repos by default; destructive cleanup requires separate explicit authorization. | Verification pending | PR #112 — development complete; see sections 10–12; runtime evidence pending |
| PSS-B06-009 | P0 | 5 | Implement supported database migrations | Cover active SQLite/Postgres deployment paths or explicitly gate unsupported runtime; test upgrade and restart. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. SQLite journal/claims, bounded authorized worker, backoff and reopen fixture; sections 20–24 |
| PSS-B06-010 | P0 | 6 | Add concurrency and fault-injection tests | Crash at each boundary, concurrent workers, replay, cancellation and storage outage; prove no duplicate repo or commit. | Verification pending | PR #112 — All five stage process-kill fixtures (including interruption inside atomic registration), concurrent claims/replay and SQLite lock/outage readiness tests; rollback handling persists durable receipts only. Runtime verification pending. See section 26. |

### Batch 07 — CI/CD, DevSecOps and repository governance

**Accountable role:** DevSecOps · **Dependencies:** 03,04,05,06 · **Estimate:** 42h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B07-001 | P0 | 3 | Reuse existing generated CI workflows | Preserve existing workflow assets emitted by categoryApplication; validate syntax, least privilege and standalone locked install/build/test; report gaps rather than author new templates. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing workflow preflight, branch governance read-back and commit-bound observation; sections 19–24 |
| PSS-B07-002 | P0 | 3 | Validate existing generated security gates | Inspect existing security assets and required applicable checks; enforce provider-side policy; no duplicate or new template workflows. Missing mandatory gates block qualification. | Verification pending | PR #112 — Native live gate requires independent Ed25519-signed snapshot-bound SAST/SCA/secrets/IaC/container evidence and exact required CI checks; fixtures reject missing, tampered, revoked or expired receipts. Independent actual scan execution is still required. Runtime verification pending; see section 25. |
| PSS-B07-003 | P0 | 4 | Define workflow credential and action policy | Pin third-party actions per policy, minimize token permissions and prohibit embedded secrets. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing workflow preflight, branch governance read-back and commit-bound observation; sections 19–24 |
| PSS-B07-004 | P1 | 5 | Apply repository rulesets/branch protection | Use provider capability and subscription-aware policy; verify enforcement or report explicit blocker. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing workflow preflight, branch governance read-back and commit-bound observation; sections 19–24 |
| PSS-B07-005 | P1 | 5 | Assign repository team access | Apply least privilege for authorized teams; verify effective access and report unsupported personal-account operations. | Verification pending | PR #112 — increment 8; see section 16; runtime evidence pending |
| PSS-B07-006 | P1 | 3 | Apply existing ownership and contribution assets | Preserve existing reviewed contribution files; apply authorized team mappings in repository settings; if CODEOWNERS is required but absent, report a policy blocker instead of inventing a template. | Verification pending | PR #112 — Host CODEOWNERS policy blocks missing/empty/oversize reviewed files, verifies provider errors and enforced code-owner reviews; contribution assets remain unchanged. Runtime verification pending; see section 25. |
| PSS-B07-007 | P1 | 4 | Configure repository metadata | Apply description, topics and approved settings; read back actual settings. | Verification pending | PR #112 — increment 9; see section 17; runtime evidence pending |
| PSS-B07-008 | P1 | 5 | Connect GitHub evidence to generated repository | Extend fixed-repo evidence safely with verified per-project bindings; preserve existing evidence behavior. | Verification pending | PR #112 — Existing catalog refresh resolves registered immutable project binding, rechecks repository identity and commit through App, preserves legacy resolver for unrelated components; fixture covers scope/identity mismatch. Runtime verification pending; see section 25. |
| PSS-B07-009 | P1 | 5 | Track initial CI run evidence | Record commit-bound workflow result separately from provisioning; distinguish pending/failed/skipped from success. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing workflow preflight, branch governance read-back and commit-bound observation; sections 19–24 |
| PSS-B07-010 | P0 | 5 | Verify mandatory policy and workflow files | Test missing permissions, unsupported rules, invalid YAML, secrets and required-policy failure; no false compliance. | Verification pending | PR #112 — Malformed/duplicate YAML, unpinned container, overbroad permissions, existing secret tests and required ownership-policy read-back failure fixtures. Runtime verification pending; see section 25. |

### Batch 08 — IDP catalog, project dashboard and application handoff

**Accountable role:** Platform/frontend · **Dependencies:** 01,05,06,07 · **Estimate:** 45h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B08-001 | P0 | 5 | Finalize internal project record | Activate reserved project only with required remote and policy receipts; preserve legacy internal-only semantics. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B08-002 | P0 | 5 | Register software catalog component | Bind canonical repository ID, URL, existing category ID, source commit, foundation, artifact digest, owner and lifecycle. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B08-003 | P0 | 4 | Associate developer team and ownership | Use existing team registry and authorization boundaries; reject invalid team or cross-project mappings. | Verification pending | PR #112 — increment 8; see section 16; runtime evidence pending |
| PSS-B08-004 | P0 | 5 | Ensure catalog registration is idempotent | Retry registration without duplicating project/component/team associations; recover partial writes. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B08-005 | P1 | 4 | Display project overview and repository link | Show real repository, template, commit, ownership and provisioning status; distinguish mock from live. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing CatalogComponentStore/DeveloperTeams, scoped project overview and golden-path/readiness handoff; sections 21–24 |
| PSS-B08-006 | P1 | 5 | Expose operation history and progress | Show durable step status, attempts, timestamps, failure reason and safe recovery action. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing CatalogComponentStore/DeveloperTeams, scoped project overview and golden-path/readiness handoff; sections 21–24 |
| PSS-B08-007 | P1 | 4 | Add retry/cancel/reconcile controls | Role-aware controls reflect server state and disable disallowed actions; explicit confirmation for consequential operations. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing CatalogComponentStore/DeveloperTeams, scoped project overview and golden-path/readiness handoff; sections 21–24 |
| PSS-B08-008 | P1 | 4 | Connect application golden-path handoff | Offer existing release/tenant/application lifecycle after provisioning; do not silently deploy infrastructure. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing CatalogComponentStore/DeveloperTeams, scoped project overview and golden-path/readiness handoff; sections 21–24 |
| PSS-B08-009 | P1 | 4 | Connect quality and operational readiness views | Surface verified CI/security status and missing runtime/tenant setup separately. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Existing CatalogComponentStore/DeveloperTeams, scoped project overview and golden-path/readiness handoff; sections 21–24 |
| PSS-B08-010 | P0 | 5 | Test catalog and dashboard isolation | Verify registration, replay, cross-project access, mock labeling and partial failure visibility. | Verification pending | PR #112 — In-memory registered project browser fixture covers successful handoff, project switching, viewer scope denial, governance failure invisibility in catalog, overview fetch failure and retry, immutable repository evidence and mock separation. Runtime verification pending. See section 26. |

### Batch 09 — Observability, audit and operational readiness

**Accountable role:** SRE/security · **Dependencies:** 04,06,08 · **Estimate:** 42h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B09-001 | P0 | 4 | Add structured audit events | Record actor, action, scope, plan digest, operation, result and remote receipt for all mutations. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Append-only scoped journal, bounded storage, shared telemetry and diagnostics; sections 20–24 |
| PSS-B09-002 | P0 | 4 | Enforce redaction and data minimization | Tests show credentials, private keys, sensitive parameters and source contents are absent from logs/events. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Append-only scoped journal, bounded storage, shared telemetry and diagnostics; sections 20–24 |
| PSS-B09-003 | P1 | 4 | Add provisioning metrics | Count results, latency, retries, queue age, reconciliation and policy failures with bounded labels. | Verification pending | PR #112 — Existing OpenTelemetry meter exports persisted operation counts, queue age, retry and uncertain governance attempts with fixed labels and shutdown callback cleanup. Runtime verification pending; see section 25. |
| PSS-B09-004 | P1 | 4 | Add distributed tracing | Correlate UI/API/worker/provider calls without putting secrets or source into spans. | Verification pending | PR #112 — increment 8; see section 16; runtime evidence pending |
| PSS-B09-005 | P1 | 4 | Add operational alerts and dashboard | Document alert thresholds for queue stalls, unknown outcomes, provider auth/rate limits and failures. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Append-only scoped journal, bounded storage, shared telemetry and diagnostics; sections 20–24 |
| PSS-B09-006 | P1 | 4 | Implement worker readiness and health | Report queue/database/provider configuration state without leaking credentials. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Append-only scoped journal, bounded storage, shared telemetry and diagnostics; sections 20–24 |
| PSS-B09-007 | P1 | 5 | Define artifact and operation retention | Enforce bounded artifact retention with active-operation pinning, audit retention and safe cleanup. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. Append-only scoped journal, bounded storage, shared telemetry and diagnostics; sections 20–24 |
| PSS-B09-008 | P1 | 4 | Write operator recovery runbook | Cover collisions, ambiguous outcomes, partial repos, expired credentials, retries and escalation. | Verification pending | PR #112 — development complete; see sections 10–12; runtime evidence pending |
| PSS-B09-009 | P1 | 4 | Write configuration and onboarding guide | Document setup, permissions, secret references, mock/live switch and sandbox setup. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B09-010 | P1 | 5 | Test observability and operational failure paths | Verify redaction, metrics, trace correlation, readiness and alerts in representative failures. | Verification pending | PR #112 — Local real NodeSDK HTTP/JSON exporter fixture covers trace parentage and correlated failure logs, queue/retry/policy/alert metrics, alert firing/resolution/deduplication, storage unavailability and credential/identifier redaction. Production collector/notification configuration and runtime verification pending. See section 26. |

### Batch 10 — End-to-end qualification, rollout and release gates

**Accountable role:** QA/platform · **Dependencies:** 02,03,04,05,06,07,08,09 · **Estimate:** 51h

| Task ID | Priority | Hours | Engineering task | Acceptance / verification | Status | Evidence |
| --- | --- | ---: | --- | --- | --- | --- |
| PSS-B10-001 | P0 | 5 | Create deterministic mock SCM provider | Emulate create, push, policy, reconcile and failure contracts without network; clearly mark receipts mock. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B10-002 | P0 | 6 | Run browser-to-backend mock golden path | Exercise all three existing category choices using their real generator outputs, review, submit and register; no mock application templates. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. All-category Playwright, restart and bounded load fixtures; sections 22–24 |
| PSS-B10-003 | P0 | 6 | Run browser negative and authorization suite | Cover unsupported/custom templates, arbitrary paths, disallowed foundations, cross-scope access, unsafe output, duplicate submission, stale plan and policy rejection. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. All-category Playwright, restart and bounded load fixtures; sections 22–24 |
| PSS-B10-004 | P0 | 6 | Run live GitHub sandbox golden path | For each of the three existing categories intended for enablement, create private repo from its qualified default output, verify exact bytes and catalog receipt; block unverified categories. | Blocked | Parked by scope decision — external-only release blocker; see [parked register](project-self-serve-parked.md). |
| PSS-B10-005 | P0 | 5 | Run live permission and failure scenarios | Exercise missing permissions, collision, rate-limit/timeout recovery and required policy failures without touching production repos. | Blocked | Parked by scope decision — external-only release blocker; see [parked register](project-self-serve-parked.md). |
| PSS-B10-006 | P0 | 5 | Run restart and persistence qualification | Restart API/worker at each boundary against supported durable stores; verify recovery and data consistency. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. All-category Playwright, restart and bounded load fixtures; sections 22–24 |
| PSS-B10-007 | P1 | 5 | Run performance and accessibility qualification | Measure realistic concurrent requests, large valid templates, keyboard navigation and screen-reader labels. | Verification pending | PR #112 — source implementation/fixture complete within fixed initial scope; runtime and external qualification unverified. All-category Playwright, restart and bounded load fixtures; sections 22–24 |
| PSS-B10-008 | P0 | 5 | Run regression suite for existing console | Confirm legacy onboarding, CLI/MCP category generation, scaffold previews/downloads, evidence, catalog, tenancy and application lifecycle remain intact; no changes to templates/. | Verification pending | PR #112 — Explicit isolated-checkout regression runner executes workspace build/test, provisioning Node/browser and legacy/golden-path browser suites; results must be recorded from actual execution. Runtime verification pending; see section 25. |
| PSS-B10-009 | P0 | 4 | Implement feature flags and rollout gates | Default live provisioning off until verified; restrict to qualified existing categories and approved destinations; kill switch preserves operation history. | Verification pending | PR #112 — source development complete; verification and any live gate pending; sections 13–15 |
| PSS-B10-010 | P0 | 4 | Publish release evidence and reconcile tracker | Attach commit/test evidence and live receipt IDs; leave unverified or external-blocked tasks open; obtain release sign-off. | Verification pending | PR #112 — Commit-bound regression evidence runner records pass/fail/not-run, checkout integrity and explicit not-approved release state; actual runtime results and live receipts/sign-off are pending, not development closure evidence. Runtime verification pending; see section 25. |

## 6. Delivery sequence and release milestones

| Milestone | Batches | Exit gate |
| --- | --- | --- |
| M1 — Design foundation | 01 | Approved contracts, security boundaries and compatibility plan |
| M2 — Reviewable creation experience | 02, 03, 04 | Wizard selects a qualified existing category, exact source preview and authorized destination; no new template or live mutation required |
| M3 — Core provisioning | 05, 06 | Durable mock end-to-end with remote receipt reconciliation; live provider code and permission checks ready for qualification |
| M4 — Governed project registration | 07, 08 | Required policy checks, catalog association and developer-visible recovery status |
| M5 — Operational release | 09, 10 | Regression, security, live sandbox, runbooks, feature flag and sign-off evidence |

Suggested implementation order: Batch 01 first; Batches 02–04 may progress concurrently after contracts. Build Batch 05 against the mock provider contract while Batch 06 develops persistence/worker fencing. Integrate mandatory policy and catalog stages before enabling live qualification. Keep production live mode disabled until release approval.

## 7. Acceptance test matrix and external prerequisites

| Scenario | Required result | Task evidence |
| --- | --- | --- |
| Each qualified existing category and authorized private destination | One actual new repository; exact reviewed source at verified commit; one registered project | B05-010, B08-010, B10-004 |
| Duplicate submit / concurrent workers | Same operation and one remote repository/commit; mismatched key rejected | B06-003, B06-010 |
| Unauthorized owner/team or public request | Rejected before remote mutation; audited | B04-010, B10-003 |
| Existing repository name | No overwrite/adoption/deletion; visible conflict | B05-007 |
| Unsupported template ID, path or foundation | Reject before remote mutation; no new or external template accepted | B02-010, B03-010, B10-003 |
| Missing source assets, SDK packages or mandatory existing CI/security checks | Report blocker and disable affected category; no new template or silent downgrade | B03-004, B03-009, B07-010 |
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
- [ ] A developer completes real browser-to-GitHub flows for each existing category intended for enablement in a sandbox; remote repository and tree are independently read back. All three categories are targeted; any blocked category remains visibly disabled and prevents full-scope completion.
- [ ] Existing template outputs, CLI/MCP parity and standalone installation are qualified, with no new application templates, new scaffold profiles or changes under templates/ introduced by this initiative.
- [ ] Fault, authorization, concurrency, restart, cancellation and regression suites pass on supported runtime configurations.
- [ ] Mock/live distinction, redaction, feature flags, worker readiness, audit and runbook verified.
- [ ] Tracker totals reconcile; owners record exact commit, commands/results and live verification references. No undocumented partials or external blockers hidden by percentage metrics.
- [ ] Release approver authorizes live enablement for specific destinations. No deployment or production infrastructure is implicitly provisioned.

## 9. Implementation increment — reviewed source and durable simulation

PR [#112](https://github.com/snrakshith/saplings/pull/112) now introduces the first integration slice. The current implementation is deliberately **not live GitHub provisioning**.

| Component | Implementation | Remaining verification / development |
| --- | --- | --- |
| Shared contract | Fixed existing categories, default foundations, private destination and review/operation contracts | Full API/state model, provider interface and qualification policy |
| Wizard | Separate project-onboarding panel, manifest review and explicitly labeled simulation history | Full accessibility, route/browser tests, live publishing and recovery controls |
| Template reuse | In-process categoryApplication, existing parseGenerationFiles, snapshot and per-file digest | Standalone install qualification, explicit secret scanning, all asset limits and CLI parity |
| SQLite review store | Expiring actor-bound reviews with exact source bytes, bounded capacity and idempotent durable mock history | Live worker leases, reservations, persistent step journal, reconciliation, retention and Postgres |
| Mock execution | Atomic deterministic mock receipt and simulated stages; no SCM network or active project/catalog writes | Real provider contract, actual GitHub creation/publish/verify, mandatory governance and catalog registration |
| Authorization | Existing console admin middleware and explicit allowlisted private owner; emergency actors denied | GitHub App authentication, real installation authorization and provider permissions |

Host configuration: `SAPLINGS_CONSOLE_PROJECT_OWNERS` is a JSON array of example/approved owner names (no credentials); `SAPLINGS_CONSOLE_MOCK_PROJECT_PROVISIONING=1` opts into simulation. The default is no owners and simulation disabled. Do not mistake the configured owner list for verified GitHub authorization. No live mode is exposed.

Implemented routes: GET `/project-provisioning/options`, POST `/project-provisioning/preview`, GET/POST `/project-provisioning/mock-operations`. These are interim simulation contracts; the final live operations API in section 3 remains planned. Reviews expire after 15 minutes; a maximum of 32 current review snapshots and 1,000 simulated operation records are retained; no automatic remote writes, deletes or deployments occur.

Verification command after building workspace dependencies and console: `pnpm --filter @saplings/console build` then `pnpm --filter @saplings/console test:project-self-service`. The suite covers category validation, source path safety, deterministic generation and durable mock replay/isolation. Test execution and CI evidence pending; repository source inspected through GitHub, no local full checkout or pnpm available in the implementation environment. No tasks are Closed on the basis of unexecuted tests.

## 10. Implementation increment 2 — GitHub provider and gated live execution

PR #112 adds an injectable GitHub App organization provider, short-lived installation token exchange, fixed-origin bounded transport, private repository creation, initial Git tree/commit publication with non-force branch update, exact Git blob/tree read-back, basic branch protection, and durable live operation stages with atomic project/component/provenance registration. The existing auto-init README commit is deliberately used to initialize GitHub's Git database; the generated source replaces its tree in the next commit. No pre-existing repository is adopted.

The production bootstrap **does not enable the provider**. The route factory accepts a host-injected provider and snapshot digest qualification map for controlled integration only; no real repository is created by this PR. Organization installations require all-repository access and administration, contents and workflows write permissions; personal-account provisioning remains unsupported. The initial policy protects reviews, admin enforcement, force pushes and deletion; status-check rules, teams and independent policy qualification are still pending. Catalog ownership is a project-local label, not a team authorization grant.

Live execution currently uses explicit admin advance requests, not a background worker. SQLite transactions reserve project/destination, persist RUNNING before effects and record steps; duplicate/uncertain writes are never automatically replayed. Stranded RUNNING and reconciliation-required operations require investigation; safe reconciliation, lease/worker lifecycle and reservation release remain open. The legacy project path is not yet reservation-aware; final registration fails atomically on conflict. Mandatory security scanning and standalone template qualification remain release gates. Full build, fixture execution and sandbox testing were not executed in this connector environment. New tests cover qualification, replay, concurrency, registration and uncertain outcomes using a fake provider, not live evidence.

## 11. Implementation increment 3 — recovery and operational safeguards

Added actor-scoped status and diagnostics, safe bounded requeue for failed read-back/local registration (not create/publish/govern), backoff, pre-effect cancellation reservation release, legacy project reservation check, and fresh policy verification at catalog registration. Uncertain or stranded remote mutations remain quarantined. Operator notes are at [provisioning README](../console/src/server/projects/provisioning/README.md). Restart/worker fencing, GitHub sandbox integration, complete policy checks, external team assignment, source qualification, monitoring export and runtime test evidence remain outstanding. No template assets changed.

## 12. Implementation increment 4 — provider contract fixtures and development reconciliation

Added injected HTTP GitHub contract fixtures for approved private repository creation, exact tree publication, non-force branch updates, read-back policy validation, denied installation, existing-name collision and tampered tree/policy. No remote calls occur in these fixtures. Test command includes all three self-service suites. These fixtures have not been executed in this environment (GitHub DNS unavailable, no workspace checkout or pnpm). The following task statuses record completed source-level development only: receipt storage, exact source read-back, collision refusal, idempotent submit, safe cancellation and configuration/recovery notes as applicable. Verification pending is not Closed and is not evidence of a successful live operation. Tasks with broader unmet acceptance remain Partial or Open.

## 13. Increment 5 — durable full mock pipeline

The original quick simulation remains available. A new isolated SQLite-backed mock SCM provider implements the same create/publish/verify/govern contract as GitHub. It stores immutable mock repository IDs, deterministic commit and file manifest, verifies policy, rejects collisions, and records mock registration separately from active projects and live provenance. The same five-stage engine is used in both modes, with distinct operation tables and provider selection. The mock route advances the bounded state machine automatically in one request; no network, deployment, live credentials, real repositories or active catalog records. Known failed mock steps may be replayed via the idempotent provider with a bounded attempt limit; stranded RUNNING records remain quarantined pending restart recovery. Tests are added for all three real existing template categories, actor isolation, replay and no live side effects; not executed here.

## 14. Increment 6 — go-live boundary, qualification and provider replacement register

The mock pipeline now clears only its own artifacts and supports bounded recovery of stale mock claims after a 60-second grace period (no automatic live mutation replay). Added immutable policy version in the plan digest, conservative workflow YAML/third-party action pin/credential checks, existing source preflight in preview and live submit, and a host-only GitHub App configuration factory. Prior schema-1 review digests are intentionally stale and must be reviewed again; existing live operations from the earlier unenabled integration are not automatically migrated/replayed.

Default remains disabled; mock mode uses the existing flag. Live startup is explicit, sandbox-only by configuration and independently qualified per exact snapshot digest; a missing gate fails closed. The local preflight is not a full SAST/SCA/secret scanner, and external action pins missing from existing templates are explicit blockers, not a reason to modify templates. Production rollout still requires actual qualification, provider audit, and security review. No real GitHub resources were created in this iteration.

| Replacement / external dependency | Development path | Go-live requirement |
| --- | --- | --- |
| SCM | Durable SQLite mock SCM / GitHub App adapter via ScmProvider | Approved dedicated organization/App, key secret file, installation mapping and verified permissions |
| Template qualification | Existing MCP output and local policy preflight | Clean standalone builds, package registry/lockfile access, full security scans, native device qualification where applicable; approve exact snapshot digest |
| Source/branch verification | Mock manifest and policy; GitHub remote Git tree and protection read-back | Live private-repo plan entitlement and actual remote receipts |
| Persistence | Existing SQLite console, isolated mock tables, durable stage journal | Existing production storage/backup; PostgreSQL cutover is separately gated and not implemented here |
| Identity / ownership | Console admin, owner allowlist, project-local label | Existing identity/team mapping and live least-privilege team assignment remain development work |
| CI evidence | Local preflight, not actual workflow execution | GitHub Actions read permission, commit-bound evidence and mandatory status checks still need implementation |
| Execution/recovery | Explicit advance and full mock execution; stale mock recovery | Autonomous live worker/lease fencing and safe live reconciliation remain development work |
| Monitoring | Actor-scoped queue diagnostics and operation journal | Metrics export, traces, alert sink and integration tests remain development work |

Environment configuration:
- `SAPLINGS_CONSOLE_MOCK_PROJECT_PROVISIONING=1` and `SAPLINGS_CONSOLE_PROJECT_OWNERS` (JSON array): mock workflow only.
- `SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING=1`, `SAPLINGS_CONSOLE_PROJECT_SANDBOX_APPROVED=1`, `SAPLINGS_CONSOLE_PROJECT_GITHUB_APP_ID`, `SAPLINGS_CONSOLE_PROJECT_GITHUB_KEY_FILE` (owner-readable RSA key file with no group/other permissions), `SAPLINGS_CONSOLE_PROJECT_GITHUB_INSTALLATIONS` (owner -> installation ID JSON), `SAPLINGS_CONSOLE_PROJECT_QUALIFICATIONS` (category -> independently approved snapshot SHA-256 JSON). Setting a flag is not verification; keep it off until the external gates are satisfied.
- Do not commit secrets or real qualification approvals to this repository. The production operator must provide and rotate secret references outside source control.

## 15. Development reconciliation and go-live handover

Added API-level Vitest coverage for the actual admin console router, real generator outputs, all three mock application paths, owner/role rejection, idempotency, disabled live mode and legacy project creation. Added explicit standalone qualification runner at `console/tools/acceptance/project-self-service/qualify.mjs`: creates disposable generated apps from the existing templates, runs locked install/test/build and records snapshot digest and per-category outcomes. Run only in an isolated disposable build environment with trusted existing source and registry access. Missing lockfiles/packages or failing builds are blockers, not silently regenerated templates. Added unique claim IDs for stage fencing, rather than using a timestamp as identity.

Development complete means implementation exists against the defined local contract; it is not verified or production-ready. External-only items are Blocked with a named gate. A task with both outstanding development and a live dependency stays Partial, with the live dependency noted here. The tracker does not pretend that replacing a mock alone will finish genuinely missing work.

| Task / area | Status of external dependency |
| --- | --- |
| PSS-B03-009 | Standalone runner added; package registry, clean build, native qualification external; no success claimed |
| PSS-B04-001–010 | GitHub App key, approved isolated org/installation, real permission/revocation behavior require live validation; actor/team mapping and credential diagnostics still incomplete |
| PSS-B05-001–010 | GitHub API sandbox required; ambiguous real writes remain quarantined, not recovered automatically |
| PSS-B06-004/007 | Unique claims and mock recovery added; autonomous live worker, cross-process heartbeat/lease and trusted remote reconciliation still need development |
| PSS-B07-001–010 | Preflight added; existing full scanner execution, mandatory CI checks, team assignment and commit-bound evidence not yet fully integrated |
| PSS-B08-003/008/009 | Team ownership mapping, golden-path handoff and CI/security readiness dashboard need further development, not just credentials |
| PSS-B09-003–010 | Queue diagnostics and runbook available; external telemetry sink, metrics export, distributed tracing and alert delivery integration remain |
| PSS-B10-004 | BLOCKED — approved disposable GitHub organization, App credentials, verified category snapshots and real remote receipts |
| PSS-B10-005 | BLOCKED — approved isolated GitHub sandbox, permission and fault scenario authorization |
| PSS-B10-006–008 | Restart/performance/accessibility/regression verification requires runnable checkout and workspace dependencies; missing test coverage remains development work |

Commands for qualification (not executed here):
- `pnpm --filter @saplings/console build`
- `pnpm --filter @saplings/console test:project-self-service`
- `pnpm exec vitest run tests/console-project-self-service-api.test.mjs`
- `pnpm --filter @saplings/console qualify:project-self-service` in an isolated disposable build environment.

The direct GitHub checkout failed with DNS resolution error in the implementation environment; pnpm is not installed. All fixture results and standalone/live qualification remain unverified. No template source changed.

## 16. Increment 8 — governance, ownership and commit-bound evidence

Added host-approved GitHub organization-to-team mapping with repository write role and read-back, required status-check contexts and strict enforcement, and Actions read permission with bounded commit-filtered workflow evidence. Native sandbox startup now additionally requires `SAPLINGS_CONSOLE_PROJECT_GITHUB_TEAMS` (owner -> approved team slug JSON) and `SAPLINGS_CONSOLE_PROJECT_REQUIRED_CHECKS` (nonempty check context JSON array); the GitHub App must have members read and Actions read. These are external go-live bindings, not changes to application templates. CI status summarizes observed runs only; missing required checks, full scanner evidence and deployment readiness remain separate.

Live catalog registration now creates the project-local owners team through the existing DeveloperTeams contract inside the same transaction and associates the component with that team. Team permissions do not grant additional project/environment access; GitHub team membership remains externally governed. Added commit CI evidence route/UI, fixed-label SCM tracing using existing observability utilities, queue age and uncertain outcome alert indicators. External metric exporter, alert delivery, automated live worker and full browser/runtime qualification remain open. Tests are not executed.

## 17. Increment 9 — scheduler, metadata and load fixture

Added a bounded polling scheduler with injected authorization callback, serialized ticks, SQLite claim fencing, readiness and graceful shutdown. Native startup schedules only the durable mock provider; live operations still require explicit fresh administrative authorization per stage. Running/unknown mutations are never selected for background retry. Mock scheduling covers queued jobs after restart. Added configured metadata settings/topics and remote read-back to native sandbox governance, plus a bounded concurrent-worker load fixture measuring 12 mock projects with 128 KiB artifacts. Wizard error focus and busy state improve keyboard/screen-reader behavior; real browser accessibility/performance evidence remains pending.

The external replacement register in section 14 and section 15 is historical; latest increments add team mapping, required check contexts, CI read-back, tracing and mock scheduling. Missing external inputs must be supplied at deployment, not committed. Unimplemented requirements (autonomous live authorization/reconciliation, full security tooling, independent CI status/check mapping qualification, browser/accessibility and integration evidence) are not marked complete.

## 18. Increment 10 — request/worker arbitration and one-click live flow

Mock requests now return the actual durable state when the scheduler wins a stage claim rather than report a false conflict; actor-scoped status can be refreshed. The UI's explicit Create & Publish confirmation advances up to five sequential stages via separately authorized requests, stops at non-queued outcomes, refreshes read-only state on errors, and supports explicit resume. This is not autonomous live scheduling: closing the page stops further client advancement and unknown mutations are not replayed. Independent browser tests remain pending.

## 19. Increment 11 — package reuse and exact reviewed source

Reused @saplings/validations strict schema, @saplings/mcp categoryApplication, parseGenerationFiles and createSourceArchive for canonical reviewed assets, version inventory, archive download with browser SHA-256 verification and regular-file-only policy. Project description is optional metadata and is included in the reviewed digest; it does not modify generated template code. Added exact Saplings dependency comparison to the existing catalog, template asset digest, approved foundation/substitution display and explicit Docker action pin checks. The existing @saplings/security runScan is invoked only by the isolated qualification command, before package installation; it reports executed/not-executed scanners, coverage and severity counts. Heuristic scanner output is not full external SAST/SCA attestation. No template files changed. Added workspace dependency and lockfile link.

## 20. Increment 12 — provider lifecycle, reconciliation and reusable telemetry

Added short-lived installation token caching with permission revalidation and revocation handling, read-only readiness and ambiguous availability classification, bounded retry-after parsing, durable receipt and candidate-commit checkpoints, lease/heartbeat and unique claim IDs, versioned stage event journal, actor-scoped event API and read-only reconciliation with known immutable repository identity. No create replay or adoption from name; ambiguous create without receipt remains blocked pending independently trusted audit evidence. Reconciliation of publish requires the exact persisted candidate commit and full tree verification; governance requires policy and source read-back. Existing @saplings/observability meter and tracing are used for provider calls and latency with fixed labels. Existing console maintenance purges expired reviews. The source-level code is added; runtime fault qualification is pending.

## 21. Increment 13 — reuse catalog and project handoff

Integrated actual existing CatalogComponentStore and DeveloperTeams registration inside the atomic transaction rather than duplicating component SQL. Initial remote evidence is stored in the existing catalog evidence table after verified Git tree/policy read-back; license remains unknown. Added scoped project provisioning overview and commit-bound CI observations in durable operation metadata, with project catalog, existing golden-path and readiness handoffs, no automatic deployment. Wizard non-secret draft preferences use operator-scoped session storage; source/credentials/description/digest/idempotency keys are not stored. Added source-level reconciliation fixture for lost publish response and atomic catalog evidence. Native live provider remains disabled by default; this does not attest CI or production deployment.

## 22. Increment 14 — bounded background live authorization and acceptance fixtures

Implemented optional host-managed live worker using the same durable engine and current authorization callback, with ten-minute HMAC-bound approvals for authenticated local admin only; rotating the stable host credential invalidates grants. SSO continues to require fresh authorized requests, no offline privilege escalation. Explicit `SAPLINGS_CONSOLE_PROJECT_BACKGROUND_LIVE=1` requires the already approved live sandbox provider and stable host admin credential; defaults off. Polling/resume UI and graceful drain wired. Added real Playwright fixture using the existing console and all three templates, mobile viewport, keyboard actions, duplicate submission and accessible stale-review errors. Added durable SQLite reopen at every stage and approval expiry/rotation tests. Tests are written, not executed. No production resources created.

## 23. Iteration log and evidence template

| Date | Batch / task | PR / commit | Change and acceptance evidence | Remaining gap / blocker | Status |
| --- | --- | --- | --- | --- | --- |
| 2026-12-08 | Planning baseline | This document | Static source inspection; task backlog created | All integration tasks open; no live provisioning performed | Open |
| 2026-12-08 | Scope revision — existing templates only | This document | Verified category manifest and CLI/MCP generator; narrowed scope and revised task estimates while preserving IDs | All integration tasks still open; independent standalone and live qualification pending | Open |

| 2026-12-08 | Increment 1 — reviewed source and simulation | PR #112 | Existing-template wizard, preview contracts, durable SQLite review and mock records; tests added | Live GitHub, worker, policy and catalog integration pending; tests not executed | Partial |

| 2026-12-08 | Increment 2 — SCM and live execution | PR #112 | Injectable GitHub provider, stage journal, reservation, registration and failure fixtures | Production enablement, independent security/qualification, worker/reconciliation and test execution remain | Partial |

| 2026-12-08 | Increment 3 — recovery and operational safeguards | PR #112 | Safe read-only retry, pre-effect release, diagnostics, fresh governance check, runbook | Full build, live qualification, crash/worker and policy verification still pending | Partial |

| 2026-12-08 | Increment 4 — provider contract tests and tracker reconciliation | PR #112 | Added HTTP fixtures and reconciled completed source-level development | Tests not executed; live provider not enabled | Verification pending |

| 2026-12-08 | Increment 5 — full mock pipeline | PR #112 | Same stage engine with durable isolated mock SCM and registration; all-category integration fixture | Runtime build and test execution, crash recovery and production activation pending | Partial |

| 2026-12-08 | Increment 6 — qualification and go-live boundary | PR #112 | Isolated mock recovery, local policy preflight, explicit host-only provider selection and replacement register | Independent test execution, live qualification and remaining development listed above | Partial |

| 2026-12-08 | Increment 7 — development and go-live reconciliation | PR #112 | Unique claim IDs, full API fixture, standalone qualification runner, external dependency register | Build/test evidence and remaining development listed in section 15 | Partial |

| 2026-12-08 | Increment 8 — governance and ownership | PR #112 | Team mapping, required checks, atomic team registration, Actions evidence, tracing and queue alerts | Live permissions and runtime tests pending | Partial |

| 2026-12-08 | Increment 9 — worker and metadata | PR #112 | Mock scheduler, host lifecycle, repository metadata verification, load fixture and accessibility improvements | Live scheduler authorization, full runtime and browser verification pending | Partial |

| 2026-12-08 | Increment 10 — request/worker arbitration | PR #112 | Shared durable status on mock claim conflict, bounded one-click live sequence and resume | Browser/runtime evidence and autonomous live authorization/reconciliation pending | Partial |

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

## 24. Increment 15 — historical hardening and development reconciliation (superseded by section 25)

Target: at least 90% source development in each batch, not 90% verified production readiness. No task IDs, scope, acceptance criteria or hours removed. This pass promotes 50 previously Partial rows to Verification pending on source inspection only; remaining rows name concrete gaps. The two external-only sandbox tests remain Blocked. Live defaults off.

| Batch | Source implementation / fixture ready | Remaining development | External-only blockers |
| --- | ---: | ---: | ---: |
| 10 | 6/10 (60%) | 2 | 2 |
| 01 | 10/10 (100%) | 0 | 0 |
| 02 | 10/10 (100%) | 0 | 0 |
| 03 | 9/10 (90%) | 1 | 0 |
| 04 | 9/10 (90%) | 1 | 0 |
| 05 | 9/10 (90%) | 1 | 0 |
| 06 | 9/10 (90%) | 1 | 0 |
| 07 | 6/10 (60%) | 4 | 0 |
| 08 | 9/10 (90%) | 1 | 0 |
| 09 | 8/10 (80%) | 2 | 0 |
| Total | 85/100 | 13 | 2 |

Source-level readiness excluding the two external-only tasks: 85/98. Not all batches meet the target. Qualification and regression runs, even where harness development exists, are still mandatory.

### Reuse decisions

| Existing module/package | Actual integration |
| --- | --- |
| @saplings/mcp | Existing category inventory, generator, regular-file validator, deterministic source archive and exact package snapshot |
| @saplings/validations | Strict allowlisted request schema |
| @saplings/security | Existing runScan in isolated standalone qualification harness; no new scanner |
| @saplings/observability | Existing meter, counters, histograms and provider spans |
| Existing catalog, team and access modules | Atomic component/team registration, repository receipt, scoped project access |
| Existing console/golden path and readiness views, Playwright | Wizard entry, handoff, browser acceptance |
| SDK workflows | Inspected; tenant-scoped contract is not a safe replacement for global console provisioning operations |

### Supported policy and transitions

Initial release is organization GitHub App, private repositories only, provider-defined default branch, regular generated UTF-8 files with Git mode 100644. Unsupported public/personal-account/custom-branch/executable/symlink requests are not enabled. The canonical plan binds the full snapshot, exact sorted path hashes and policy version; package/archive provenance is recomputed before live submission. No templates changed.

Queued may be claimed by an authorized worker; running advances a single stage or becomes reconciliation_required. Only queued/create can cancel before effects. Read-only verify/register may retry with bounded attempts and backoff. Create/publish/govern never replay uncertain mutations: reconcile only with immutable receipt, exact candidate commit or policy read-back. Unknown create without receipt remains quarantined for independent audit. Success/cancellation retains receipts, clears source; expired previews and grants are purged. Events append-only; heartbeats do not create events. Scheduler scans bounded operation capacity rather than starving authorized jobs behind 32 unauthorized entries.

### Implemented API and access boundaries

All /project-provisioning routes require non-emergency admin; live mutations use existing fresh authentication checks. GET options exposes fixed template/destination scope. POST preview, preview/:id/archive, preview/:id/destination require actor-bound review and digest for artifact/destination reads. Destination inspection never treats a 404 as globally available. GET operations, operations/:id, operations/:id/events, diagnostics and provider-readiness/:owner are scoped. POST operations, operations/:id/advance, cancel, retry, reconcile and background enforce state/authorization. GET operations/:id/ci-evidence reads stored observation; POST refreshes explicitly. Mock-pipeline routes use isolated records; never grant live evidence. GET /projects/:projectId/provisioning uses existing project/shared-environment authorization. POST /projects remains unchanged.

### Outstanding development and verification

- PSS-B03-010: Add direct CLI vs MCP archive parity and complete oversize/tamper matrix; fixtures not run.
- PSS-B04-010: Expand HTTP fixtures for revoked/expired token, wrong installation and response redaction; execute isolation suite.
- PSS-B05-010: Expand lost-create and rate-limit HTTP fault cases; isolated live provider receipts required.
- PSS-B06-010: Add process-kill, storage-outage and concurrent-worker fault matrix; execute recovery suite.
- PSS-B07-002: Integrate independent full security scanner evidence and required check mapping; current preflight/local runScan is not full SAST/SCA.
- PSS-B07-006: Explicit CODEOWNERS requirement/absence blocker under host policy remains to implement.
- PSS-B07-008: Existing evidence table initial receipt is integrated; dynamic per-project repository refresh/verification remains.
- PSS-B07-010: Complete invalid-YAML/permissions/required-policy failure fixture matrix and execute.
- PSS-B08-010: Add full cross-project dashboard and partial-failure isolation matrix; execute browser/API tests.
- PSS-B09-003: Provider counters/latency and queue API present; complete exported queue/retry/reconciliation/policy metrics.
- PSS-B09-010: Add trace/metric/alert and credential-redaction integration fixtures; verify exporter behavior.
- PSS-B10-008: Execute full existing console/CLI/MCP regression suite and record results; expand if gaps found.
- PSS-B10-010: Attach actual build/test results, independent qualification, remote receipts and release sign-off; no release approval yet.

All commands are unexecuted in this environment: direct checkout failed DNS and pnpm is unavailable. Source-level reconciliation is not an executed test result. Run console build, test:project-self-service, test:project-self-service:browser, existing API Vitest, isolated qualify:project-self-service, full console regression and approved GitHub sandbox acceptance. Keep flags disabled until independent evidence and approval. No live GitHub repository was created.

## 25. Increments 16–19 — historical target closure (superseded by section 26)

The 90% source-development target applies to each non-parked workstream. This iteration adds actual code and fixtures, not runtime results. Source-level counts include acceptance harnesses whose execution is pending. All ten workstreams meet 90% of their unparked tasks; batch 10 has 8/8 unparked tasks with implementation or a qualification harness, but remains 8/10 of its original scope. No acceptance is waived.

| Batch | Source ready | Partial | Parked | Unparked source readiness |
| --- | ---: | ---: | ---: | ---: |
| 01 | 10/10 | 0 | 0 | 100% |
| 02 | 10/10 | 0 | 0 | 100% |
| 03 | 10/10 | 0 | 0 | 100% |
| 04 | 10/10 | 0 | 0 | 100% |
| 05 | 10/10 | 0 | 0 | 100% |
| 06 | 9/10 | 1 | 0 | 90% |
| 07 | 10/10 | 0 | 0 | 100% |
| 08 | 9/10 | 1 | 0 | 90% |
| 09 | 9/10 | 1 | 0 | 90% |
| 10 | 8/10 | 0 | 2 | 100% |
| **Total** | **95/100** | **3** | **2** | **96.9%** |

### Implementation evidence

- [823e2ea](https://github.com/snrakshith/saplings/commit/823e2ea94a0dba258cb9e8be452a1eeaba09c258): existing CODEOWNERS policy, provider branch enforcement/error read-back and catalog evidence refresh. Existing template files untouched.
- [3fedba5](https://github.com/snrakshith/saplings/commit/3fedba5fd6605ba971bcb6d28448ad9007de46e0): durable aggregated queue/operation/retry/governance metrics through the existing observability meter, fixtures and operator runbook.
- [ef4b413](https://github.com/snrakshith/saplings/commit/ef4b413021e2c8af512892c9ac740e0488c60d60): reuse of existing SecurityAttestations verifier for independently signed snapshot-bound scanner receipts and configured check mapping. Live native activation now needs dedicated trust keys and evidence file. Strict mandatory scanner policy, including all five scanner classes, is intentional; missing scanner evidence blocks publication rather than pretending a template qualified. No actual external scanner results supplied here.
- [1f8df28](https://github.com/snrakshith/saplings/commit/1f8df28ffab08b1c14a675c02555e60ac33e3d9a): CLI/MCP byte-parity fixtures, HTTP token/revocation/rate-limit/ambiguous create fixtures, process-death and SQLite lock fixture, project access and mock isolation API assertions, isolated regression evidence runner.

### Remaining development

- PSS-B06-010: Added subprocess kill after durable create, SQLite write-lock failure and existing reopen/replay/concurrent claim fixtures. Still needs process-kill matrix at publish/govern/register boundaries and actual execution.
- PSS-B08-010: Added repository-binding scope/mismatch tests and API shared-project vs unrelated-project access and mock isolation. Full live-success cross-project browser and partial-failure dashboard matrix remains.
- PSS-B09-010: Added persisted queue and governance metrics/no-identifiers fixture; still needs end-to-end OTLP exporter, trace correlation and alert delivery/redaction test, and actual execution.

### Parked external qualification (not completed)

The [parked-items register](project-self-serve-parked.md) records B10-004 and B10-005, their prerequisites, reactivation triggers, required evidence and accountable roles. This is an explicit deferral of live sandbox execution only. The dependent live portions of B05-010 and release sign-off B10-010 remain unverified. A clean isolated build/test run is still mandatory before any activation. No actual GitHub repository, credential, scanner receipt, external provider success or release sign-off has been produced.

Run `pnpm --filter @saplings/console qualify:project-self-service:regression` from a clean disposable checkout with installed workspace dependencies and browser binaries; run the existing standalone qualification separately. Direct checkout in the current environment again failed DNS, and pnpm is unavailable. All new tests are unexecuted. The source readiness measure is not a passing test report or production readiness score.

## 26. Increments 20–23 — remaining development closure

Source development and acceptance-harness authoring now cover all 98 unparked tasks. This is an implementation reconciliation, not a build/test result. The two parked tasks remain release blockers with unchanged acceptance requirements. All 98 tasks are Verification pending; no task is Closed until its acceptance evidence is reviewed.

| Batch | Source ready | Partial | Parked | Unparked source readiness |
| --- | ---: | ---: | ---: | ---: |
| 01 | 10/10 | 0 | 0 | 100% |
| 02 | 10/10 | 0 | 0 | 100% |
| 03 | 10/10 | 0 | 0 | 100% |
| 04 | 10/10 | 0 | 0 | 100% |
| 05 | 10/10 | 0 | 0 | 100% |
| 06 | 10/10 | 0 | 0 | 100% |
| 07 | 10/10 | 0 | 0 | 100% |
| 08 | 10/10 | 0 | 0 | 100% |
| 09 | 10/10 | 0 | 0 | 100% |
| 10 | 8/10 | 0 | 2 | 100% |
| **Total** | **98/100** | **0** | **2** | **100% (98/98)** |

### Implementation evidence

- [4a97275](https://github.com/snrakshith/saplings/commit/4a97275e032cc933b720c473b8a4f67eb56d44c7): fix rolled-back registration falsely retaining completion, preserve only persisted receipts, fail worker readiness on unexpected storage errors, crash at every stage including uncommitted registration and test DB write lock, overview retry and fail-closed evidence lookup.
- [3f8e7b8](https://github.com/snrakshith/saplings/commit/3f8e7b8cb4a859bcfcf4e71a33125b710069bd46): actual registration/catalog/handoff browser fixture with isolated in-memory provider, two successful projects and one failed operation, scoped access and partial failure recovery. Fixture is not external live qualification.
- [6d9baa0](https://github.com/snrakshith/saplings/commit/6d9baa01b64fc2e8fc8746d6dbe99bb0b62e8f25): existing structured logger and OpenTelemetry instrumentation, bounded alert transitions, loopback HTTP/JSON NodeSDK exporter fixture, trace and metric correlation and redaction. Production collector and notification destinations are not configured here.
- Final reconciliation: distinguish active governance uncertainty from historic failures, drain alert observation on shutdown, preserve legacy missing-evidence 503 response. No templates changed.

### Remaining gates (not development tasks silently waived)

- Execute the clean-checkout build, provisioning Node and browser suites, workspace regressions and standalone qualification. The current execution environment has no pnpm and GitHub checkout DNS fails, so tests remain unexecuted here. Attach actual commit-bound results; fix any failures before marking Closed.
- Keep the native live provider disabled until signed independent scanner evidence, exact approved snapshot and host credentials are supplied. Follow [the parked register](project-self-serve-parked.md) for B10-004/005 and dependent live/release acceptance.
- Verify production OTLP collector, notification routing, access controls and alert delivery in the target environment. The local loopback fixture tests the implementation contract, not the deployed system. No actual production service or GitHub repository was created.
