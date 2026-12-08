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
| ADM-005 | P0 | Editable personal profile | Partial — browser display name and bio implemented; avatar/contact and provider editing pending | Identity-provider claims read-only unless supported; local attributes persisted under issuer/subject and scoped to self. |
| ADM-006 | P0 | Personal preferences | Implemented for SQLite browser identity; verification pending | Durable theme, locale, time zone and notification preferences; no secrets. |
| ADM-007 | P0 | Session inventory and selective revoke | Partial — console expiry and native Kingsman self-session inventory/revocation implemented; console multi-session integration and audit pending | Own sessions only, current session handling, audit and revoke verification. |
| ADM-008 | P0 | Platform realm/organization mapping | Partial — opt-in live membership enforcement and delegated provider integration; live qualification and full migration pending | Verified issuer/subject, explicit provisioning and membership; deny cross-realm/organization access; no application credentials. |
| ADM-009 | P0 | Organization directory and lifecycle | Partial — verified organization directory, owner rename and member administration; mapped creation/archive and binding UI pending | Create/list authorized organizations; owner protection, membership, pagination, scope checks. |
| ADM-010 | P0 | User directory and invite lifecycle | Partial — console user/invite/accept/role/suspend/reactivate/removal UI and API; email, realm-wide user provisioning and external grant cleanup pending | Search, invite, accept, revoke, expiry, suspend/reactivate, offboard and session/grant revocation. |
| ADM-011 | P0 | Organization teams spanning projects | Partial — native organization teams, project bindings and membership UI/API implemented; legacy team migration pending | Canonical team membership and explicit project bindings; migrate existing project teams without privilege expansion. |
| ADM-012 | P0 | Organization roles and assignments | Partial — built-in member/admin assignments and custom organization team roles implemented; arbitrary project permission bindings pending | Kingsman AccessService adapter; default deny, explicit delegable permissions, scope constraints, custom role lifecycle. |
| ADM-013 | P0 | Central effective access and policy enforcement | Partial — strict live membership ceiling and delegated team permission enforcement; workers/non-enterprise scopes and full role binding migration pending | Every API, worker, export and search evaluates actor/scope; deny precedence; negative cross-org tests. |
| ADM-014 | P0 | Team rename/archive and ownership migration | Partial — native team rename/archive and legacy rename implemented; legacy team archival and ownership migration pending | No orphaned ownership; explicit destructive confirmation and audit. |
| ADM-015 | P0 | Audit integration and access reviews | Partial — organization-scoped audited identity/team mutations and UI export; request class audit; cross-resource correlation, pagination/retention and live sink qualification pending | Existing audit/team events; organization filters, correlation, revocations and retention tests required. |
| ADM-016 | P1 | Email invitations and notification preferences | Partial — single-use native invite lifecycle and stored preference; durable delivery provider integration pending | Single-use invitation, resend/revoke, no secret logs; reuse notification service. |
| ADM-017 | P1 | Access requests and approvals | Blocked — B-02/B-04: authoritative scoped grants and approval policy required | Expiring approvals, separation of duties, scoped role binding and revocation. |
| ADM-018 | P1 | Service accounts and API tokens | Partial — canonical Kingsman account revocation added; platform scope and Console UI/API integration pending | Least privilege, expiry, rotation, revocation, actor attribution. |
| ADM-019 | P1 | SSO group sync/SCIM | External verification | Explicit mapping, deprovisioning, real test IdP qualification. |
| ADM-020 | P1 | Developer home, global search, documentation and integrations | Partial — scoped project directory filter added; global search and other surfaces pending | Permission-aware results and personal/team views. |
| ADM-021 | P1 | Team scorecards and ownership dashboards | Partial — project-scoped catalog ownership dashboard; attributed scorecard evidence pending | Aggregate existing catalog and evidence with scope and freshness. |
| ADM-022 | P2 | Maturity campaigns, DORA, costs, AI recommendations | Blocked — B-06: qualified team-attributed evidence, campaign policy and provider contracts missing | Qualified evidence, ownership and privacy constraints. |

## First implementation

New settings and project-team navigation use existing session and project context. Team role editing uses existing role-preview, role-update and role-archive routes; only read and invite are offered, with explicit inherit/allow/deny. Backend continues to enforce permissions, active role, revision, affected-member digest and active-assignment checks. Existing catalog entry remains. No realm creation, organization mapping, new access policy, profile mutation or privilege widening is introduced in this increment.

