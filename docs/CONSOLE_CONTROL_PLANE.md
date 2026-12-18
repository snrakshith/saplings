# Saplings Console: capability assessment and control-plane roadmap

Assessment as of 5 December 2026. Baseline: main at 71857521b62907bb48e917014275c9122805af07. The manifest inventory contains 59 packages, nine tenant tabs and 27 operations across three distinct console surfaces. PR #60 (Miner/offline) was separate at review time. Counts are source inventory, not runtime acceptance.

## Current capability inventory

| Surface / area | Implemented baseline | Boundary |
| --- | --- | --- |
| Developer Console | 9 tenant tabs; onboarding, Kingsman, Harbor, environment drafts, config, export, catalog and playgrounds | Drafts are not applied by saving; canonical generators only |
| Operator Console | 27 fixed operational areas: health, AI, metrics, realtime, search, plugins, providers, capabilities, inbox, billing, plans, invoices, schedules, attempts, subscriptions, payments, jobs, reports, approvals, history, outbox, receipts, audit and retention | Target-owned permissions; only registered actions |
| Customer portal | Separate identity, organization name and support requests/withdrawal | Team, billing and integrations remain open |
| Infrastructure | Configured Kubernetes proposal, approval, execution, cancellation, drift, rollback, remediation and recovery; AWS/Helm plans | Disabled by default; no arbitrary cloud execution |
| Evidence and quality | Historical catalog, CI manifests, authenticated GitHub metadata and digest comparison | Not signed production acceptance |
| Hosting | Loopback, SQLite, local grants, optional OAuth introspection | No shared browser SSO or HA |

## First implementation increment

- Authorized platform overview with project and tenant counts and direct navigation; no fabricated health indicators.
- Six domain groups for all 27 existing operational endpoints; no new unrestricted proxy or mutation permissions.
- Explicit service disconnect and nonempty credential guard; changing target still clears credentials.
- Operator navigation chooses an available tenant when the current project has none.
- Regression coverage added for navigation inventory and browser overview; CI acceptance remains pending.

## Target architecture and navigation

Developer / SaaS Operator / Customer Administration → separate identity boundaries → typed console API and policy enforcement → domain workspaces → application-owned runtime APIs, canonical Saplings packages and explicitly configured providers. Local draft storage remains separate from runtime state. Keep shared types in packages/types and business logic in existing packages. Proposed shared hosting requires browser OIDC, CSRF protection, TLS, durable multi-writer storage, project/tenant/environment RBAC and external audit before remote binding.

Overview → Platform (projects, tenants, identity, gateway, environments, secrets) → Infrastructure (cloud, Kubernetes, deployments, CI/CD) → Operations (observability, security, audit, workflows, notifications, webhooks) → Business (billing, entitlements, metering, analytics, growth, support) → Developer tools (catalog, adapters, MCP, API explorer, UI, quality). The first increment groups existing runtime sections; remaining workspaces are proposals.

## 40-workstream implementation tracker

12 P0, 20 P1, 8 P2. Status refers to the proposed full workstream, not just the first increment.

