# IDP administration and identity governance

Baseline: 5edec0a42ab330b8cfc887beaa21f170cb1136be. See [original functional gap assessment](IDP_FUNCTIONAL_GAP_ANALYSIS.md). This is a development tracker, not a production-readiness certificate.

## Architectural decision: reuse before replacing

A Kingsman realm is a security boundary with its own identity store, clients, signing/session configuration and users. An organization is a membership entity within a realm; one realm can contain multiple organizations. Application tenant realms must not be repurposed implicitly as platform organizations. For a dedicated-realm deployment, map one platform organization to a dedicated realm explicitly; for a shared realm, bind every organization-scoped operation to verified membership and issuer/subject. Do not treat a realm ID, email, display label or catalog owner as a grant.

| Existing component | Reuse decision |
| --- | --- |
| packages/kingsman/src/index.ts | IdentityPlatform, createOrganization, inviteOrganization, accept invite, session revocation; use dedicated platform identity context, not application-tenant tokens. |
| packages/kingsman/src/runtime-admin.ts | Existing organization membership and client administration with host-managed privileged memberships. Extend through explicit authorized platform adapters if needed. |
| packages/kingsman/src/saas-access.ts | AccessService supports tenant-scoped roles, permissions, ABAC, grant fences and membership revocations. Use default deny and explicit grant authority; existing SDK reexports must not be mistaken for console enforcement. |
| packages/authorization/src/index.ts | Reexports SDK authorization; SDK identity access reexports Kingsman. Reuse canonical evaluator, not a second role engine. |
| packages/tenancy/src/index.ts | Tenant service exports; qualify isolation contract for platform organization scope. |
| packages/collaboration/src/index.ts | Scoped revision service; reuse revision/conflict patterns where appropriate. |
| console/src/server/developer-teams.ts | Existing persisted project teams, roles, review digests, membership, ownership, revision and audit. Preserve read/invite-only delegation and project grants until a migration is qualified. |
| console/src/server/browser-auth.ts | Existing OIDC browser sessions, CSRF, renew and logout. Keep identity and credentials server-side. |
| console/src/server/routes/operator-grants.ts | Existing scoped credential grants; do not confuse with organization membership. |
| @saplings/murphi-ui | Reuse UI components. |
| Notifications, governance, workflows, search, reporting, observability | Candidate reuse for subsequent work; inspect APIs before implementation. |

## Delivery tracker

Status: implemented (static change, tests not executed), partial (existing limited scope), planned (not implemented), external verification (provider-dependent). No item is declared closed without tests.

| ID | Priority | Work | Status | Acceptance |
| --- | --- | --- | --- | --- |
| ADM-001 | P0 | Settings navigation and authenticated principal/role display | Implemented; verification pending | All roles can open settings without exposing credentials. |
| ADM-002 | P0 | Security and workspace context entry points | Partial | Existing session controls and scope preferences reused; personal session inventory and selective revocation still needed. |
| ADM-003 | P0 | Dedicated Teams navigation | Implemented; verification pending | Existing project selector and authorization constrain team workspace; no-project state works. |
| ADM-004 | P0 | Custom team role preview, update and archive | Implemented; verification pending | Server review digest, affected principals, revisions, stale/replay rejection, in-use archive denial; no additional delegation. |
| ADM-005 | P0 | Editable personal profile | Planned | Identity-provider claims read-only unless supported; local attributes persisted under issuer/subject and scoped to self. |
| ADM-006 | P0 | Personal preferences | Planned | Durable theme, locale, time zone and notification preferences; no secrets. |
| ADM-007 | P0 | Session inventory and selective revoke | Planned | Own sessions only, current session handling, audit and revoke verification. |
| ADM-008 | P0 | Platform realm/organization mapping | Planned | Verified issuer/subject, explicit provisioning and membership; deny cross-realm/organization access; no application credentials. |
| ADM-009 | P0 | Organization directory and lifecycle | Planned | Create/list authorized organizations; owner protection, membership, pagination, scope checks. |
| ADM-010 | P0 | User directory and invite lifecycle | Planned | Search, invite, accept, revoke, expiry, suspend/reactivate, offboard and session/grant revocation. |
| ADM-011 | P0 | Organization teams spanning projects | Planned | Canonical team membership and explicit project bindings; migrate existing project teams without privilege expansion. |
| ADM-012 | P0 | Organization roles and assignments | Planned | Kingsman AccessService adapter; default deny, explicit delegable permissions, scope constraints, custom role lifecycle. |
| ADM-013 | P0 | Central effective access and policy enforcement | Planned | Every API, worker, export and search evaluates actor/scope; deny precedence; negative cross-org tests. |
| ADM-014 | P0 | Team rename/archive and ownership migration | Planned | No orphaned ownership; explicit destructive confirmation and audit. |
| ADM-015 | P0 | Audit integration and access reviews | Partial | Existing audit/team events; organization filters, correlation, revocations and retention tests required. |
| ADM-016 | P1 | Email invitations and notification preferences | Planned | Single-use invitation, resend/revoke, no secret logs; reuse notification service. |
| ADM-017 | P1 | Access requests and approvals | Planned | Expiring approvals, separation of duties, scoped role binding and revocation. |
| ADM-018 | P1 | Service accounts and API tokens | Planned | Least privilege, expiry, rotation, revocation, actor attribution. |
| ADM-019 | P1 | SSO group sync/SCIM | External verification | Explicit mapping, deprovisioning, real test IdP qualification. |
| ADM-020 | P1 | Developer home, global search, documentation and integrations | Planned | Permission-aware results and personal/team views. |
| ADM-021 | P1 | Team scorecards and ownership dashboards | Planned | Aggregate existing catalog and evidence with scope and freshness. |
| ADM-022 | P2 | Maturity campaigns, DORA, costs, AI recommendations | Planned | Qualified evidence, ownership and privacy constraints. |

## First implementation

New settings and project-team navigation use existing session and project context. Team role editing uses existing role-preview, role-update and role-archive routes; only read and invite are offered, with explicit inherit/allow/deny. Backend continues to enforce permissions, active role, revision, affected-member digest and active-assignment checks. Existing catalog entry remains. No realm creation, organization mapping, new access policy, profile mutation or privilege widening is introduced in this increment.

## Verification

Run existing console browser suite and team API tests, then add browser role lifecycle coverage and SQLite/Postgres contract parity verification. The initial commit adds a settings/teams navigation browser scenario and API assertions for review digest, stale revision, unauthorized actor, denied invite and archive lifecycle. These tests are authored but not executed here. Before merging, run formatter, typecheck, build, API/browser suites and security checks. No live identity-provider changes or migrations are made.

Subsequent sequence: qualify the platform identity adapter and migration ADR, then org/user lifecycle, organization teams, scoped role bindings, profile persistence and session lifecycle. Keep all existing application tenant and operator surfaces isolated.