## Verification

Run existing console browser suite and team API tests, then add browser role lifecycle coverage and SQLite/Postgres contract parity verification. The initial commit adds a settings/teams navigation browser scenario and API assertions for review digest, stale revision, unauthorized actor, denied invite and archive lifecycle. These tests are authored but not executed here. Before merging, run formatter, typecheck, build, API/browser suites and security checks. No live identity-provider changes or migrations are made.

Subsequent sequence: qualify the platform identity adapter and migration ADR, then org/user lifecycle, organization teams, scoped role bindings, profile persistence and session lifecycle. Keep all existing application tenant and operator surfaces isolated.

## Increment 2 — personal settings and native organization discovery

- Browser-only GET/PUT /auth/my-settings derives the identity from a verified browser session and pinned issuer. It reuses OIDC introspection, origin/CSRF checks and SQLite ConsoleStore. The new repository stores presentation fields only, with issuer/subject hashing, bounded input and revision compare-and-swap. No role, credential, external identity claim or tenant access can be modified. Local/scoped bearer credentials cannot edit settings. The existing production startup injects the SQLite repository; hosted Postgres parity is not claimed.
- Settings UI supports display name, bio, theme, locale, time zone and a stored email preference. Theme tokens apply to the console and locale/time zone format the current local session expiry. Email delivery is not wired. Avatar, external profile editing and multi-device session inventory remain incomplete.
- Kingsman IdentityPlatform.listMyOrganizations uses native realm sessions and rechecks the session/account within a realm transaction before listing only the caller's memberships. Cursor output is bounded; underlying IdentityStore.list is not a paginated database query. This is reusable package functionality, not a connected console organization provider. External OIDC access tokens cannot be substituted for native Kingsman sessions. Explicit realm binding, org lifecycle and authorization integration remain planned.
- Existing Platform overview now filters the already authorized project directory; this is not platform-wide search or a new authorization mechanism.
- Added persistence, identity isolation, invalid input, CAS, browser auth/CSRF, privilege injection and Kingsman membership tests. Authored, not executed. Remaining verification includes browser visual/E2E tests, formatting/build/typecheck, Postgres parity and external providers. No task is marked closed.

Next dependency remains ADM-008: implement explicit trusted platform identity binding with a provider-specific membership port; enforce organization scope before granting access or migrating project teams. Do not assume the configured console issuer is a tenant realm or convert a display ID into membership.

## Increment 3 — existing team lifecycle and Kingsman native sessions

- Added rename to the existing DeveloperTeams repository, route, operator policy and shared team UI. Rename preserves the stable team ID, owner, membership and resource bindings; checks the existing members permission and expected revision inside the same SQLite transaction; appends team audit evidence. Tests cover foreign project/ordinary member denial and stale revisions. Archival is deliberately not added yet because catalog, release and provisioning references must be reconciled atomically before a team is made unavailable.
- Added Kingsman native listMySessions/revokeMySession methods using the authenticated native realm session, not caller-supplied identity or a raw session cookie for the target. Only active same-user session handles are listed; another user's target and the current session are rejected; revocation is transactional. Existing token/session verification observes the revoked flag. Native storage scans are bounded at output, not query; console-local browser sessions use a separate store and still need their own inventory, rotation-race-safe revocation and audit adapter. Tests are authored, not run.
- Important integration blocker: current Kingsman access tokens include the built-in school-platform audience plus the client audience, while Console enterpriseAuthenticator requires an exact singleton audience. Qualify a dedicated console audience configuration in Kingsman and its introspection contract before wiring it as the platform identity provider. Do not relax exact-audience validation or reinterpret application tenant realms. ADM-008 remains planned.

## Increment 4 — dedicated platform identity audience

Kingsman now supports a host-managed public browser client with `clientAudienceOnly: true`, issuing an exact singleton audience. A separate confidential introspection client can explicitly set `introspectAccessFor: ['console-browser']`. Validation requires a named public client with singleton audience, authenticated confidential client-secret introspection, a bounded target list, and an active native user session. Delegation never applies to refresh tokens, arbitrary clients, or tokens with additional audiences. The new introspection response uses Bearer token_type for the opted-in path; legacy audience and token_type behavior stays unchanged. Console enterprise exact-audience policy is unchanged. Tests cover exact audience, rejecting school-platform audience, unrelated client, refresh-token delegation denial, and legacy client isolation. No external identity is configured or activated here. Deployment must still configure a dedicated platform issuer, console browser client, confidential introspection client and verified subject grants, then qualify the provider against console and establish organization/project bindings. Tests are authored, not run.