| ID | Priority | Workstream | Packages | Status | Remaining engineering | Acceptance |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | P0 | Authentication | Kingsman, security | Partial | Loopback authorization-code PKCE, introspection and local logout delivered; live IdP conformance and shared sessions remain | Test token expiry, session rotation, CSRF and revoked access |
| 2 | P0 | User management | tenancy, authorization | Partial | Persisted managed console operator issue/list/revoke/expiry delivered; application membership and invitation workflows remain | Test invitation expiry and cross-tenant denial |
| 3 | P0 | Authorization | authorization, Kingsman, security | Partial | Scoped current-grant simulator and managed grants delivered; editable custom policy and role lifecycle remain | Test deny precedence and independent target authorization |
| 4 | P0 | Project management | tenancy, SDK | Partial | Scoped overview and local label edit delivered; archive and ownership transfer | Test stale revisions, archive safety and grant boundaries |
| 5 | P0 | Tenant management | tenancy, SDK | Partial | Scoped directory and revision-fenced local label edit delivered; suspension, activation and usage | Test lifecycle transitions and tenant isolation |
| 6 | P0 | Environment management | remote-config, infra | Implemented; verification pending | Unified scope, native comparison and approved-source promotion to unapproved target draft delivered; runtime deployment separate | Test switching, approval digest and drift |
| 7 | P0 | Secret management | infra, adapters | Partial | Infisical references, rotation evidence and access policy | Test no raw secret transport and denied reference changes |
| 8 | P0 | API key management | Kingsman, security | Partial | One-time scoped local console credentials delivered; application API-key and service-account lifecycle remain | Test one-time disclosure and revoked key denial |
| 9 | P0 | Adapter management | adapters, utils | Partial | Provider diagnostics and integration inventory delivered; configuration and failover remain | Test bounded probes and provider failure |
| 10 | P0 | Security center | security, backend-quality, frontend-quality | Partial | Policy-filtered vulnerability inventory delivered; compliance evidence and security gate remediation remain | Test artifact provenance and permission filtering |
| 11 | P0 | Audit center | governance, observability | Partial | Filtered local audit paging and export delivered; external immutable audit sink | Test redaction, tamper evidence and access denial |
| 12 | P0 | Shared console hosting | infra, storage, security | Planned | Secure shared hosting, durable state, backups and HA | Test TLS, CSRF, restore, concurrent writers and isolation |
| 13 | P1 | Infrastructure center | infra | Partial | Dedicated inventory and Kubernetes deployment/drift history | Test explicit bindings, approval and rollback; AWS live acceptance separate |
| 14 | P1 | CI/CD center | quality-contracts, infra | Partial | PR runs, approval gates, artifacts and failed-job diagnostics | Test exact commit provenance; no unrestricted workflow execution |
| 15 | P1 | Observability center | observability | Partial | Remote logs, traces, metrics, SLO and incident timeline | Test scoped queries, redaction and degraded providers |
| 16 | P1 | Billing center | billing | Partial | Refund inventory delivered; subscription changes, refund initiation and provider reconciliation remain | Test idempotency, quote fencing and verified webhooks |
| 17 | P1 | Entitlement management | entitlements | Partial | Authorized inventory and transactional explicit enable/disable delivered; subscription-plan mapping and expiring overrides remain | Test permission and expiration |
| 18 | P1 | Metering center | metering | Partial | Usage, remaining capacity, overage and quota compare-and-set delivered; historical trends remain | Test window boundaries, duplicates and tenant isolation |
| 19 | P1 | Notification center | notifications | Partial | Template and delivery inventories plus existing inbox test; channel/template/preferences lifecycle remains | Test recipient authorization, retry and external receipts |
| 20 | P1 | Webhook management | webhooks | Partial | Verified webhook receipt inventory delivered; endpoint registration, delivery attempts and replay remain | Test SSRF protection, signatures and idempotency |
| 21 | P1 | Workflow management | workflows, reporting | Partial | Registered report scheduling, fenced reschedule/cancel, execution and recovery; broader workflow lifecycle remains | Test allowlist, retries and approvals |
| 22 | P1 | Storage management | storage, documents | Partial | Provider-level paging implemented; CI verification, quotas and lifecycle remain | Test object scoping and deletion approval |
| 23 | P1 | Search management | search | Partial | Index lifecycle, query testing and diagnostics | Test tenant filtering and provider errors |
| 24 | P1 | AI management | ai | Partial | Provider/model catalog, latency, token usage and budgets | Test budget fencing and conservative reconciliation |
| 25 | P1 | Analytics and experiments | miner | Partial | Rich dashboards, funnels, cohorts and experiment analysis | Test sample windows, targeting and privacy |
| 26 | P1 | Feature flag center | remote-config, miner | Partial | Rollout rules, scheduled changes and kill switches | Test revision conflicts and staged approvals |
| 27 | P1 | Plugin management | plugins | Partial | Trusted catalog, compatibility and activation history | Test revocation fencing; never execute arbitrary code |
| 28 | P1 | Data governance | governance, data-exchange | Partial | Authorized domain metadata exports and existing retention approvals; storage deletion and CI verification remain | Test exact snapshot approval and legal hold |
| 29 | P1 | Support center | support | Partial | Ticket listing and conflict-fenced transitions delivered; ownership, comments, escalation and SLA remain | Test actor scope and ticket lifecycle |
| 30 | P1 | Realtime and collaboration | realtime, collaboration | Partial | Presence metrics, session and event diagnostics | Test bounded metrics and privacy |
| 31 | P1 | Offline management | offline | Planned | Sync health, retry statistics and conflict diagnostics | Test replay ordering and idempotency |
| 32 | P1 | Growth management | growth | Partial | Coupon and redemption-limit inventory delivered; campaigns, referrals and conversion analytics remain | Test eligibility and abuse protection |
| 33 | P2 | Application builder | mcp, cli, sdk | Partial | Canonical customized MCP generation and downloadable reviewed plans delivered; generated-app end-to-end acceptance remains | Test canonical generator parity and path safety |
| 34 | P2 | Component studio | murphi-ui, murph-appui, ui-core | Partial | Broader interactive component coverage | Test accessibility and web/native boundaries |
| 35 | P2 | Branding studio | branding, UIKit core icons, icons-web, icons-native | Partial | Theme color/radius preview, contrast checks and shared token export delivered; typography, icon and brand lifecycle remain | Test schema and platform compatibility |
| 36 | P2 | Internationalization center | i18n | Implemented; verification pending | Flat translation editor, catalog audit, fallback/plural preview and JSON export delivered | Test fallback, pluralization and escaping |
| 37 | P2 | API explorer | sdk, catalog, types, client | Implemented; verification pending | Typed fixed 40-operation read explorer uses selected scope and independently authorized target credential | Test fixed allowlist and no generic proxy |
| 38 | P2 | Developer toolkit | forms, validations, hooks, react, state, charts, data-grid | Partial | Interactive examples and integration debugging | Test deterministic fixtures and accessibility |
| 39 | P2 | Quality engineering center | testing, backend-quality, frontend-quality, quality-core, quality-contracts, quality-browser-runtime, quality-node-diagnostics | Partial | Coverage trends, performance and release scorecards | Test exact source evidence and unknown state |
| 40 | P2 | AI developer assistant | mcp, ai | Partial | MCP capability/package/adapter discovery guide delivered; AI model interaction and agent mutation approval remain | Test tool permissions and confirmation for mutations |

