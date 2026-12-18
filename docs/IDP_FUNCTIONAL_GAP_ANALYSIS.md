# Saplings IDP — Functional gap analysis

Text-preserving repository edition of `Saplings_IDP_Functional_Gap_Analysis.docx` (8 December 2026, v1.0). The original Word layout is not reproduced. This is the historical main-branch baseline; subsequent implementation status is tracked in [IDP_ADMINISTRATION_GOVERNANCE.md](IDP_ADMINISTRATION_GOVERNANCE.md).

## Original page 1

```text
SAPLINGS / PLATFORM ENGINEERING                   PRODUCT CAPABILITY REVIEW



Saplings IDP
Functional gap analysis
Product administration, access governance & developer experience
READ-ONLY REVIEW | 8 December 2026 | v1.0

Executive decision
Prioritize an integrated Settings and Organization Administration experience before expanding peripheral features.
Existing project-scoped team administration and identity mechanisms are valuable, but they are not a unified
organization-level user and authorization product. Build on the existing services; avoid parallel identity or permission
stores.

Review baseline
Repository: https://github.com/snrakshith/saplings/tree/main
Commit: 5edec0a42ab330b8cfc887beaa21f170cb1136be
Main commit: docs/project self serve (#112), 8 Dec 2026, 12:07 UTC. Recursive tree returned 7,359 entries, not
truncated. Targeted source review covered UI, routes, data model and package entry points. No branch, PR, commit or
repository change was made.

How to interpret the inventory
  State                  Meaning

  Present                Concrete relevant UI/API or implementation inspected; not a runtime certification.

  Partial                Some relevant implementation exists, but the target user journey or scope is incomplete.

  Not found              No dedicated implementation found in inspected surfaces; not proof of repository-wide absence.

  Verify                 Filename/package or adjacent capability exists, but sufficient behavior was not inspected.
P0 = adoption/security foundation; P1 = enterprise usability and operational scale; P2 = differentiation. No readiness
percentage is asserted: this is a scoped static review, not a full integration test or deployed-system audit.

Contents
2. Profile and security • 3. Organization and teams • 4. Roles and governance • 5. IDP and developer experience • 6.
Market benchmark • 7. Target product design • 8. Delivery and acceptance • 9. Source register




                                                                                              08 DEC 2026 • MAIN BRANCH AUDIT | 1
```

## Original page 2

```text
SAPLINGS / PLATFORM ENGINEERING                  PRODUCT CAPABILITY REVIEW


2 / Profile, settings & security
  Feature                    State        Evidence / gap                                                              Priority

  Dedicated personal                      Sidebar has overview, access preview, catalog, audit, grants and
                             Not found                                                                                P0
  settings                                projects; no dedicated developer settings entry in inspected shell. [R1]

                                          Sidebar shows operator ID and role; customer portal shows actor ID. Add
  View own identity          Partial                                                                                  P0
                                          personal identity details and source-of-truth indicator. [R1,R6]

                                          No dedicated developer profile editor found. Name, photo, bio, contact
  Edit profile / avatar      Not found                                                                                P0
                                          details and read-only IdP claims need clear ownership. [R1]

                                          Customer organization name and offline sync preferences are not
  Personal preferences       Not found    developer profile preferences. Add locale, time zone, theme and default     P1
                                          workspace. [R6]

                                          Browser auth implements login/callback, CSRF and session verification.
  Sign in via OIDC           Present                                                                                  P0
                                          [R4]

  Session renew and logout   Present      Renew/refresh, local/global logout; App links for fresh MFA sign-in. [R4]   P0

  Session/device                          Revocation and renewal exist; no personal device/session listing or
                             Partial                                                                                  P0
  management                              selective revoke UI verified. [R4]

                                          Fresh MFA flow and Kingsman account primitives; self-service developer
  MFA and account
                             Partial      factor enrollment, recovery codes and password workflow not verified.       P0
  recovery
                                          [R4,R8]

                                          Managed operator grants are scoped credentials, not personal token
  Developer API tokens       Partial                                                                                  P1
                                          center. Kingsman API key source exists. [R5,R8]

                                          Notifications package and management component paths exist; personal
  Notification preferences   Verify                                                                                   P1
                                          subscription UI not established. [R10]

                                          No self-service linked account management verified. Expose safe IdP-
  Connected accounts         Not found                                                                                P1
                                          managed account links; never surface provider tokens. [R4]

                                          Console audit admin view, access policy preview and customer activity
  My activity / access       Partial                                                                                  P0
                                          exist; personal effective-access/activity view needed. [R1,R6,R7]


Design rule
Profile settings must not allow edits to authoritative identity claims without IdP support. For SSO-managed users, link to
the identity provider for password/MFA changes and expose local preferences separately. Never mix customer tenant
credentials with platform operator sessions.




                                                                                              08 DEC 2026 • MAIN BRANCH AUDIT | 2
```

