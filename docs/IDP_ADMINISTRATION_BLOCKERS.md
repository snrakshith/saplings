# IDP administration blocked work register

PR #113 · feat/idp-administration-governance · 8 December 2026

This register is the outstanding dependency and acceptance ledger for the nine items originally planned after increment 4. A partial item can also have a blocker. Do not count a blocker as closed or substitute application-tenant identity, fixtures, or example data for qualified platform evidence. Owner labels below are proposed engineering workstreams, not assigned people.

## Greenfield scope (current decision)

No existing application consumers or production data need migration. Remove legacy data migration, transition plans, backfills, compatibility adapters and dual-operation requirements from all current blocker gates. Recreate disposable fixtures from the target schema. Keep clean-install provisioning, schema versioning for future upgrades, integrity checks, backup/restore and security verification. Historical increment notes are retained as evidence only; the current gates below supersede their migration references.

## Nine-item disposition

| Item | Current disposition | Implemented evidence | Remaining acceptance / blocker |
| --- | --- | --- | --- |
| ADM-010 | Partial | Native/Console member listing, invite/accept/revoke, role assignment, suspend/reactivate/removal, session/team cleanup | B-01: qualified provider, realm-wide user provisioning and external grant cleanup; B-03 delivery |
| ADM-011 | Partial | Canonical organization teams, member and project bindings, UI/API, revision checks | B-02: consolidate team and ownership paths into the canonical model; verify real provider and chosen store |
| ADM-012 | Partial | Native built-in member/admin assignment; custom team roles using AccessService, assignment and archive safeguards | B-02: project/resource permission catalog and canonical scoped binding enforcement |
| ADM-013 | Partial | Opt-in fail-closed live membership ceiling, central request authorization, team permission enforcement | B-02: background jobs, machine principals, all resource roles and execution verification |
| ADM-016 | Partial | Native token lifecycle, saved email preference, existing notification package | B-03: transactional invitation delivery, template, retry, resend/revoke cancellation, receipts and preference enforcement |
| ADM-017 | Partial | Native temporary team read access request/approve/deny/expire/revoke with authoritative team binding, independent decision, audit and UI | B-02/B-04: general project/resource entitlement approval, retention and runtime qualification |
| ADM-018 | Partial | Canonical service account create/rotate/list plus new permanent revision-fenced revoke | B-02/B-05: platform machine principal store/scope binding, credential middleware, console management UI and one-time reveal |
| ADM-021 | Partial | Project-scoped owned catalog inventory in Teams | B-06: qualified team-to-component/release evidence binding, permission-filtered scorecard rollup, freshness and missing-data semantics |
| ADM-022 | Blocked | Existing scorecard evidence and governance foundations | B-06: campaign lifecycle, DORA events, verified cost allocation, recommendation policy and qualified input data |

## Blocker details and removal gates

### B-01 — Platform identity provider qualification and member administration (P0)
- **Dependency:** dedicated Kingsman platform realm, durable native store, separate browser and confidential introspection clients, pinned issuer, explicit subject grants and real organization bindings. No deployed provider configuration or live account credentials are supplied in this PR.
- **Observed:** native organization/session primitives and read-only membership claim are implemented. Browser credentials are not native realm session tokens. Do not forward console cookies or invoke runtimeAdmin as a generic user admin API.
- **Unblock:** qualify a dedicated provider service and authorized member mutation interface with verified actor/issuer/org, step-up for high-risk actions, revision and audit; wire admin UI and complete offboarding with session and grant invalidation. Verify real issuer and audience, no foreign realm/org access, no last-owner removal, stale invitation denial, and persisted audit.
- **Proposed owner:** Identity and platform security. Affects ADM-008/009/010 and integration of ADM-007.