## Indicative maturity

Qualitative assessment from the baseline, not a measured test or production readiness score. Equal-weighted rounded average: 58/100. Target 95/100 is aspirational.

| Area | Indicative score / 100 |
| --- | --- |
| Capability discovery | 85 |
| Project/tenant configuration | 75 |
| Remote Config | 80 |
| Miner | 75 |
| Infrastructure | 70 |
| Identity | 55 |
| Adapters | 55 |
| Commerce | 55 |
| Developer tooling | 60 |
| Governance | 65 |
| Observability | 45 |
| Security | 45 |
| Notifications/workflows | 55 |
| Customer administration | 25 |
| Shared hosting | 25 |

## Execution phases

| Phase | Priority | Scope |
| --- | --- | --- |
| 1. Foundation | P0 | Domain navigation, scoped inventory, service disconnect (delivered); identity, context, shared hosting (remaining) |
| 2. Platform engineering | P0/P1 | Identity, Harbor, infrastructure, secret references, adapters, CI and security |
| 3. SaaS operations | P1 | Commerce, communication, workflows, data, AI, analytics, support and customer self-service |
| 4. Developer experience | P2 | Scaffolds, component/branding studio, localization, API and quality |
| 5. Acceptance | All | Unit/integration, browser, isolation, mock failure recovery, real provider/staging evidence |

## Acceptance boundaries

A feature is complete only when typed routes, domain authorization, failure and isolation tests, browser behavior and evidence are established. Partial means an existing bounded path; planned means the proposed workflow is not implemented. No live provider, production hosting or full 40-workstream acceptance is claimed. Use mock providers for deterministic regression, not as proof of external delivery. Do not add post-merge workflow triggers.

## Evidence