## Increment 5 — nine-item backlog iteration, part A

Native Kingsman organization administration now includes a paginated member directory and invitation listing, reissue and revoke. An active same-realm session and owner/admin membership are checked inside the transaction. Only a non-secret public invitation ID is returned in inventory, and reissue invalidates previous tokens for that recipient. Acceptance requires an enabled verified-email account and consumes the invitation. Existing legacy invitations without a public handle are not listed; reissue for the same recipient invalidates them. These are package-level methods, not new console endpoints. The email delivery provider/outbox and actual platform identity binding remain pending. Added tests for non-admin and foreign org denial, unverified recipient, reissue, revoke and replay.

The canonical Kingsman IdentityService now has revision-fenced permanent service account revocation: the account and current credential are revoked in one audited transaction. Existing rotation rejects revoked accounts; the raw token is never listed. The SDK integration test is authored but unexecuted. These credentials are not accepted by the IDP console middleware without an explicit platform scope integration.

Team Administration now reuses the project catalog to show components owned by the selected team's stable ID, with pagination, retry and current-page totals. This is ownership inventory, not a verified team-attributed quality score. No project grants were widened. A blocked-work register is maintained separately (see next increment).

## Increment 6 — read-only trusted organization navigation and blocker register

Kingsman delegated access introspection supplies a fresh, bounded membership list from the realm store, not the JWT's old organization claim. The console accepts this claim only for a verified subject-bound browser session under the pinned issuer with an explicit host-provisioned `platformOrganizations` map in `SAPLINGS_CONSOLE_ENTERPRISE`. The map has one owner organization per project and rejects overlaps. The result intersects mapped projects with existing Console project grants. Missing/malformed membership claims expose no directory. Raw bearer tokens cannot use the directory endpoint. The existing API authorization remains unchanged except for binding browser introspection to the actual session subject and permitting this read-only endpoint. Organization owner/member labels do not confer Console roles. The Teams page can navigate among already granted project teams; it does not create global teams or authorize other projects.

Example configuration fragment (not applied to any host):

```json
{
  "platformOrganizations": [
    { "id": "actual-kingsman-org-id", "name": "Engineering", "projects": ["portal", "platform"] }
  ]
}
```

All nine formerly planned items now have a specific partial or blocked disposition. See [IDP administration blocked work register](IDP_ADMINISTRATION_BLOCKERS.md). No completed acceptance or production-readiness claim is made. Tests are authored, not run.

## Increment 7 — membership enforcement (opt-in)

`SAPLINGS_CONSOLE_ENTERPRISE.enforcePlatformOrganizations: true` requires every configured enterprise project to have an explicit organization binding and every request to use a subject-bound browser verification with valid current membership metadata. The existing project grant becomes an upper bound: projects absent from live membership are removed before the existing route checks and project list. Empty membership returns zero projects; malformed or unavailable claims and raw enterprise bearer authentication fail closed. Organization role labels never elevate the Console role. Legacy discovery-only mode is unchanged. Emergency access is disabled for strictly scoped principals pending independent redemption fencing; local administrator and separately configured machine grants are unchanged. Existing background worker and non-enterprise credential migration remain open. Browser project refresh now replaces the authorized snapshot rather than keeping previously accessible projects. Kingsman form endpoints accept HTTP Basic client authentication (reject mixed body and header credentials), matching the existing Console introspection client. Tests added, not executed; strict mode is not activated on a host by this PR.

## Increment 8 — organization member administration integration

The opted-in Kingsman provider now exposes a confidential-client organization operation port; only clients with explicit `administerOrganizations: true` and named exact-audience public client delegation can use it. The provider independently verifies the access token, live session, current owner/admin membership and organization ID. Native invitation/member methods are shared by native sessions and the delegated port. Revision-checked built-in member/admin role changes are owner-only; protected owner/self removal is denied, other membership removal revokes the target's native sessions and outstanding invites atomically. Mutation audit events exclude tokens and email addresses. Console `platformOrganizationAdmin: true` requires strict membership enforcement, uses its own pinned issuer and server-side confidential credentials, and requires fresh browser MFA for writes. The Teams screen includes member directory, manual invitation issuance/revocation, member/admin assignment, removal and audit/export. It does not create arbitrary custom organization permission roles or create platform project bindings. Provider account suspension, invitation acceptance UI, email delivery, organization creation/binding UI, cross-project canonical teams and complete audit/worker migration are still open. Native realm session revocation may sign the affected user out of other organizations in that realm; it does not disable the realm account. Tests authored, not executed. The feature remains opt-in and no host configuration is changed.