## Original page 3

```text
SAPLINGS / PLATFORM ENGINEERING                  PRODUCT CAPABILITY REVIEW


3 / Organization, teams & membership
  Feature                     State       Evidence / gap                                                             Priority

                                          Projects/tenants and runtime organization membership exist; no
  Organization directory      Not found                                                                              P0
                                          developer organization-wide directory verified. [R1,R6,R9]

  Create/list developer                   Project-scoped team UI and GET/POST routes with persisted team
                              Present                                                                                P0
  teams                                   records. [R2,R3]

                                          Team name, owner, members, roles, effective permissions and revision
  Team details / owners       Present                                                                                P0
                                          visible. [R2]

                                          Recipient-specific, one-time token issuance; accept and revoke exposed.
  Invite member               Present                                                                                P0
                                          [R2,R3]

                                          UI shows token for manual sharing; email delivery/resend not verified.
  Invitation email & resend   Partial                                                                                P1
                                          [R2]

  Remove team member          Present     UI and action endpoint support removal with revision. [R2,R3]              P0

  Ownership transfer          Present     Request and approval flow in UI and route. [R2,R3]                         P0

                                          No team rename/archive actions found in inspected team route or UI;
  Edit / archive team         Not found                                                                              P1
                                          retain ownership migration safeguards. [R2,R3]

                                          Developer team route and storage key are project-scoped. Organization
  Cross-project teams         Not found                                                                              P0
                                          teams spanning projects not established. [R3]

  User search / bulk                      Team UI selects principals or accepts typed IDs; central searchable
                              Not found                                                                              P0
  lifecycle                               developer directory and bulk operations not verified. [R2]

                                          Runtime offboarding and customer membership effects exist; platform-
  Suspend / offboard user     Partial                                                                                P0
                                          wide offboarding with grant/session revocation not established. [R9]

  Group hierarchy / team                  Nested teams and IdP group sync not verified; access review explicitly
                              Not found                                                                              P1
  sync                                    excludes external IdP group membership. [R3]

                                          Customer name preferences; team review requests (not direct
  Customer organization
                              Partial     mutation); Kingsman runtime ordinary member add/remove. Separate           P0
  admin
                                          audience. [R6,R9]


Critical sequencing
Introduce organization membership first, then canonical teams and scoped project assignments. Keep legacy project
teams isolated until an explicit migration maps team IDs, memberships and ownership. Do not infer access from
descriptive catalog owner metadata.




                                                                                               08 DEC 2026 • MAIN BRANCH AUDIT | 3
```

## Original page 4

```text
SAPLINGS / PLATFORM ENGINEERING                 PRODUCT CAPABILITY REVIEW


4 / Roles, access & governance
  Feature                    State       Evidence / gap                                                           Priority

                                         Admin, editor, operator, viewer; managed delegated grants cannot issue
  Built-in console roles     Present                                                                              P0
                                         admin. [R3,R5]

                                         Role, project/environment scopes, TTL, issue and revoke; credential
  Scoped operator grants     Present                                                                              P0
                                         shown once. [R5]

  Custom team role                       UI offers read or read+invite; backend custom delegation limited to
                             Partial                                                                              P0
  creation                               read/invite. [R2,R3]

                                         Existing team member gets a team role or default member; revision-
  Assign role to user        Present                                                                              P0
                                         checked API. [R2,R3]

                                         Backend preview/update/archive routes exist; corresponding UI not
  Edit/archive role          Partial                                                                              P0
                                         found in TeamAdministration. [R2,R3]

  Organization custom                    No unified org-wide role editor or permission matrix established. Team
                             Not found                                                                            P0
  roles                                  roles cannot grant project/environment access. [R3]

                                         Team member schema has one nullable role_id; organization/group
  Group/multi-role binding   Not found                                                                            P1
                                         multi-role policy not verified. [R3]

                                         Existing project/tenant/environment preview and team access review;
  Effective access preview   Partial                                                                              P0
                                         no unified arbitrary-principal entitlement explorer. [R3,R7]

  Access requests /                      Ownership transfer and customer review workflows exist; generic
                             Partial                                                                              P1
  approvals                              resource-access request lifecycle not verified. [R2,R6]

                                         Admin console audit includes filters, page export and older events; UI
  Audit and export           Present                                                                              P0
                                         explicitly not external tamper-proof service. [R7]

                                         Audit repository/delivery and Postgres files exist; external immutable
  Audit retention / SIEM     Verify                                                                               P1
                                         retention and delivery qualification not assessed. [R10]

                                         OIDC is implemented; SCIM provisioning, enterprise group mapping and
  SSO/SCIM lifecycle         Partial                                                                              P1
                                         deprovision sync not established by reviewed source. [R4,R9]

                                         Managed grants and emergency-access route exist; named service-
  Service accounts / JIT     Verify                                                                               P1
                                         account lifecycle and general JIT UI not verified. [R5,R10]


Permission principle
Existing team grants are deliberately narrowing, not a mechanism for escalation. Preserve that boundary. Add explicitly
scoped organization/project bindings and enforce deny-by-default across all API actions, background workers, catalog
search and exports.




                                                                                            08 DEC 2026 • MAIN BRANCH AUDIT | 4
```