### B-02 — Canonical organization resource authorization (P0)
- **Dependency:** explicit organization/project relation, team membership identity, resource scope and persistent canonical role bindings. Existing ConsoleGrant project/env lists, project-local teams, Kingsman native organization roles and SaaS AccessService tenant-scoped roles are not interchangeable.
- **Observed:** Strict live membership enforcement exists behind explicit configuration; alternate project-local and machine/worker authorization paths still need consolidation. Project ownership labels are not grants. Current application tenant runtime is a separate security plane.
- **Unblock:** implement one authoritative platform scope adapter and canonical organization-owned teams/resource ownership; define delegable permission catalog, human/machine role binding lifecycle and deny-by-default; enforce at API, worker, search, exports and download paths; revoke on membership changes; remove redundant authorization paths after functional parity; qualify clean schema initialization for the chosen production store, rollback/restore, independent approvals and cross-organization negative tests. No wildcard widening or caller-provided tenant scope.
- **Proposed owner:** Console authorization and Kingsman. Affects ADM-011/012/013/014/015/017/018.

### B-03 — Invitation delivery and notification preferences (P1)
- **Dependency:** approved email sender, organization invitation template, authorized recipient resolution, durable outbox with protected token handling, event idempotency and provider receipts.
- **Observed:** Kingsman native invitation tokens are digested at rest, raw token returned once; reissue invalidates the previous invitation. SDK notification delivery/retry and governance exist. The saved preference is not yet wired to delivery.
- **Unblock:** reuse notification service with encrypted or otherwise protected short-lived payload, transactional enqueue, retry/deduplication, stale token cancellation on reissue/revoke, secret-free audit/logging and preference enforcement; test failed send, replay, expiry and provider sandbox. No actual email sent in this PR.
- **Proposed owner:** Notifications and identity. Affects ADM-010/016.

### B-04 — Ordinary access approvals (P1)
- **Dependency:** B-02 scoped grant authority and approved permission/approver policy.
- **Observed:** emergency access is a constrained operational mechanism, not a general entitlement workflow; existing SDK business workflows and governance use independent decisions and revision fences.
- **Unblock:** reuse existing workflow patterns for immutable scoped request, justification, expiration, independent approver, transactional grant application, renewal and revocation with reconciliation; tests for self-approval, replay, stale scope, cross-org, cancellation and expiry. Never treat an approved record as a grant by itself.
- **Proposed owner:** Governance and authorization. Affects ADM-017.

### B-05 — Platform service-account runtime and operator experience (P1)
- **Dependency:** B-02 organization binding, explicit machine principal policy, trusted IDP ingress and secure secret storage/rotation.
- **Observed:** Kingsman IdentityService supports create, rotate, verify, list and permanent revoke; existing Console managed grants are a separate credential family. No console path accepts the new account lifecycle automatically.
- **Unblock:** wire the canonical service with org-scoped context, named service identity, bounded scopes, one-time secret reveal, rate limits, revocation and attribution; verify cross-org denial, disabled credentials, old key invalidation, independent access policies, redacted logs and audit; do not accept SaaS tenant keys at console ingress.
- **Proposed owner:** Identity and security. Affects ADM-018.

### B-06 — Qualified engineering intelligence evidence (P1/P2)
- **Dependency:** authoritative repository, deployment, incident, component ownership and billing/usage inputs with time windows and verified attribution. Real provider data and team allocation rules are not provided.
- **Observed:** project scorecard evidence and assessment and owned component inventory exist. Project metrics cannot be represented as team metrics without attribution. No synthetic DORA/cost/AI numbers are evidence.
- **Unblock:** qualify ownership/release mapping and missing/stale evidence semantics; expose scoped scorecard rollups; compute deployment frequency, change lead time, change failure rate and failed deployment recovery time from defined events; attach verified billing allocation; implement campaign state/owners/deadlines and recommendation provenance, privacy, evaluation and human review. Separate fixture tests from provider acceptance.
- **Proposed owner:** Engineering intelligence, observability and FinOps. Affects ADM-021/022.

## Verification blockers shared by all increments