## Increment 9 — canonical organization teams and custom team roles

Native Kingsman storage now includes organization-wide team entities, explicitly scoped project bindings, active organization-member assignments, custom role create/update/archive and team rename/archive. Current organization membership is checked in the provider transaction; console passes a server-derived project ceiling through the confidential administration port. Team visibility and mutations require all bound projects to remain in the caller's project ceiling. The custom permission vocabulary is deliberately limited to teams:read and teams:rename, evaluated with canonical Kingsman AccessService; no arbitrary project capability or administrator elevation can be granted. Members can list assigned teams and rename only with a delegated role. Owners/admins can manage team bindings and role lifecycle, with revision fences, limits, in-use role archive prevention, and organization audit. Removal from native or host-managed organization membership removes native team bindings in the same transaction. The console includes creation, project selection, assignment, role controls, rename/archive and error feedback. Existing project-local teams are unchanged, no automatic migration or resource ownership transfer; organization-wide roles are team-scoped only. Tests authored, not executed.

## Increment 10 — organization suspend/reactivate and native MFA

Organization administrators can suspend and reactivate eligible organization members using the same revision-fenced provider/API/UI. Suspend removes active organization membership and team assignments, revokes native sessions and pending invitations, and preserves the user's previous organization role in a suspended directory record. Reactivate restores that role only, not team bindings or previous tokens. Realm account state is unchanged. Owner/self protection and owner-only management of administrator roles remain; suspended accounts cannot bypass the suspension through invitation acceptance or host member-add. Permanent removal also clears suspended records. Console audits identify the organization admin request class; provider audit includes scoped action/actor/target.
 
The delegated mutation port now requires fresh native MFA inside the provider transaction in addition to Console step-up. Kingsman records a session MFA timestamp only after successful required TOTP verification and emits signed auth_time/amr claims from that session (not from an unverified OTP or token refresh). Stale or absent MFA denies delegated mutations; read-only requests remain available. Host browser sign-in integration must still honor fresh login requests and deploy the correct TOTP configuration. New tests are authored, not executed.

## Increment 11 — invitation acceptance, owner rename and scope hardening

A pre-provisioned enterprise subject can accept a mapped organization invitation from the Console with the organization ID and one-time code, even before they have an active membership. The confidential port verifies the current access token/session, intended organization, verified email and single-use code; delegated acceptance always assigns ordinary member status and never creates a project grant. Suspended memberships remain ineligible. Owners can rename the organization using its revision; native membership discovery supplies the current name without changing host project bindings. Team lists are bounded and paginated; role updates are denied if active assignments exist outside the administrator's project ceiling. Authored tests cover foreign org invite denial, replay, rename and scope-limited role mutation. Existing realm provisioning and organization archival remain host-managed.

### Configuration and verification sequence

1. Provision a dedicated Kingsman realm with organizations enabled and required TOTP for platform administrators. Configure an exact-audience public browser client (`clientAudienceOnly: true`) and separate authenticated confidential client with `introspectAccessFor: ['console-browser']` and `administerOrganizations: true`. Use a durable IdentityStore and resolve the confidential secret from the host secret store. Do not use application tenant credentials.
2. Set Console enterprise issuer, audience, introspection endpoint, client credentials and existing subject grants. Define a complete non-overlapping `platformOrganizations` project map. Enable `enforcePlatformOrganizations: true` and `platformOrganizationAdmin: true` only in a qualified environment. Configure the exact pinned OIDC browser endpoints and client; the host login integration must honor fresh MFA sign-in.
3. Verify member/owner access, invited subject with an empty current project list, invitation acceptance, role/suspension transitions, project list shrink, cross-org denials, fresh/stale MFA, team scope and audit; check job/worker and machine identity migration before rollout. No production settings changed by these commits. Local full repository execution was unavailable (container could not resolve GitHub); CI is required and not asserted passing.