## Original page 5

```text
SAPLINGS / PLATFORM ENGINEERING                  PRODUCT CAPABILITY REVIEW


5 / IDP capabilities & experience
  Feature                     State       Evidence / gap                                                              Priority

                                          Existing-template selection, reviewed source, archive, mock/live controls
  Project self-service        Present                                                                                 P0
                                          and operation history. Live requires qualification. [R11]

  Software component                      Register, filter, inspect component records and ownership metadata.
                              Present                                                                                 P0
  catalog                                 [R12]

  Capability catalog search   Present     Search current catalog group and export capability catalog. [R12]           P1

  Global search / command                 Catalog-local search exists; unified permission-aware search across
                              Partial                                                                                 P1
  palette                                 people, docs and resources not verified. [R12]

                                          Component/team links exist; org-wide dependency/ownership graph
  Ownership graph             Partial                                                                                 P1
                                          and orphan remediation not verified. [R12]

                                          Scorecard workspace with scoped release evidence, policy review and
  Quality scorecards          Present                                                                                 P1
                                          export. [R12]

                                          Scorecards exist; rollups by owning team and organization, trends and
  Team maturity dashboard     Partial                                                                                 P1
                                          action lists not verified. [R12]

                                          No cross-team remediation campaign workflow established in reviewed
  Engineering campaigns       Not found                                                                               P2
                                          surfaces. [R12]

                                          Capability catalog exposes package docs; entity-linked docs-as-code
  Docs hub / TechDocs         Partial                                                                                 P1
                                          discovery across services not verified. [R12]

                                          Platform overview exists; My teams, resources, requests, favorites and
  Personal developer home     Not found                                                                               P1
                                          recent work not verified. [R1]

  Infra, deployment,                      Dedicated workspaces and route files exist; full behavior and providers
                              Verify                                                                                  P1
  security                                outside this audit. [R10]

                                          Adapter governance and integration tools workspace paths exist; central
  Integrations / webhooks     Verify                                                                                  P1
                                          integration health/credential rotation not assessed. [R10]

                                          Metering, reporting and observability packages exist; org/team cost
  FinOps / DORA / insights    Verify                                                                                  P2
                                          attribution and delivery metrics UI not assessed. [R10]


Avoid duplicating existing functionality
Preserve the current provisioning, catalog, scorecard and evidence workspaces. Add coherent navigation, shared
ownership and permission context, and team-level aggregation. Existing provider qualification and mock/live separation
remain release gates.




                                                                                             08 DEC 2026 • MAIN BRANCH AUDIT | 5
```

## Original page 6

```text
SAPLINGS / PLATFORM ENGINEERING                   PRODUCT CAPABILITY REVIEW


6 / Market benchmark
Comparison is directional, using publicly documented features rather than a claim of full product parity. Some functions
are commercial-tier or installation-dependent.

  Product              Relevant pattern                                   Adapt to Saplings

  GitHub Enterprise    Organizations, nested teams, scoped/custom         Central org admin, team access and membership
  [M1]                 roles, audit, SSO/SCIM.                            lifecycle.

                       Personal preferences, groups/subgroups,
                                                                          Settings center, namespace scopes, service-account
  GitLab [M2]          inherited project access, custom permissions and
                                                                          controls.
                       service accounts.

                       Software catalog, templates, search, docs-as-      Connected catalog, service documentation and
  Backstage [M3]
                       code.                                              global discovery.

                       Users/teams, resource-level RBAC, scoped self-     Unified permissions, resource-scoped actions and
  Port [M4]
                       service, dynamic policies, view-as capability.     entitlement preview.

                       Team ownership, maturity reports, custom roles     Team dashboards, scorecard standards and
  OpsLevel [M5]
                       and campaigns.                                     remediation initiatives.


Required versus differentiating
P0: an administrator must be able to find a developer, invite or deactivate them, create a team, define and assign an
allowed role, scope project access, inspect effective permissions and see evidence of changes. A developer must be able
to see and maintain their account and security settings.
P1: directory synchronization, service accounts, team dashboards, global search, notifications, approval inbox, saved
views, documentation discovery and integration management.
P2: standards campaigns, automated remediation, advanced access analytics, DORA and cost attribution, richer team
topology, and AI-assisted recommendations. Do not prioritize these above the access foundation.

Product boundaries
Saplings should provide developer self-service and platform governance rather than reimplement a complete identity
provider, Git host, ticketing product or observability stack. Integrate these systems through contracts with clear
ownership, credentials, scopes, and health status.




                                                                                           08 DEC 2026 • MAIN BRANCH AUDIT | 6
```