- Run formatter, lint, TypeScript, package builds, SQLite and Postgres integration contracts, API negative cases, browser flows and security pipelines. None were executed in this editing session.
- Qualify clean-install schema initialization, backup/restore, key/credential rotation and real identity/email/evidence providers in an isolated environment; do not mark external acceptance based on static code.
- Review added native invitation behavior (verified email and invalidation on reissue), audience policy and browser subject binding against the target security contract before merge; no consumer compatibility review is required.
- ADM-019 (enterprise SSO/SCIM external verification) remains separate and still open.
- Keep PR draft; update the master tracker with evidence and explicit remaining scope after each iteration.

## Increment 7–8 resolution evidence

B-01: native confidential delegation and Console member-management UI/API are now implemented behind explicit opt-in. B-02: strict enterprise membership ceiling is implemented at authentication and project routing, with no grant widening. The built-in organization owner/member/admin lifecycle now includes scoped assignment and removal; custom roles, canonical team migration, background worker fencing, local/machine grant migration, and live provider/MFA/SQL qualification remain open. B-03: invitation issuance is manual, no delivery. B-04–B-06 unchanged. The provider audit is a bounded local organization event view, not external immutable retention or all-console audit reconciliation. 

Increment 9 adds native canonical organization teams and custom team-scoped role bindings (teams:read/teams:rename) with AccessService evaluation and audit. B-02 still requires qualified migration of legacy project teams and extension of scoped role bindings to project operations, workers and non-enterprise credentials. No production provider or database migration has been activated.

Increment 10 completes native organization-local suspension/reactivation with protected owner/self, revision check, team-binding cleanup and session/invitation revocation. Realm accounts are not disabled. Fresh native MFA claims and transaction-level mutation checks are implemented; B-01 remains open for actual host login/TOTP provider qualification and invitation acceptance UI. B-02 remains open for legacy migration and worker/non-enterprise grant fencing. All new tests remain unexecuted in the editing session.

Increment 11 adds mapped invitation acceptance and owner rename, bounded native team paging and denial of role changes affecting inaccessible projects. B-01 no longer requires initial Console member UI or invitation acceptance implementation; it requires provider qualification, mapped organization provisioning/lifecycle, external revocation and full runtime tests. B-02 scope migration and B-03–B-06 remain open. The current table supersedes historical increment notes.

Increment 12 implements local Console selective session inventory/revocation for newly authenticated sessions in memory/SQLite/PostgreSQL. B-01 still requires hosted provider qualification; legacy session handles are intentionally not backfilled and an in-flight renewal returns a retryable conflict. Native issuer sessions remain separate. The previous CI failure was due to CatalogWorkspace state typing and formatter errors; repaired source without changing quality gates. Latest verification remains required.

Increment 13 adds local contact/title/avatar editing and PostgreSQL personal-settings repository/migration parity. The profile is explicitly presentation-only; provider-owned verified claims remain external. PostgreSQL host cutover is still intentionally refused pending whole-store qualification, not solved by one repository adapter.

Increment 14 adds mapped organization creation and detached-owner archive. B-01 still requires live provider qualification and external grant cleanup; B-02 host mapping migration remains. Configure provider organizationProvisioners/organizationArchiveIds and matching Console provisionerSubject/allowArchive only after reviewing project ownership and detachment.

Increment 15 adds scoped cross-project directory search and request-correlation audit filtering. B-02 still requires background and machine authorization migration; centralized provider-wide audit retention and qualified sink delivery remain open. PostgreSQL adapter tests are wired into existing host contracts but runtime cutover is still disabled.

Increment 16: B-04 now has native scoped team-read approvals with actual expiring bindings. Project/resource grants are unchanged. Request history is capped at 100 per organization until retention is approved. Full approval policy and runtime qualification remain open.

Increment 17 removes the discovery-only authorization fallback for mapped enterprise identity and duplicate catalog team administration UI. Mandatory organization membership applies whenever mappings are configured; standalone identity remains separate. Canonical team persistence, human/machine resource authorization and clean-install qualification remain open.

Increment 18 adds explicit host-approved invitation domains to organization provisioning and server-side member search. B-03 still requires durable provider delivery and receipt qualification. No user-supplied domain can expand invitation authority.

