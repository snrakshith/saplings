# Saplings Console: internal developer portal — 95% engineering roadmap

Baseline: 5 December 2026, PR #61. The source-based IDP assessment is indicative, not a measured SLA, test coverage or release certification. This roadmap complements the original [25 milestones and 40 workstreams](CONSOLE_CONTROL_PLANE.md); it does not replace or waive them.

## Product requirements

Enable a developer to create a product, select an approved golden-path template, customize a canonical MCP plan, review and download executable source, provision a tenant and environment, deploy and register the application, then manage configuration, analytics, flags and operations. Platform owners govern templates, policies, ownership, approvals, security and rollout. Operators own live application changes. Customer identities remain separate from console operators.

Non-goals: a clone of Backstage or a replacement for all cloud dashboards; a generic remote shell; unaudited infrastructure execution; self-certifying live providers; duplicate package logic.

## Baseline and target

The previous indicative assessment was 76/100 (local developer experience 86, application lifecycle 68, shared enterprise hosting 40). Scores are qualitative and must not increase solely because a document or UI inventory exists. The 95 target is an engineering acceptance target; live production readiness requires independent environment evidence.

| Capability | Baseline / 100 | Target / 100 | Acceptance outcome |
| --- | ---: | ---: | --- |
| Capability discovery | 95 | 98 | Searchable current software, ownership and dependency catalog |
| Template generation and downloads | 90 | 98 | Review and export complete canonical source; reproducible build |
| MCP developer assistance | 88 | 95 | Grounded suggestions, explicit confirmation, bounded tools |
| Remote configuration and publishing | 88 | 97 | Versioned rollout, approval, rollback and kill switch |
| UI and branding studios | 85 | 95 | Accessible shared tokens and reusable components |
| Product analytics and reporting | 82 | 95 | Saved dashboards, scoped events, funnels, retention and exports |
| Flags and experiments | 80 | 95 | Targeting, scheduled rollout, analysis and rollback |
| Project management | 80 | 95 | Ownership, lifecycle and validated environment connections |
| Tenant provisioning | 72 | 95 | Real runtime tenant, idempotency, suspension and activation |
| Infrastructure and deployment | 65 | 95 | Approved execution, drift, rollback and recovery |
| Product catalog and releases | 55 | 95 | Versioned releases, registration, review, publication and archive |
| Identity and access | 65 | 95 | Team membership, least privilege and verified sessions |
| Shared hosting | 40 | 90 | TLS, CSRF, durable multi-writer state and recovery |

The prior 76 was a rounded qualitative assessment (the 13 listed baseline ratings average approximately 75.8); the target ratings average above 95. Recalculate only with evidence and retain a separate production acceptance gate. Do not report 95 until the actual accepted capability scores support it.

## Architecture and ownership

Developer portal → project/tenant/environment context → scoped console routes → canonical MCP generation, Kingsman, Harbor, SDK and Infra → configured runtime/provider. Catalog metadata and reviewed drafts are distinct from runtime state. Deployment facts come from authenticated targets, not a user-edited catalog status.

- Types owns shared contracts; Catalog owns discovery descriptors; MCP owns generation, canonical file validation and reviewed installation.
- SDK and Tenancy own runtime lifecycle; Kingsman/Authorization own memberships and access; Remote Config and Miner own publishing and analytics; Infra owns approval/execution/drift/rollback.
- Console owns UI, local catalog metadata, project associations and orchestration state. Do not copy package business logic into UI.
- No arbitrary provider endpoints, shell commands, raw credentials or secret material in catalog metadata. Exact project/tenant/environment fencing on every runtime operation; independent publication and deployment approval; bounded requests and audited outcomes.

## Workstream delivery and acceptance

| ID | Priority | Workstream | Engineering scope | Definition of done | Status |
| --- | --- | --- | --- | --- | --- |
| IDP-01 | P0 | Golden path | Persist reviewed generation, source download, project registration and deployment links | Create → review → export → register → provision → deploy → runtime connect in one browser journey; retries and failed-stage recovery | Partial |
| IDP-02 | P0 | Software release catalog | Versioned metadata, immutable source archives, canonical digest, ownership, publish/archive, dependency graph and repository evidence | Independent publisher, stale revision denial, immutable version identity, project isolation, actual artifact/repository association | Partial |
| IDP-03 | P0 | Runtime tenant provisioning | Reuse tenancy/Kingsman lifecycle, verified application target, onboarding, suspend/reactivate | Idempotent provisioning, cross-tenant denial, rollback/recovery, no draft reported as active | Partial — logical mock runtime delivered |
| IDP-04 | P0 | Developer teams and RBAC | Team grants, invitations, ownership transfer, role policy and revocation | Expiring invitations, revocation, scoped read/write, independent approval | Partial |
| IDP-05 | P0 | Shared hosting | TLS, full OIDC, CSRF, session rotation, durable multi-writer store, backup/restore | Two-instance session and concurrency acceptance; restore, isolation and deployment evidence | Partial — encrypted SQLite browser state delivered |
| IDP-06 | P0 | Template delivery | Canonical downloadable source archive, integrity manifest, reviewed install, dependency/bootstrap guide | Unpack and build representative profiles; path traversal and overwrite denial; no automatic unreviewed shell execution | Partial — immutable TAR download delivered |
| IDP-07 | P1 | Product analytics | Miner saved dashboards, KPI trends, events, cohorts, funnels and experiments | Verified event ingestion → dashboard → experiment result; privacy and tenant fences | Partial |
| IDP-08 | P1 | Remote config and flags | Existing revision flow plus scheduling, staged rollout and emergency rollback | Separate reviewer, CAS, targeting, kill switch, ETag and rollback acceptance | Partial |
| IDP-09 | P1 | Deployment | Existing infra approval, cloud inventory, environment bindings, CI association and recovery | Mock and staging execution/rollback/drift; no live claim without provider evidence | Partial |
| IDP-10 | P1 | Engineering scorecards | Quality contracts, exact CI artifacts, trends, dependency views and signed provenance | Failed/missing evidence never shown green; exact SHA, threshold, signature and access checks | Partial |
| IDP-11 | P1 | Adapter marketplace | Trusted catalog, host references, diagnostics, lifecycle, failover | No raw credential transport; mock failure/recovery; separately qualified live provider | Partial |
| IDP-12 | P1 | SaaS management | Billing, notifications, governance, storage and customer self-service through current packages | Original milestones 11–15 pass full functional, security and browser acceptance | Partial |