## Original page 7

```text
SAPLINGS / PLATFORM ENGINEERING                     PRODUCT CAPABILITY REVIEW


7 / Recommended product design
  Navigation                      Screens / key operations

                                  Profile; preferences; security; sessions; connected accounts; notifications; personal access and
  My settings
                                  activity.

                                  Overview; general settings; users; pending invitations; teams; roles & permissions; access
  Organization admin
                                  requests; service accounts; identity integrations; audit.

                                  Members; team leads; owned services; projects; environments; access bindings; scorecards;
  Team workspace
                                  activity; notification contacts.

                                  Overview; members and access; components; environments; releases; provisioning; security;
  Project workspace
                                  project settings.

                                  My teams and services; recent work; pending approvals; favorite resources; search and
  Developer home
                                  documentation.

                                  Keep SaaS operator console and customer administration as separate audiences with explicit
  Operator / customer
                                  credentials and resource scopes.


Proposed domain model (logical, not current schema)
Organization → Membership → Principal (human or service). Organization → Team → TeamMembership. Organization →
Project → Environment → Resource. Role → Permission; RoleBinding binds principal or team to a role and a scope.
Invitation, AccessRequest, Approval, Session and AuditEvent are lifecycle entities. A team may own multiple
components/projects without ownership automatically conferring administrative rights.

Illustrative permission registry
organization.read/manage; users.read/invite/suspend; teams.read/create/manage; roles.read/create/update/assign;
projects.read/create/manage; catalog.read/write; deployments.request/approve/execute; secrets.metadata.read;
audit.read/export. Use separate security-sensitive actions and avoid wildcard delegation.

Built-in role templates (proposed)
Org owner (protected); organization admin; platform engineer; team lead; developer; security reviewer; release
approver; auditor; read-only member; service account with explicit permissions. Define defaults and scope boundaries
centrally; never give a role creator powers beyond their own delegable permissions.

Suggested API boundary
GET/PATCH /me; GET/DELETE /me/sessions/:id; /organizations/:orgId/users, /teams, /roles, /bindings, /invitations,
/access-requests, /audit. These are design proposals, not existing endpoints. Use revision/ETag, pagination, idempotency,
actor attribution and transactional mutation + audit.




                                                                                                 08 DEC 2026 • MAIN BRANCH AUDIT | 7
```

## Original page 8

```text
SAPLINGS / PLATFORM ENGINEERING                  PRODUCT CAPABILITY REVIEW


8 / Prioritized delivery & acceptance
  Workstream                  Priority    Acceptance criteria / definition of done

                                          Profile read/edit local attributes; IdP-managed fields locked; accessible settings
  A. Settings & identity      P0
                                          navigation; session list/revoke; tests for CSRF, stale token and other-user access.

                                          Org-scoped directory, invite/accept/revoke/expire; suspend/reactivate; last-owner
  B. Org & user lifecycle     P0
                                          protection; offboarding revokes sessions and bindings; cross-org denials.

                                          Create/update/archive team; add/remove members; create/preview/edit/archive role;
  C. Teams & role UI          P0
                                          assign scoped roles; prevent privilege escalation and orphaned ownership.

                                          Resource registry and effective decision service; enforce every
  D. Authorization
                              P0          route/worker/search/export; migration from existing grants without widening access;
  unification
                                          deterministic deny precedence.

                                          Audit actor/action/target/scope/outcome; redaction, filters, exports and correlation;
  E. Audit & access reviews   P0/P1
                                          review expiry/revocation; test audit failure and retention policies.

                                          Group mapping and sync, optional SCIM/SSO integration, named service accounts,
  F. Enterprise identity      P1
                                          token rotation/expiry; qualified against test provider.

                                          My work dashboard, org/team catalog, permission-aware search, notifications, docs
  G. Developer productivity   P1
                                          and access requests; mobile/responsive and keyboard acceptance.

  H. Engineering                          Team maturity rollup, campaigns, DORA/FinOps with clear data freshness and scope;
                              P2
  intelligence                            actionable remediation.


Cross-cutting release gates
Use existing contracts where suitable. Unit tests for policy composition; API contract tests for all positive/negative scope
combinations; persistence/restart and migration tests; browser end-to-end flows for admin, member and revoked user;
accessibility, audit, redaction, concurrency and recovery. External provider tests must remain explicitly blocked until
credentials/test tenants exist. Mock success is not proof of live readiness.

Suggested measurements
Track P0 journey acceptance pass rate, authorization denial coverage, offboarding completion latency, invitation
completion rate, time to first project, audit delivery lag and support burden. Establish baseline first; propose 100% P0
acceptance before declaring administration ready. Avoid equating code count or tracker status with production
readiness.




                                                                                               08 DEC 2026 • MAIN BRANCH AUDIT | 8
```