Increment 19 adds project-specific environment ceilings enforced in the ordinary route policy and downstream request context. B-02 still requires canonical team/resource ownership, complete role policy and worker/machine authority; it does not require data migration.

Increment 20: directory search includes non-archived application records from the existing lifecycle repository, with bounded results, scoped actor and continuation checks. B-02 worker/machine authorization and canonical ownership remain open; ADM-020 personalization and wider indexing remain open. No migration, new persistence model or external provider activation. Regression tests authored, not executed locally.

Increment 21: B-03 native invitation row now supports encrypted transactional delivery, bounded retry and lease fencing, safe status and cancellation by invitation removal. Host email adapter, worker scheduling, key management, provider receipts and optional notification preference enforcement remain open. B-02 workspace environment selector now respects the session project ceiling; worker and canonical team authorization remain open. No live email sent or provider configured.

Increment 22: reuse the existing Resend adapter through an explicit platform-only invitation transport; retry age is bounded to 12 hours, with provider deduplication window qualification required. B-03 now needs actual dedicated host scheduling, provider settings, receipt and preference integration rather than a second email transport. No email was sent.

Increment 23: B-02 has a native canonical project ownership binding and transfer/archival guards, and explicit organization-bound machine ingress ceilings. Catalog/release/application ownership consolidation, full resource authorization, worker revalidation and canonical machine account lifecycle remain open. No legacy migration required.

Increment 24: B-05 managed Console credential rotation and role-pinned host machine mapping implemented, with one-time reveal and stale-revision rejection. Native service account store and dedicated machine ingress consolidation are still open. Clean schema versioning retained; no customer migration required. Prior invitation typecheck error corrected in source.

Increment 25: native project owner role checks now gate catalog, releases and application routes/search for mapped browser identities with native administration enabled. Per-resource overrides, canonical persisted resource owner references, worker revalidation and service account consolidation remain open.

Increment 26: live provisioning worker rechecks the persisted host capability at the atomic claim and supports explicit revocation. Other worker families and native service-account authority are still separate; no claim of full ADM-013 closure.

Increment 27: native project-level direct role assignment and deny precedence added, with member removal invalidation, role archive/update guards and Console UI. Remaining B-02 work is canonical resource reference and project-team consolidation, plus broader policy/worker coverage. No live provider activated.

Increment 28: native platform machine lifecycle and Console ingress integrated; clean-install persistent provider and end-to-end runtime verification remain. No provider activated.

Increment 29: ADM-012 and ADM-018 source criteria implemented with verification pending. Native role lifecycle and direct project denies, account lifecycle and actual introspection integration test added. Remaining batch 1/2 partial tasks are ADM-008, ADM-011, ADM-013 and ADM-014. Canonical binding/team/resource persistence and complete worker/alternate path authorization are not asserted closed.

Increment 30: native ownership and team-search read paths integrated; cross-organization duplicate ownership rejected. Remaining write-side ownership, project binding lifecycle and team persistence consolidation are open.

Increment 31: ADM-020 source criteria completed for the bundled documentation/integration directory, personal home and permission-scoped team/project search. No arbitrary filesystem indexing or external search service added. Verification pending.

Increment 32: ADM-008 native binding lifecycle source implemented with live enforcement, host ceilings and explicit owner UI. Native mode requires newly provisioned bindings before granting project access. No cross-organization transfer or historical migration; provider and clean-install verification pending.

Increment 33: ADM-017 project-resource permission request lifecycle implemented for the supported native permission inventory, with independent approval, expiry, deny precedence and binding/ownership fences. Retention is bounded with 30-day terminal payload cleanup and preserved audit events. Per-resource overrides and broader central authorization remain ADM-013/014 work. Verification pending.

Increment 34: ADM-021 source implemented with current-owner team attribution, exact project commit/environment reports, catalog inventory and evidence freshness counts. Historical attribution, DORA/cost/campaign data remain out of scope under ADM-022. Verification pending.