## First increment: software release registration

The current branch adds project-scoped release drafts with name, version, owner key, canonical generation profile, SHA-256 and file count. The server regenerates the plan and verifies the reviewed digest rather than accepting arbitrary files. Versions cannot be overwritten; publication requires a distinct operator and expected revision. Archive is non-destructive. The list is cursor-paged. A release publication does not create a repository, install dependencies, provision a tenant or deploy anything. Owner is metadata until team membership and ownership enforcement are implemented.

Developer: select a project, open Capability catalog → scaffolds → Project software release catalog, enter metadata, review canonical generation and download the plan, then register the exact digest. Publisher: connect with the separate operator grant, inspect the release and publish or archive. No commands run. Existing scaffold installer remains separate. Registration, publishing and archiving are audited; the local console remains loopback-only.

## Acceptance evidence protocol

For each workstream record implementation SHA, package ownership, positive and negative unit/integration tests, browser scenario, fixture/provider mode, CI run/attempt and outcome. Grade as accepted only when all required paths pass; use partial when any criteria remain. Keep live-provider and shared hosting evidence distinct. PR #61 remains draft until required gates pass. Never weaken the gates to improve a score.

Required acceptance suites: canonical template generation and build; project and tenant scope; independent release publication; remote config versioning; Miner analytics/experiment; deployment rollback; browser identity and session isolation; customer boundary; large domain inventory/exports; mock failure recovery; security scanning and formatting. For 95, complete P0 items, demonstrate end-to-end developer golden path and qualify remaining P1 gaps against the explicit rubric. Target metrics include successful developer journey completion and time-to-first-app, measured only after an instrumented pilot.

## Sequencing

1. Catalog/release and downloadable golden paths; fix all CI regressions.
2. Runtime tenant lifecycle and project/environment binding.
3. Orchestration with explicit approval and durable recovery, teams and ownership.
4. Shared-hosting architecture and secure sessions.
5. Analytics/config/flags, scorecards, integrations and original operational closure.
6. Independent full acceptance, update scores, and validate a staging deployment. Live credentials and deployment access remain separately required.

## Verification

Use the existing pnpm build, typecheck, format/lint, Vitest, Playwright, DevSecOps, documentation and Helm/infra gates. No new post-merge pipeline triggers. See the original tracker for detailed prior evidence. Latest accepted green baseline is 68c3a29; newer code requires fresh CI. Do not declare the 95% target complete from this roadmap or the initial catalog increment.

## Second implementation increment — source archives, sessions and tenant runtime

- IDP-01/02/06: persist the exact canonical plan in a separate release-source table within the release registration transaction; regenerate a deterministic USTAR archive from stored source, including SHA-256 for each file and the plan. Download verifies the archive digest in the browser. Existing releases without persisted source fail closed instead of silently regenerating a different version. No shell execution or dependency installation. Representative archive extraction/build and browser acceptance remain required.
- IDP-04/05: optional encrypted SQLite browser state with a stable host-provided 32-byte key, hashed cookie IDs, expiry, atomic one-time PKCE consumption and tests across two database connections. Set SAPLINGS_CONSOLE_SESSION_KEY to a 64-character hexadecimal secret in host configuration; never commit it. The console remains loopback-only. Full OIDC conformance, distributed rate limiting, TLS ingress, shared-database deployment and backup/restore acceptance remain outstanding.
- IDP-03: reusable SDK logical lifecycle calls existing SAAS-019 provisioning, checks current revision and audits status transitions. Console supports an explicit provider contract. Set SAPLINGS_CONSOLE_MOCK_TENANTS=1 for development/test only; the in-memory fixture is isolated by project, tenant and environment and resets on restart. Production and staging fixture requests are denied. The mock is not a real application tenant, and external ingress, identity and provider fencing still need integration.
- The remaining IDP-07 through IDP-12 workstreams retain their original acceptance requirements. Code delivered and mock acceptance are distinct from independently verified live deployment. No score uplift is claimed before current-head CI and the required acceptance paths pass.

## Granular IDP execution checklist

Use the [canonical engineering checklist](CONSOLE_IDP_ENGINEERING_CHECKLIST.md) and [interactive HTML tracker](CONSOLE_IDP_ENGINEERING_CHECKLIST.html) to track individual tasks, estimates, priorities, statuses and evidence. Regenerate the HTML with `node docs/generate-console-idp-checklist.mjs` after changing the Markdown. The original milestone acceptance requirements remain unchanged.