## Original page 9

```text
SAPLINGS / PLATFORM ENGINEERING                 PRODUCT CAPABILITY REVIEW


9 / Source register & limitations
Repository references below are relative to the pinned commit. Open
https://github.com/snrakshith/saplings/blob/5edec0a42ab330b8cfc887beaa21f170cb1136be/ followed by the path. Line
references are approximate ranges of inspected evidence.
R1 — console/src/web/app/Sidebar.tsx (45–155); Console.tsx (235–380); App.tsx (28–115).
R2 — console/src/web/catalog/teams/TeamAdministration.tsx (50–417), mounted by
console/src/web/catalog/CatalogWorkspace.tsx (139–151).
R3 — console/src/server/developer-teams.ts (12–223, 268–328); console/src/server/routes/developer-teams.ts (18–
184); catalog-team-repositories.ts (25–45).
R4 — console/src/server/browser-auth.ts (81–309); console/src/web/app/App.tsx (28–115).
R5 — console/src/web/app/OperatorGrants.tsx (60–185); console/src/server/routes/operator-grants.ts (10–55).
R6 — console/src/web/app/CustomerPortal.tsx (94–276); CustomerAccounts.tsx (74–138);
console/src/server/routes/customer.ts (56–239).
R7 — console/src/web/app/AccessPreview.tsx (35–107); ConsoleAudit.tsx (38–67).
R8 — packages/sdk/src/kingsman/saas-accounts.ts (64–239), saas-membership.ts (4–23); saas-api-keys.ts (path only);
packages/authorization/src/index.ts (2–3).
R9 — console/src/web/tenants/KingsmanRuntimeAdmin.tsx (74–240); console/src/server/routes/runtime-tenant.ts (69–
163); identity-provisioning.ts (targeted inspection).
R10 — Recursive tree inventory: packages/notifications, search, metering, reporting, observability;
console/src/server/audit-delivery.ts, routes/emergency-access.ts and infrastructure/adapter workspaces (existence, not
full behavioral validation).
R11 — console/src/web/projects/self-service/ProjectSelfService.tsx (321–913).
R12 — console/src/web/catalog/CatalogWorkspace.tsx (52–271); design/CatalogComponents.tsx (74–329);
quality/ScorecardWorkspace.tsx (90–561).

Public benchmark sources (accessed 8 Dec 2026)
M1 — https://docs.github.com/en/enterprise-cloud%40latest/organizations
M2 — https://docs.gitlab.com/auth/user_permissions/ ; https://docs.gitlab.com/user/profile/preferences/
M3 — https://backstage.io/docs/core-features/generated-index/
M4 — https://www.docs.port.io/platform-administration/users-and-teams/manage-users-teams/ ;
https://docs.port.io/governance/governance-across-pillars/scope-building-permissions-across-teams-and-users/
M5 — https://docs.opslevel.com/docs/roles ; https://docs.opslevel.com/docs/teams ;
https://docs.opslevel.com/docs/getting-started-with-campaigns
Limitations: targeted static inspection only; no code execution, deployed UI walkthrough, migration test, CI verification or
full endpoint enumeration. One mistaken notification component path returned 404; notification behavior is therefore
marked Verify. Not found means not established in inspected sources, not a definitive absence. Priorities and target
architecture are recommendations, not existing project commitments.




                                                                                         08 DEC 2026 • MAIN BRANCH AUDIT | 9
```