- [Tenant workspace](https://github.com/snrakshith/saplings/blob/71857521b62907bb48e917014275c9122805af07/console/src/web/tenants/TenantWorkspace.tsx)
- [Operations](https://github.com/snrakshith/saplings/blob/71857521b62907bb48e917014275c9122805af07/console/src/web/services/Operations.tsx)
- [Infrastructure lifecycle](https://github.com/snrakshith/saplings/blob/71857521b62907bb48e917014275c9122805af07/console/src/web/catalog/InfrastructureLifecycle.tsx)
- [Customer portal](https://github.com/snrakshith/saplings/blob/71857521b62907bb48e917014275c9122805af07/console/src/web/app/CustomerPortal.tsx)
- [Hosting](https://github.com/snrakshith/saplings/blob/71857521b62907bb48e917014275c9122805af07/console/src/server/index.ts)
- [Package inventory](https://github.com/snrakshith/saplings/tree/71857521b62907bb48e917014275c9122805af07/packages)
- [Historical roadmap](https://github.com/snrakshith/saplings/blob/71857521b62907bb48e917014275c9122805af07/docs/CONSOLE_CAPABILITY_ROADMAP.md)

## Product positioning

The SDK provides reusable application primitives, Console provides management, MCP provides agent-assisted discovery and generation, and Infrastructure provides reusable deployment capabilities. Borrow useful workflows from Backstage, AWS Console, Keycloak, PostHog, Grafana, Stripe Dashboard, Storybook and Infisical without duplicating their full feature sets.

## Current implementation and 25-milestone acceptance tracker

The 27 original operations are the historical baseline; the current branch exposes 40. A milestone is not verified until final-head CI succeeds. The following is the complete list of original milestones, not a replacement subset.

- Platform overview permits local directory label editing: project admin only with expected-name fencing; tenant admin/shared editor with revision fencing; Starter-managed labels are rejected.
- Access policy preview evaluates the current server grant against fixed operations, project/tenant/environment scope; never executes requests or grants access.
- Environment comparison identifies up to 200 changed JSON paths across two authorized saved native drafts; no values are rendered. Approved-source promotion is separate and does not deploy.
- Audit center supports exact actor/project filters, older-page cursor and export; external audit sink remains outstanding.
- Commerce exposes usage, quotas and entitlements through fixed, paginated tenant projections using existing billing:read; no arbitrary collections; explicit entitlement and quota mutations are separately authorized.
- CI reported formatting failures and CodeQL missing-rate-limiting findings on the previous head; formatting corrections applied, security findings require resolution; no final CI acceptance claimed.

| ID | Phase | Milestone | Status | Evidence / remaining scope |
| --- | --- | --- | --- | --- |
| 1 | Foundation | Refactor navigation into domain workspaces | Implemented; verification pending | 40 fixed operations in six groups; overview and access preview |
| 2 | Foundation | Browser SSO and session management | Partial | Local PKCE session, reload, logout and revocation passed on 68c3a29; full OIDC and shared persistence remain |
| 3 | Foundation | Centralize project, tenant and environment context | Implemented; verification pending | Unified grant-validated project/tenant/environment selection, session-scoped non-secret restoration and exact-scope credential fencing |
| 4 | Foundation | Operator and access management | Partial | Current-grant policy preview plus durable scoped local operator issue/list/expiry/revoke implemented; custom RBAC role editor and application membership remain |
| 5 | Foundation | Secure shared-hosting architecture | Pending | Loopback remains enforced; TLS, durable multi-writer state, session/CSRF and deployment acceptance required |
| 6 | Platform engineering | Expand Kingsman and Harbor management | Partial | Native drafts, reviews and approved-source promotion with target CAS and separate target approval delivered; runtime administration and traffic/policy tooling remain |
| 7 | Platform engineering | Infrastructure and deployment center | Partial | Bounded Kubernetes lifecycle exists; cloud inventory and staging acceptance remain |
| 8 | Platform engineering | Integrate Infisical secret management | Partial | Host-bound Infisical controller observation and redacted conditions added; actual rotation/access evidence remains |
| 9 | Platform engineering | CI/CD and security dashboards | Partial | Exact GitHub run/attempt diagnostics and bounded artifact metadata delivered; signed provenance remains |
| 10 | Platform engineering | Expand Adapter Hub configuration and diagnostics | Partial | Host diagnostics and integration metadata create/update/delete wired to SAAS-146 on 059bf4e; provider configuration and live acceptance remain |
| 11 | SaaS operations | Billing, entitlement and metering workspaces | Partial | Entitlement/quota compare-and-set, usage/overage and refund inventory delivered; plan mapping, trends, commerce and provider reconciliation remain |
| 12 | SaaS operations | Notifications, webhooks and workflows | Partial | Template create/update/delete wired to SAAS-076 on 059bf4e; delivery/webhook inventory and registered report lifecycle delivered; channel/endpoint lifecycle remains |
| 13 | SaaS operations | Storage, governance and reporting | Partial | Domain-partitioned S3-compatible inventory and 100-record metadata export batches implemented; 10,050-record-per-domain regression added; CI verification, storage lifecycle, quota enforcement and approved deletion remain |
| 14 | SaaS operations | AI, analytics and growth workspaces | Partial | AI/Miner operations and coupon inventory delivered; campaign/referral lifecycle and broader dashboards remain |
| 15 | SaaS operations | Customer self-service portal | Partial | Preferences/support requests; team, subscriptions and integrations remain |
| 16 | Developer experience | MCP application builder | Implemented; verification pending | Canonical generation, review, download and opt-in digest-fenced installation delivered; generated application acceptance passed on 68c3a29 |
| 17 | Developer experience | Component and branding studios | Implemented; verification pending | Shared typography, density, direction, contrast, token export and accessible component states delivered |
| 18 | Developer experience | Internationalization and API explorers | Implemented; verification pending | Flat catalog editor, coverage and placeholder validation, fallback preview/export plus typed read-only API explorer implemented |
| 19 | Developer experience | Quality engineering scorecards | Partial | Reusable scorecards compare commit evidence and performance; benchmark passed on 68c3a29; signed provenance and trends remain |
| 20 | Developer experience | MCP developer assistant | Implemented; verification pending | Catalog-grounded model guidance uses target-scoped budget and explicit prompt confirmation; no autonomous execution |
| 21 | Acceptance | Independent unit and integration tests | Implemented; verification pending | Independent unit and integration coverage passed on 68c3a29; new lifecycle regressions await CI |
| 22 | Acceptance | Playwright end-to-end across three surfaces | Implemented; verification pending | All three console surfaces and browser identity passed required acceptance on 68c3a29 |
| 23 | Acceptance | Authorization and cross-tenant isolation tests | Implemented; verification pending | Registry-driven negative tests and local tenant isolation benchmark passed on 68c3a29 |
| 24 | Acceptance | Mock-provider and failure recovery verification | Implemented; verification pending | Seven required browser/fixture scenarios, mock payments, offline recovery, platform policy and local concurrency benchmark passed on 68c3a29 |
| 25 | Acceptance | Live-provider and production deployment validation | Pending | Requires configured real provider credentials, target access and independent acceptance |

## Package-first closure evidence

- Kingsman: reusable authorization code and S256 PKCE client, opaque credential issuance and digest helpers; console loopback browser sessions use existing enterprise access-token verification.
- Managed console grants: admin-only durable issue/list/revoke, one-time plaintext, hashed storage, expiry, explicit projects/environments and live revocation; not application API keys.
- SDK billing: transactional compare-and-set explicit entitlement mutation; target billing permissions, active tenant and audit are enforced.
- i18n: reusable bounded flat catalog parsing, coverage and placeholder audit; localization studio renders fallback preview and exports catalogs.
- UI core: reusable WCAG sRGB contrast helpers consumed by branding studio and shared design token export.
- MCP: bounded canonical discovery and customized application generation runner; no filesystem writes, shell execution or external agent actions.
- Catalog owns the fixed runtime read operation registry; Types remains type-only and exports workspace contracts. All target authorization remains enforced.
- Validation: added regression tests, not a claim of final green CI. Previous typecheck succeeded; formatting corrections applied from CI-generated diffs. Prior CodeQL rate-limiting findings were resolved on the green 5d7a9ab baseline. No gate bypass.
- Local browser login is not full shared-hosting or OIDC conformance: no ID token validation, provider logout, refresh-token handling, multi-instance session persistence or real provider acceptance. Keep console bound to loopback.

**Current milestone status:** 10 implemented (previous green baseline), 13 partial, 2 pending; final-head verification remains required. The implementation target remains all 25 milestones, not only the completed local subflows. Shared hosting and live deployment validation are pending; the other partial milestones retain their listed acceptance criteria.

## Current package-reuse evidence

This pass adds ten fixed runtime reads, SDK inventory projections, quota compare-and-set and usage/overage summaries, support ticket conflict-fenced transitions, unified workspace scope and approved-source promotion. Promotion records the source digest and revision, requires both environment grants and neither transfers approval nor deploys. The type-only export and generated documentation regressions were corrected. Baseline 5d7a9ab passed CI and DevSecOps. The required acceptance gate passed on `68c3a29`; later changes require a fresh run.

## Iteration evidence — 5 December 2026

- `6736a74`: restored promotion API compatibility; explicit request limits resolved the prior CodeQL findings. DevSecOps passed.
- `6a785b7`: added reusable reviewed scaffold installation; build-and-test and DevSecOps passed. Installation is opt-in, admin-only, digest-fenced, restricted to a configured private root, and does not execute commands. Formatting required correction.
- `465fa05`: added SDK report scheduling, cancellation and rescheduling with transactional compare-and-set and audit; synchronized local/durable inventory permissions. New regression tests require final-head CI verification.
- No shared hosting, live provider acceptance, or unrestricted lifecycle completion is claimed.

## Quality-first closure iteration

Target: close ten additional milestones without weakening existing acceptance criteria. The required PR acceptance job runs developer/customer, browser identity, Starter operator, generated application, offline recovery, mock payments and platform policy suites; the local load benchmark runs after acceptance. The evidence file records checkout SHA, individual outcomes and durations. The initial run on `b3e3f1a` passed generated application, offline recovery, Cashfree contract and platform policy checks, but exposed three browser failures. The rerun on `68c3a29` passed all mandatory jobs, including the seven acceptance scenarios and local concurrency/tenant isolation benchmark.

Shared quality-contracts owns bounded evidence parsing and comparison. GitHub diagnostics bind exact repository, run, attempt and commit; metadata/digests are not signed provenance. UI core and Types own shared font scale, density and direction; Murphi UI exposes accessible field states. MCP prepares a bounded public catalog-grounded prompt for explicit operator review, using the existing application's AI permission and budget. Infra reads only a host-bound Infisical synchronization controller, with redacted conditions and no Secret-object reads; upstream rotation remains independently unverified. No real provider or shared-hosting acceptance is claimed.

## Acceptance and lifecycle evidence — 5 December 2026

- [Green CI baseline 68c3a29](https://github.com/snrakshith/saplings/actions/runs/47510683809): required browser/fixture suites and local benchmark passed. Milestones 22 and 24 now have engineering acceptance evidence.
- `059bf4e`: fixed allowlisted operator routes and UI for notification templates and integration metadata, reusing SAAS-076 and SAAS-146. New regression tests cover authorization, field restrictions and lifecycle. Production still requires explicit domain policies; provider credentials and delivery are not configured by these metadata operations. Final-head tests pending.

## IDP engineering extension

The [95% IDP engineering roadmap](CONSOLE_IDP_ROADMAP.md) adds explicit developer golden-path and software release acceptance criteria without replacing these 25 milestones. The initial project release catalog uses canonical MCP digest verification and independent publication; full application orchestration remains partial.

IDP increment: canonical release source archives, encrypted optional browser session persistence, and SDK-backed logical tenant fixture implementation are submitted. The fixture is development/test only; shared hosting and actual runtime/provider verification remain open. See the dedicated IDP roadmap for the full engineering acceptance criteria.

## Granular IDP execution checklist

Use the [canonical engineering checklist](CONSOLE_IDP_ENGINEERING_CHECKLIST.md) and [interactive HTML tracker](CONSOLE_IDP_ENGINEERING_CHECKLIST.html) to track individual tasks, estimates, priorities, statuses and evidence. Regenerate the HTML with `node docs/generate-console-idp-checklist.mjs` after changing the Markdown. The original milestone acceptance requirements remain unchanged.
