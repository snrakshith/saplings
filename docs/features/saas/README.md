# SaaS feature handbook

Release: 0.17.0 · 182 stable feature IDs · product, technical design and engineering backlog

This is the consolidated human-readable feature specification. Inventory, local reference mappings and source audit are not production certification. All open P0/P1/P2 requirements remain applicable; no feature is approved solely because it is cataloged.

## Contents

- [Identity](#identity)
- [Tenancy](#tenancy)
- [Billing](#billing)
- [Security](#security)
- [Notifications](#notifications)
- [Storage](#storage)
- [Analytics](#analytics)
- [Workflows](#workflows)
- [Developer](#developer)
- [Configuration](#configuration)
- [Operations](#operations)
- [Business](#business)
- [Shared acceptance and release controls](#shared-acceptance-and-release-controls)
- [Historical records](#historical-records)

## Shared acceptance and release controls

The following requirements apply separately to every feature; document exceptions explicitly, with owner approval and source-bound evidence.

### Product and public API

- Expose documented operations only; fail explicitly when unavailable; preserve existing public API compatibility unless a migration is documented.
- Configure prerequisites, invoke documented operation, validate scope and inputs before side effects, return success or explicit error, reconcile durable/external effects, and review recovery evidence.
- Registry: `sapling.invokeCapability(ctx, featureId, action, input)`; `ActorContext`, `JsonRecord`, generic result `unknown`; require `capabilities:<featureId>:<action>` and domain authorization. For payment collection, refunds and billing webhooks also consult [Cashfree contracts](../../technical-specifications/CASHFREE_PAYMENTS.md).

### Common P0 / P1 / P2 backlog

- [ ] P0: Implement the feature-specific requirement below, apply its domain security controls, exercise invalid-input, permission/scope and failure branches, and remove unguarded side effects.
- [ ] P1: Apply domain execution and observability controls; implement explicit failure classification, bounded execution and safe recovery. Preserve operation identity and reconcile ambiguous external effects before retrying.
- [ ] P1: Execute exact feature acceptance, feature-specific unit and integration fixtures including restart, concurrency, outage and rollback where applicable; record expected vs actual outputs and state. Execute representative staging checks with redacted source-bound evidence for real browsers, databases, brokers and providers.
- [ ] P2: Document configuration, permissions, dependencies, recovery, upgrades and rollback; agree SLOs, limits and alert owners, verify ceilings and error rates; obtain code-owner and independent security/operations review.
- [ ] Exit: every applicable task accepted, explicit risk exceptions approved, source-bound evidence attached, required release gates passed. Separate engineering completion from live validation.

Shared acceptance: disabled features, unauthorized actors, unknown operations and frozen tenants must fail without side effects; configured domain policy must prevent disclosure of unauthorized rows/fields. Schema and policy hooks do not replace application-specific authorization.

Historical v0.15 hardening: SDK root refactor did not certify any feature. See [readiness assessment](../../technical-specifications/PRODUCTION_READINESS_015.md); feature-specific integrations still need proof.

- **identityPlatform** (SAAS-005, SAAS-006, SAAS-007, SAAS-009, SAAS-011, SAAS-013, SAAS-014, SAAS-015, SAAS-018): The **separate** `@saplings/kingsman` now has confidential client introspection/revocation, refresh replay session invalidation, constrained client-credentials scopes, MFA replay fencing and remember-me expiry fixes. This does **not** automatically upgrade the old SaaS identity route or complete federation/WebAuthn; integrate and test the realm explicitly (`tests/v015.test.mjs`).
- **gateway** (SAAS-052, SAAS-055, SAAS-059, SAAS-060, SAAS-066, SAAS-067, SAAS-131, SAAS-133): The **separate** `@saplings/harbor` now has distributed transactional rate/ban store adapters, API-key authentication, optional bot challenge driver and actual verified TLS-proxy ingress checks. This does **not** automatically protect application routes: configure the gateway/plugins, durable storage, upstream scopes and driver integrations (`tests/v015.test.mjs`).
- **export** (SAAS-061, SAAS-064, SAAS-089, SAAS-090, SAAS-099, SAAS-129, SAAS-130): The direct SDK `exportTenantData` now uses scoped domain policies, explicit collection allowlists, cursor pagination, field projection and a 5,000-row bounded synchronous limit. Production fails closed without policies and a paged store. Other exports and imported resource routes still need their own acceptance tests (`tests/v015.test.mjs`).

Source audit: [machine-readable findings](../../technical-specifications/saas-gap-audit.json) and [audit matrix](../../technical-specifications/SAAS_182_GAP_AUDIT.md). Ownership mapping: [package ownership](../../architecture/FEATURE_OWNERSHIP_V017.md).

## identity

**Primary consumer:** Account owner / identity administrator.

**Domain security (P0):** Treat all credential/token input as sensitive; no token or password in logs; verify identity, actor, tenant and least-privilege permissions before action.

**Execution and consistency (P1):** Account/session state and credential hashes must be tenant scoped; unique constraints, atomic credential changes and revocation propagation across replicas.

**Engineering owner:** Identity engineer.

**Observability (P1):** Authentication success/failure by reason, challenge expiry, lockout and session revocation lag; no email/token in metric labels.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-001](#saas-001) | User registration | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-002](#saas-002) | Passwordless authentication | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-003](#saas-003) | Email verification | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-004](#saas-004) | Password reset | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-005](#saas-005) | Login and logout | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-006](#saas-006) | Session management | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-007](#saas-007) | JWT validation | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-008](#saas-008) | API key lifecycle | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-009](#saas-009) | MFA and step-up auth | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-010](#saas-010) | SSO and SAML | @saplings/kingsman | partial/provider-needed |
| [SAAS-011](#saas-011) | OAuth2 and OIDC | @saplings/kingsman | partial/provider-needed |
| [SAAS-012](#saas-012) | Social login | @saplings/kingsman | partial/provider-needed |
| [SAAS-013](#saas-013) | Device trust | @saplings/kingsman | partial/provider-needed |
| [SAAS-014](#saas-014) | Service accounts | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-015](#saas-015) | Role-based authorization | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-016](#saas-016) | Attribute-based authorization | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-017](#saas-017) | Permission policies | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-018](#saas-018) | Account lockout | @saplings/kingsman | implemented-delegate; live validation pending |

### SAAS-001

**User registration** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `register`.
- **P0 requirement:** Enforce normalized email uniqueness under concurrent registration; password policy, breached-password check and verification requirement must be configurable.
- **Acceptance (P1):** Register same email with mixed case concurrently; exactly one account, no password in result, generic duplicate response.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:258`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-002

**Passwordless authentication** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `issue`, `consume`.
- **P0 requirement:** Bind passwordless challenge to tenant, account, purpose and redirect; rate-limit issue and consumption, delivery with redacted token logs.
- **Acceptance (P1):** Consume expired, replayed, wrong-tenant and wrong-purpose challenges; only one valid session.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:261`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-003

**Email verification** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `issue`, `consume`.
- **P0 requirement:** Require authenticated email-change workflow and invalidate previous challenges when email changes; verify delivery and expiry.
- **Acceptance (P1):** Verify email twice and with a reset token; no unintended account verification.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:265`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-004

**Password reset** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `issue`, `consume`.
- **P0 requirement:** Make reset token consumption and credential rotation atomic; revoke sessions/API refresh tokens and invalidate previous resets.
- **Acceptance (P1):** Race two reset attempts; old credentials and sessions no longer work; prevent enumeration.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:269`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-005

**Login and logout** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `login`, `logout`.
- **P0 requirement:** Add MFA-aware session cookie/refresh integration, revocation propagation and brute-force protection at edge.
- **Acceptance (P1):** Login with wrong password, locked account and MFA; logout revokes session on every replica.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:273`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-006

**Session management** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `verify`, `list`, `revoke`.
- **P0 requirement:** Index session expiry, rotate refresh credentials, support per-device and all-device revocation, enforce inactivity.
- **Acceptance (P1):** Expired/revoked session rejected on every replica; no other user's session listed.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:277`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-007

**JWT validation** — Identity & access

- **Product:** JWT verification delegated to configured authentication adapter. Registered actions: `verify`.
- **P0 requirement:** Pin allowed algorithms, issuer and audience, JWKS cache/rotation and outage policy; reject malformed claims and clock skew.
- **Acceptance (P1):** Reject wrong issuer/audience, unsigned, expired, rotated and tenant-mismatched tokens.
- **Implementation:** @saplings/kingsman — Kingsman realm verifier or explicit external adapter. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-008

**API key lifecycle** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `list`, `revoke`.
- **P0 requirement:** Hash keys at rest, enforce scope subsets and expiry, rotate with overlap and owner-specific revocation.
- **Acceptance (P1):** Plain key returned once; expired/revoked keys cannot authenticate; cross-tenant listing denied.
- **Implementation:** @saplings/kingsman — Kingsman API-key service. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:306`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-009

**MFA and step-up auth** — Identity & access

- **Product:** TOTP with encrypted factor, replay prevention and MFA-gated local sessions; external federation MFA separate. Registered actions: `enroll`, `confirm`, `challenge`, `verify`, `revoke`.
- **P0 requirement:** Add recovery codes, safe factor recovery and step-up per operation; support clock drift within policy, encrypted secret rotation.
- **Acceptance (P1):** Replay same TOTP concurrently; reject unenrolled/revoked factor and stale step-up.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-010

**SSO and SAML** — Identity & access

- **Product:** SAML federation identity provider. Registered actions: `start`, `callback`, `metadata`.
- **P0 requirement:** Configure enterprise SAML broker, metadata signing, assertion audience, IdP certificate rollover and account linking.
- **Acceptance (P1):** Validate signed assertion and relay state; reject replay, wrong issuer, wrong tenant and stale metadata.
- **Implementation:** @saplings/kingsman — provider-required (NOT moved as working code). partial/provider-needed. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** OidcFederationAdapter (SAML broker); must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:328`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-011

**OAuth2 and OIDC** — Identity & access

- **Product:** OAuth2/OIDC provider. Registered actions: `authorize`, `callback`, `refresh`, `revoke`.
- **P0 requirement:** Complete OIDC provider onboarding, refresh token rotation and logout/revocation against configured identity provider.
- **Acceptance (P1):** Exercise PKCE/state/nonce and refresh rotation; reject mismatched issuer and token reuse.
- **Implementation:** @saplings/kingsman — provider-required (NOT moved as working code). partial/provider-needed. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** OidcFederationAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:329`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-012

**Social login** — Identity & access

- **Product:** Social identity provider. Registered actions: `start`, `callback`.
- **P0 requirement:** Implement provider-specific account linking with explicit verified email consent; handle duplicate accounts and provider revocation.
- **Acceptance (P1):** Two identities with same unverified email cannot link; unlink preserves account recovery.
- **Implementation:** @saplings/kingsman — provider-required (NOT moved as working code). partial/provider-needed. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** OidcFederationAdapter (social broker); must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:330`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-013

**Device trust** — Identity & access

- **Product:** Device records only; hardware attestation requires provider. Registered actions: `register`, `revoke`.
- **P0 requirement:** Add cryptographic device attestation/possession, token binding, expiry and lost-device revocation.
- **Acceptance (P1):** Unattested device remains pending; copied device ID fails trust decision.
- **Implementation:** @saplings/kingsman — SDK device record (hardware attestation missing). partial/provider-needed. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-014

**Service accounts** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `revoke`.
- **P0 requirement:** Introduce workload identity credential issuance/rotation and restrict service account grants to purpose and environment.
- **Acceptance (P1):** Revoke service credential; verify old token cannot access tenant or broader scope.
- **Implementation:** @saplings/kingsman — Kingsman API-key service. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:352`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-015

**Role-based authorization** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `setRole`, `check`, `assign`.
- **P0 requirement:** Make role assignment and resource checks consistent across direct service and capability APIs; protect privilege escalation.
- **Acceptance (P1):** Non-admin cannot grant wildcard or elevate own role; role changes affect current sessions.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:357`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-016

**Attribute-based authorization** — Identity & access

- **Product:** Rules registered in trusted application code; policy authoring external. Registered actions: `check`.
- **P0 requirement:** Define typed attribute schema, source freshness, policy version and fail-closed evaluation; cache invalidation for changes.
- **Acceptance (P1):** Missing/stale attributes deny; policy update invalidates old decision; cross-tenant ABAC denied.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-017

**Permission policies** — Identity & access

- **Product:** Rules registered in trusted application code; policy authoring external. Registered actions: `check`.
- **P0 requirement:** Add versioned policy documents, decision explanations and deny precedence with change approval and audit.
- **Acceptance (P1):** Conflicting allow/deny and malformed policies evaluated deterministically; default deny.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-018

**Account lockout** — Identity & access

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `login`.
- **P0 requirement:** Use distributed per-account/IP controls with bounded cooldown and recovery path; prevent denial of service via lockouts.
- **Acceptance (P1):** Concurrent failed attempts enforce threshold; legitimate unlock does not reset unrelated accounts.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; accounts; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:371`, `packages/sdk/src/identity/accounts.ts`, `packages/sdk/src/identity/identity.ts`, `packages/sdk/src/identity/federation.ts`, `packages/sdk/src/identity/totp.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-accounts.ts`, `packages/sdk/src/types.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## tenancy

**Primary consumer:** Tenant administrator / resource owner.

**Domain security (P0):** Verified tenant context and explicit parent/resource permissions; never trust tenant identifiers from arbitrary headers.

**Execution and consistency (P1):** Tenant-scoped transaction, RLS and parent/unique constraints; explicit lifecycle/cascade semantics and cache partitioning.

**Engineering owner:** Backend / data engineer.

**Observability (P1):** Cross-tenant denials, policy failures, transaction conflicts and tenant provisioning/offboarding age.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-019](#saas-019) | Tenant provisioning | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-020](#saas-020) | Tenant identification | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-021](#saas-021) | Tenant isolation | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-022](#saas-022) | Tenant context propagation | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-023](#saas-023) | Tenant data residency | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-024](#saas-024) | Tenant offboarding | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-025](#saas-025) | Organizations | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-026](#saas-026) | Workspaces | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-027](#saas-027) | Projects | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-028](#saas-028) | Teams | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-029](#saas-029) | Membership management | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-030](#saas-030) | User invitations | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-031](#saas-031) | Organization switching | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-032](#saas-032) | Custom roles | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-033](#saas-033) | Impersonation controls | @saplings/kingsman | implemented-delegate; live validation pending |

### SAAS-019

**Tenant provisioning** — Tenancy & organization

- **Product:** Logical provisioning only; infrastructure provisioning delegated. Registered actions: `provision`.
- **P0 requirement:** Make provisioning a resumable workflow with region, quota, seed data and compensating cleanup; bind external resource IDs.
- **Acceptance (P1):** Crash between DB and provider steps; retry uses same tenant and no orphan infrastructure.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. Kingsman identity and Harbor routing consume the SaaS tenant provisioning record
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-020

**Tenant identification** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `context`.
- **P0 requirement:** Derive tenant exclusively from verified identity/domain mapping; validate membership and reserved namespaces.
- **Acceptance (P1):** Spoofed tenant header, unknown host and stale membership never change context.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Harbor verifies ingress; SDK derives current tenant context; Kingsman owns identity
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:391`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-021

**Tenant isolation** — Tenancy & organization

- **Product:** Tenant-scoped storage; database RLS and app authorization still required. Registered actions: `check`.
- **P0 requirement:** Apply RLS to every protected table and role; enforce app row policy and verify cache/queue/blob isolation.
- **Acceptance (P1):** Two tenant sessions attempt same ID, join, export, and raw SQL; none leaks data.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. SDK RLS and field/row policy remain authoritative, not Harbor
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-022

**Tenant context propagation** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `context`.
- **P0 requirement:** Propagate verified tenant/actor/correlation through async jobs, events and outbound calls; reject absent context.
- **Acceptance (P1):** Interleaved concurrent requests/jobs retain independent context and never reuse another tenant.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK propagates trusted async context; Harbor establishes edge request context
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:391`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-023

**Tenant data residency** — Tenancy & organization

- **Product:** Physical region routing must be enforced by provider. Registered actions: `get`.
- **P0 requirement:** Implement region-aware routing and data residency policy including storage, replicas, backups and external providers.
- **Acceptance (P1):** Write/read/backup in permitted region only; fail closed for unavailable region.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. SDK physical residency; Harbor only routes configured upstreams
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-024

**Tenant offboarding** — Tenancy & organization

- **Product:** Durable, approved offboarding workflow; configure idempotent legal hold, revoke, export, purge and verification handlers. Registered actions: `request`, `approve`, `status`, `advance`.
- **P0 requirement:** Add concrete revocation/export/purge adapters and verify backup retention, quiescence, legal holds and external deletion evidence.
- **Acceptance (P1):** Retry every checkpoint after crash; hold prevents purge; no new jobs or sessions after freeze.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-025

**Organizations** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Define organization hierarchy, unique names, ownership and deletion constraints instead of generic CRUD alone.
- **Acceptance (P1):** Create duplicate org and delete with active memberships; block cross-tenant access and cascade only explicitly.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK owns organizations; Kingsman manages identity org membership
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:421`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-026

**Workspaces** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Enforce parent organization membership and workspace-level permissions, quotas and archival semantics.
- **Acceptance (P1):** Workspace moved or deleted while active project exists; enforce owner and membership invariants.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK owns workspaces; Kingsman verifies memberships
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:422`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-027

**Projects** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Add project parent constraints, lifecycle, quotas and per-project access policy.
- **Acceptance (P1):** Create project under unauthorized workspace; update immutable fields and duplicate names denied.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK owns projects; Kingsman verifies memberships
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:423`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-028

**Teams** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Enforce team membership, role bindings, naming and removal cascade policy.
- **Acceptance (P1):** Remove team with assigned permissions; stale authorization no longer grants access.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK owns teams; Kingsman verifies memberships
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:424`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-029

**Membership management** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Enforce unique membership pair, last-owner protection and invitation/role constraints.
- **Acceptance (P1):** Concurrent membership create deduplicates; removing last owner or escalating role rejected.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK owns business memberships; Kingsman validates identity membership proof
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:425`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-030

**User invitations** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `invite`, `accept`.
- **P0 requirement:** Store invitation token hashed with expiry and intended email; validate acceptance and single-use transaction.
- **Acceptance (P1):** Wrong identity, expired and reused invitation rejected; concurrent accept one membership.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:426`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-031

**Organization switching** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `switch`.
- **P0 requirement:** Revalidate membership and role on switch, issue tenant-bound context and invalidate cached grants.
- **Acceptance (P1):** Switch to unrelated org denied; old tenant token cannot read new tenant data.
- **Implementation:** @saplings/kingsman — KingsmanMembership on existing SDK membership rows. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:433`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-032

**Custom roles** — Tenancy & organization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`.
- **P0 requirement:** Version custom role grants; enforce permission subset and dependent assignment updates.
- **Acceptance (P1):** Unprivileged actor cannot create role with broader scopes; deletion of in-use role controlled.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:434`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-033

**Impersonation controls** — Tenancy & organization

- **Product:** Restricted local support sessions with recent MFA and audit; application must use verified context and preserve impersonator ID. Registered actions: `start`, `stop`.
- **P0 requirement:** Require reason, recent MFA, independent approval for sensitive scopes, short lifetime and audit.
- **Acceptance (P1):** Impersonation cannot mutate billing or impersonate nested users; stop invalidates token.
- **Implementation:** @saplings/kingsman — Kingsman-owned scoped impersonation service. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; access; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/tenancy/offboarding.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/tenancy/resources.ts`, `packages/sdk/src/runtime/store.ts`, `packages/sdk/src/identity/access.ts`, `packages/kingsman/src/saas-access.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

## billing

**Primary consumer:** Billing administrator / finance operator.

**Domain security (P0):** Verified server-calculated prices; billing authorization, currency and captured-payment ownership; no card data or checkout secrets in logs.

**Execution and consistency (P1):** Integer minor units, stable business keys, immutable finance ledger/transaction boundaries and provider reconciliation; external effects outside DB transactions.

**Engineering owner:** Billing / finance engineer.

**Observability (P1):** Duplicate charges, mismatch, pending operation age, refund reservation, settlement delta and reconciliation failures.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-034](#saas-034) | Plans and tiers | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-035](#saas-035) | Subscriptions | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-036](#saas-036) | Subscription lifecycle | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-037](#saas-037) | Free trials | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-038](#saas-038) | Usage metering | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-039](#saas-039) | Quotas | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-040](#saas-040) | Entitlements | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-041](#saas-041) | Invoices | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-042](#saas-042) | Payment collection | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-043](#saas-043) | Payment methods | @saplings/sdk | provider-needed |
| [SAAS-044](#saas-044) | Tax calculation | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-045](#saas-045) | Coupons and discounts | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-046](#saas-046) | Credits and wallets | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-047](#saas-047) | Refunds | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-048](#saas-048) | Dunning and retries | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-049](#saas-049) | Revenue metrics | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-050](#saas-050) | Webhooks for billing | @saplings/sdk | provider-needed |

### SAAS-034

**Plans and tiers** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `list`.
- **P0 requirement:** Version plan prices/currency and entitlement snapshots; enforce immutable active price references.
- **Acceptance (P1):** Changing price does not retroactively alter existing invoice or plan revision.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:444`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-035

**Subscriptions** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `list`.
- **P0 requirement:** Enforce one active subscription per intended scope, provider linkage and unique lifecycle events.
- **Acceptance (P1):** Duplicate create under retry; cross-tenant plan reference denied; no double subscription.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:454`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-036

**Subscription lifecycle** — Billing & monetization

- **Product:** Fixed-day recurring invoice scheduling; application scheduler and verified payment gateway required; proration quote available; actual plan-change posting and jurisdiction tax rules require application policy. Registered actions: `transition`, `schedule`, `issueDue`, `cancelSchedule`, `quoteChange`.
- **P0 requirement:** Post prorations to immutable financial ledger, configure timezone/month-end cycles and reconcile cancellation/renewal.
- **Acceptance (P1):** Upgrade/downgrade midcycle and cancel during renewal; exact rounding and no double invoices.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-037

**Free trials** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `start`.
- **P0 requirement:** Define trial eligibility per identity/tenant, expiration and transition to paid or restricted state.
- **Acceptance (P1):** Repeated signup cannot reset trial; concurrent expiration/upgrade produces one transition.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:478`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-038

**Usage metering** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `meter`, `get`.
- **P0 requirement:** Deduplicate usage events, support late events/window boundaries and durable aggregate reconciliation.
- **Acceptance (P1):** Replay metering event and submit around billing boundary; totals stable.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:482`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-039

**Quotas** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`, `get`.
- **P0 requirement:** Atomic quotas across replicas, reset windows and reserve/release for failed work.
- **Acceptance (P1):** 100 concurrent reservations exceed quota by zero; failed work releases only its reservation.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:496`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-040

**Entitlements** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`, `check`.
- **P0 requirement:** Version entitlement snapshots per subscription and enforce at route and worker boundaries.
- **Acceptance (P1):** Downgrade invalidates cached entitlement; unknown flag defaults deny.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:501`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-041

**Invoices** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`.
- **P0 requirement:** Add invoice numbering, jurisdiction tax fields, immutable totals and credit-note lifecycle.
- **Acceptance (P1):** Concurrent invoice creation unique; issued invoice cannot be mutated silently.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:508`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-042

**Payment collection** — Billing & monetization

- **Product:** Cashfree preferred; Razorpay or Stripe selectable. Order is not confirmation; use payments.reconcilePayment or verified provider callback. Registered actions: `order`.
- **P0 requirement:** Cashfree default: enforce server-calculated amount/customer ownership and one active checkout per invoice; add customer session expiry, settlement and ambiguous 404 recovery policies.
- **Acceptance (P1):** Sandbox hosted checkout with success/failure/timeout, signature and amount mismatch, duplicate order; ensure invoice paid only after verified capture.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-043

**Payment methods** — Billing & monetization

- **Product:** Provider tokenized payment methods; never store raw cards. Registered actions: `attach`, `list`, `detach`.
- **P0 requirement:** Implement Cashfree mandate/token flow and provider-specific attach/list/detach with consent; retain Stripe tokenized methods; never collect PAN/CVV.
- **Acceptance (P1):** Attempt another customer token, revoke method and verify recurring mandate status against sandbox.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** StripePaymentMethodsAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-044

**Tax calculation** — Billing & monetization

- **Product:** Supplied rate calculation, not jurisdiction tax determination. Registered actions: `calculate`.
- **P0 requirement:** Implement jurisdiction-specific GST/VAT determination, rounding, place of supply and invoice evidence; calculation alone is insufficient.
- **Acceptance (P1):** Test inclusive/exclusive tax, discounts, exemptions and tax-rate transitions with finance-approved fixtures.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-045

**Coupons and discounts** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `redeem`.
- **P0 requirement:** Limit coupon redemption by customer, duration, usage cap and combinability; apply transactionally.
- **Acceptance (P1):** Concurrent final redemption only one; expired/ineligible coupon denied.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:546`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-046

**Credits and wallets** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `post`.
- **P0 requirement:** Use immutable double-entry ledger, unique posting keys, currency isolation and reversal accounting.
- **Acceptance (P1):** Concurrent debit cannot overdraw; replay and reversal preserve balanced ledger.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; billing; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:547`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-047

**Refunds** — Billing & monetization

- **Product:** Cashfree refund reconciliation via payments.reconcileRefund; other providers require verified provider-specific reconciliation. Registered actions: `refund`.
- **P0 requirement:** Cashfree uses order-based refund with verified capture and reservation; add refund webhooks, partial refund settlement and provider dispute reconciliation; no blind retry.
- **Acceptance (P1):** Refund partial/full, pending->success/failure, duplicate and timeout; amounts reconcile and no over-refund.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-048

**Dunning and retries** — Billing & monetization

- **Product:** Durable retry schedule and idempotent recurring gateway; verify provider payment result. Registered actions: `enqueue`, `chargeDue`, `resume`, `sweep`.
- **P0 requirement:** Add Cashfree Subscriptions mandate authorization and charge adapter; retain Stripe recurring; recovery UI and dunning notification policy.
- **Acceptance (P1):** Expired/revoked mandate never charged; timeout and retry same invoice cannot double charge.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-049

**Revenue metrics** — Billing & monetization

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Derive revenue from immutable settled ledger; distinguish gross/net, tax, currency and refunds.
- **Acceptance (P1):** Reconcile known payment/refund fixture to provider settlement and accounting period.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:574`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-050

**Webhooks for billing** — Billing & monetization

- **Product:** Cashfree signed webhook built in when configured; Razorpay webhook retained; Stripe recurring callback separate. Registered actions: `verify`, `reconcile`.
- **P0 requirement:** Cashfree verifies timestamp+raw HMAC and reads provider capture; add refund event processing, tenant routing, key rotation and dead-letter recovery; Stripe one-time webhook separate.
- **Acceptance (P1):** Tampered raw JSON, stale signature, wrong tenant, duplicate/out-of-order event, pending refund and provider outage.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** CashfreeWebhookAdapter (default) / RazorpayWebhookAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/billing/billing.ts`, `packages/sdk/src/billing/commerce.ts`, `packages/sdk/src/billing/recurring.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/billing/billing-policy.ts`, `packages/sdk/src/billing/stripe-recurring.ts`, `packages/sdk/src/payments/razorpay-webhook.ts`, `packages/sdk/src/payments/cashfree.ts`, `packages/sdk/src/payments/stripe-payment.ts`, `packages/sdk/src/integrations/integrations.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

## security

**Primary consumer:** Security administrator / compliance operator.

**Domain security (P0):** Restrict configuration and evidence to authorized operators; redact secrets/PII; audit changes and keep policy fail closed.

**Execution and consistency (P1):** Versioned policy and source-bound evidence; immutable audit where required; bounded retention and legal hold coordination.

**Engineering owner:** Security / governance engineer.

**Observability (P1):** Denials, error classifications, coverage/skip rate, stale evidence and alert delivery latency.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-051](#saas-051) | Security scanner | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-052](#saas-052) | Runtime threat defender | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-053](#saas-053) | Secrets management | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-054](#saas-054) | Encryption at rest | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-055](#saas-055) | Encryption in transit | @saplings/harbor | implemented-delegate; live validation pending |
| [SAAS-056](#saas-056) | HTTP security headers | @saplings/harbor | partial/shared enforcement |
| [SAAS-057](#saas-057) | CORS policy | @saplings/harbor | partial/shared enforcement |
| [SAAS-058](#saas-058) | CSRF controls | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-059](#saas-059) | Rate limiting | @saplings/harbor | partial/shared enforcement |
| [SAAS-060](#saas-060) | Abuse detection | @saplings/harbor | partial/shared enforcement |
| [SAAS-061](#saas-061) | Data retention | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-062](#saas-062) | Data deletion | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-063](#saas-063) | Consent management | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-064](#saas-064) | Privacy export | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-065](#saas-065) | Audit trail | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-066](#saas-066) | IP allowlists | @saplings/harbor | partial/shared enforcement |
| [SAAS-067](#saas-067) | IP denylists | @saplings/harbor | partial/shared enforcement |
| [SAAS-068](#saas-068) | Security incident alerts | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-069](#saas-069) | Vulnerability management | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-070](#saas-070) | Compliance evidence | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-051

**Security scanner** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `scan`.
- **P0 requirement:** Expand per-category coverage and rule accuracy; require complete engine evidence and independent triage.
- **Acceptance (P1):** Run seeded safe/vulnerable fixtures across 41 categories; skipped/failed never treated as clean.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:580`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-052

**Runtime threat defender** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `assess`.
- **P0 requirement:** Add edge WAF/DDoS and route-specific abuse policy, improve signal accuracy and fail-closed dependency behavior.
- **Acceptance (P1):** Exercise legitimate and malicious staging fixtures, proxy trust, rate limit multi-replica and alert delivery.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Security defender detection lives @saplings/security; Harbor applies edge plugins
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:587`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-053

**Secrets management** — Security & governance

- **Product:** Encrypted local vault; external KMS and key rotation policy required. Registered actions: `get`, `put`, `rotate`.
- **P0 requirement:** Use KMS-backed envelope keys, rotation versions, scoped access, secret expiry and audit without values.
- **Acceptance (P1):** Rotate keys and recover old ciphertext; unauthorized read and log leakage denied.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-054

**Encryption at rest** — Security & governance

- **Product:** Configure encryption key; storage-wide encryption is infrastructure policy. Registered actions: `encrypt`, `decrypt`.
- **P0 requirement:** Apply encryption to DB/blob/backups with key lifecycle and tenant separation; authenticated encryption with AAD.
- **Acceptance (P1):** Tamper ciphertext and swap tenant context; decryption fails; key rotation tested.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-055

**Encryption in transit** — Security & governance

- **Product:** Fixed HTTPS verification and configured certificate control; certificate control plane adapter required for configuration. Registered actions: `verify`, `configure`.
- **P0 requirement:** Enforce TLS end-to-end, verified proxy identity, certificate renewal and internal mTLS where needed.
- **Acceptance (P1):** Expired/invalid cert, spoofed forwarded headers and plaintext internal connection rejected.
- **Implementation:** @saplings/harbor — GatewayTlsPolicy behind SDK Operations TLS facade. implemented-delegate; live validation pending. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-056

**HTTP security headers** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Use route-appropriate CSP/HSTS/permissions policy and prevent header overrides at proxy/app.
- **Acceptance (P1):** Test actual HTTPS responses, redirects and errors; verify headers and no conflicting values.
- **Implementation:** @saplings/harbor — Harbor edge plugin and SDK defender policy view. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-057

**CORS policy** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Validate exact origin, credentials, methods and preflight caching; avoid wildcard authenticated access.
- **Acceptance (P1):** Untrusted origin/preflight denied; allowed origin gets correct Vary and headers.
- **Implementation:** @saplings/harbor — Harbor edge plugin and SDK defender policy view. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-058

**CSRF controls** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Bind anti-CSRF token to session, trusted origins and safe cookie settings; distinguish bearer-only routes.
- **Acceptance (P1):** Cross-origin cookie POST fails; valid same-origin token succeeds; rotate session invalidates old token.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. CSRF in SDK cookie/session middleware; Harbor CORS does not replace CSRF
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-059

**Rate limiting** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Tune route/actor/tenant/global budgets with shared state, trusted proxy and retry headers.
- **Acceptance (P1):** Burst across replicas enforces limits; dependency outage fails closed; reset tested.
- **Implementation:** @saplings/harbor — Harbor edge plugin and SDK defender policy view. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-060

**Abuse detection** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Model abuse per route (signup, login, checkout), device/IP reputation and behavioral signals; add review feedback.
- **Acceptance (P1):** Normal high-volume tenant allowed under policy; abusive fixture blocked without broad false positives.
- **Implementation:** @saplings/harbor — Harbor edge plugin and SDK defender policy view. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-061

**Data retention** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `run`.
- **P0 requirement:** Integrate governance policy with every collection and blob, legal holds and backups; schedule bounded sweeps.
- **Acceptance (P1):** Held records survive expiry; retry sweep does not skip eligible rows; evidence counts match.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:632`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-062

**Data deletion** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `delete`.
- **P0 requirement:** Require explicit scope, legal hold and authorization; cascade external deletion and preserve required audit metadata.
- **Acceptance (P1):** Delete request cannot purge held data; repeated deletion idempotent and cross-tenant denied.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:642`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-063

**Consent management** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `record`, `history`.
- **P0 requirement:** Version consent purpose/text, timestamp and jurisdiction, support withdrawal propagation to processing systems.
- **Acceptance (P1):** Withdrawal prevents future tracking/delivery; history immutable and data minimized.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:643`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-064

**Privacy export** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `export`.
- **P0 requirement:** Produce approved subject-scoped export with pagination, redaction, expiry and delivery authorization.
- **Acceptance (P1):** Other user's data excluded; huge export bounded; link expires and deletion audited.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:647`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-065

**Audit trail** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `list`, `record`.
- **P0 requirement:** Use append-only durable audit with tamper evidence, access review, export and retention controls.
- **Acceptance (P1):** Attempt edit/delete as app role denied; actor/tenant/correlation reconstruct transaction.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:651`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-066

**IP allowlists** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Support CIDR, trusted proxies and route/tenant policies; no reliance on client forwarding header.
- **Acceptance (P1):** Allowlisted source works through verified proxy; spoofed header and IPv6 boundaries tested.
- **Implementation:** @saplings/harbor — Harbor edge plugin and SDK defender policy view. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-067

**IP denylists** — Security & governance

- **Product:** Enforced by configured runtime middleware; do not expose policy to clients. Registered actions: `policy`.
- **P0 requirement:** Support CIDR, expiry, provenance and safe emergency removal for deny rules.
- **Acceptance (P1):** Denied source blocked; expired entry and allow/deny precedence deterministic.
- **Implementation:** @saplings/harbor — Harbor edge plugin and SDK defender policy view. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-068

**Security incident alerts** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `list`, `ack`.
- **P0 requirement:** Connect incidents to SIEM, severity routing, escalation/SLA and immutable acknowledgement records.
- **Acceptance (P1):** Repeated signal deduplicates alerts; acknowledgement cannot suppress unrelated incidents.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:662`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-069

**Vulnerability management** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Link findings to source digest, asset, owner, severity, remediation and verified closure workflow.
- **Acceptance (P1):** False positive review expires on source change; reopened finding and duplicate IDs handled.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:667`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-070

**Compliance evidence** — Security & governance

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Version evidence with control mapping, immutable digests, retention and independent approval.
- **Acceptance (P1):** Tampered artifact rejected; access and evidence expiration tracked.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:668`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/audit/audit.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/security/security-state.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## notifications

**Primary consumer:** Application operator / recipient.

**Domain security (P0):** Validate recipient ownership and purpose consent; redact recipient and message content; enforce channel opt-out.

**Execution and consistency (P1):** Durable delivery intent, unique delivery ID, retries/DLQ and provider-specific callback idempotency.

**Engineering owner:** Integration engineer.

**Observability (P1):** Delivery/queue latency, bounce, suppression, retry count and provider error rate.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-071](#saas-071) | Transactional email | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-072](#saas-072) | Bulk email | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-073](#saas-073) | SMS | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-074](#saas-074) | Push notifications | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-075](#saas-075) | In-app notifications | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-076](#saas-076) | Notification templates | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-077](#saas-077) | User notification preferences | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-078](#saas-078) | Delivery tracking | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-079](#saas-079) | Notification retries | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-080](#saas-080) | Notification opt-out | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-081](#saas-081) | Webhooks for notifications | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-082](#saas-082) | Multilingual notifications | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-071

**Transactional email** — Communications

- **Product:** email delivery provider required. Registered actions: `send`.
- **P0 requirement:** Validate templates, recipient ownership, opt-outs and provider idempotency; implement bounce/complaint callbacks.
- **Acceptance (P1):** Sandbox send, failure/retry, duplicate and suppressed recipient; no secret/PII logs.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:670`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-072

**Bulk email** — Communications

- **Product:** Worker must register bulk delivery handler. Registered actions: `enqueue`.
- **P0 requirement:** Build bounded bulk fan-out and per-tenant rate/consent limits with progress and retry checkpoints.
- **Acceptance (P1):** Partial provider batch failure retries only failed recipients; unsubscribe honored before send.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-073

**SMS** — Communications

- **Product:** sms delivery provider required. Registered actions: `send`.
- **P0 requirement:** Add regional sender registration/template constraints, phone normalization and delivery callback verification.
- **Acceptance (P1):** Sandbox valid/invalid phone and provider throttling; opt-out and duplicate suppression.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:671`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-074

**Push notifications** — Communications

- **Product:** push delivery provider required. Registered actions: `send`.
- **P0 requirement:** Add push provider adapters, token registration/revocation and per-device consent.
- **Acceptance (P1):** Invalid token removed, wrong tenant token denied; retries do not multiply sends.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:672`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-075

**In-app notifications** — Communications

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `send`, `list`, `read`.
- **P0 requirement:** Add per-user ownership, read/unread counter and pagination with realtime updates.
- **Acceptance (P1):** Other user cannot read/mark notification; repeated mark read is idempotent.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:696`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-076

**Notification templates** — Communications

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Version templates by channel/locale and validate allowed variables, escape HTML and preview safely.
- **Acceptance (P1):** Missing/unsafe variables and invalid locale rejected; published revision immutable.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:709`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-077

**User notification preferences** — Communications

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`, `get`.
- **P0 requirement:** Enforce preference ownership, default policy and mandatory transactional category exceptions.
- **Acceptance (P1):** Changing preference blocks only eligible category; concurrent changes preserve last approved state.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:710`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-078

**Delivery tracking** — Communications

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `list`.
- **P0 requirement:** Normalize vendor statuses, dedup callbacks and expose redacted delivery history with retention.
- **Acceptance (P1):** Out-of-order callback cannot regress delivered status; recipient history tenant scoped.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:715`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-079

**Notification retries** — Communications

- **Product:** Register delivery handler. Registered actions: `enqueue`.
- **P0 requirement:** Apply idempotent retry schedule, transient vs permanent classification and DLQ with operator replay.
- **Acceptance (P1):** Retry transient only; permanent failure DLQ and no duplicate delivered message.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-080

**Notification opt-out** — Communications

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `optOut`.
- **P0 requirement:** Implement one-click signed opt-out, consent audit and suppression propagation.
- **Acceptance (P1):** Replay signed unsubscribe safe; wrong tenant and altered recipient rejected.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:729`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-081

**Webhooks for notifications** — Communications

- **Product:** Signed Sapling callback envelope; vendor-specific adapters can override. Registered actions: `verify`, `reconcile`.
- **P0 requirement:** Implement vendor-specific signature verification, timestamp/replay handling and status transitions.
- **Acceptance (P1):** Tampered, stale, replayed and unknown provider callback cannot alter delivery record.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-082

**Multilingual notifications** — Communications

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `render`.
- **P0 requirement:** Implement locale fallback, template revision, ICU pluralization and channel escaping.
- **Acceptance (P1):** Missing translations fall back deterministically; unsafe HTML variables escaped.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:739`, `packages/sdk/src/integrations/integrations.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## storage

**Primary consumer:** Document owner / data operator.

**Domain security (P0):** Object/row ACL and tenant prefixes; validate sizes and types, redact private metadata; no public access by default.

**Execution and consistency (P1):** Durable version/checksum, bounded streaming, atomic metadata/state transitions and external storage lifecycle reconciliation.

**Engineering owner:** Storage / database engineer.

**Observability (P1):** Storage failures, transfer sizes, restore integrity, rejected uploads and retention lag.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-083](#saas-083) | Object storage | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-084](#saas-084) | File uploads | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-085](#saas-085) | Presigned download URLs | @saplings/sdk | provider-needed |
| [SAAS-086](#saas-086) | File metadata | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-087](#saas-087) | File versions | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-088](#saas-088) | Document management | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-089](#saas-089) | Import pipelines | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-090](#saas-090) | Data export | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-091](#saas-091) | Backup and restore | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-092](#saas-092) | Data migrations | @saplings/sdk | provider-needed |
| [SAAS-093](#saas-093) | Full-text search | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-094](#saas-094) | CDN integration | @saplings/sdk | provider-needed |
| [SAAS-095](#saas-095) | Media processing | @saplings/sdk | provider-needed |
| [SAAS-096](#saas-096) | Data validation | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-097](#saas-097) | Soft delete | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-098](#saas-098) | Data archival | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-099](#saas-099) | Data masking | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-083

**Object storage** — Data & content

- **Product:** Storage adapter required in production. Registered actions: `upload`, `download`, `list`, `delete`.
- **P0 requirement:** Enforce tenant object ownership, encryption/versioning, multipart/streaming limits and lifecycle policy.
- **Acceptance (P1):** Cross-tenant keys and oversized files denied; version restore and delete semantics verified.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-084

**File uploads** — Data & content

- **Product:** Storage adapter required in production. Registered actions: `upload`, `download`, `list`, `delete`.
- **P0 requirement:** Stream uploads with size/type checks, content sniffing and quarantine/malware scanner; prevent path traversal.
- **Acceptance (P1):** Reject mismatched MIME, traversal, oversized multipart and unsafe archive fixtures.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-085

**Presigned download URLs** — Data & content

- **Product:** Presigned URL provider; use tenant-scoped object key. Registered actions: `sign`.
- **P0 requirement:** Sign only authorized tenant object/version with bounded TTL; support download revocation where required.
- **Acceptance (P1):** Wrong owner/prefix and expired URL denied; signed URL cannot read other version.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** S3PresignAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:773`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-086

**File metadata** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `get`.
- **P0 requirement:** Validate metadata schema, ownership, size/checksum and redact sensitive values.
- **Acceptance (P1):** Untrusted metadata cannot change owner or storage key; update conflicts handled.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:774`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-087

**File versions** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `get`.
- **P0 requirement:** Implement version listing, restore, concurrency and retention with real object storage.
- **Acceptance (P1):** Concurrent writes retain versions; deleted/held version remains according to policy.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:782`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-088

**Document management** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Define document schema, ACL, version linkage, state and storage lifecycle beyond CRUD.
- **Acceptance (P1):** Create invalid blob reference; cross-tenant share and delete denied; revision conflict.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:783`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-089

**Import pipelines** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `import`.
- **P0 requirement:** Use streaming validated import, per-row errors, dedup checkpoints and bounded transactions.
- **Acceptance (P1):** Retry partial import no duplicates; invalid rows quarantined and progress recoverable.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:784`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-090

**Data export** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `export`.
- **P0 requirement:** Stream large exports with field/row authorization, manifests, checksums, expiry and audit.
- **Acceptance (P1):** Export only visible fields; cancellation and large datasets bounded.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:785`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-091

**Backup and restore** — Data & content

- **Product:** Bounded encrypted tenant logical backup; physical DB and object-store backup still external. Registered actions: `backup`, `restore`, `status`.
- **P0 requirement:** Add physical DB PITR, object-store version restore, encrypted key recovery and restore approval.
- **Acceptance (P1):** Restore tenant and full system in isolated environment; measure RTO/RPO and integrity.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-092

**Data migrations** — Data & content

- **Product:** Migration runner executes reviewed migrations outside requests. Registered actions: `plan`, `apply`, `status`.
- **P0 requirement:** Add versioned schema migration runner, locking, dry-run, rollback and cross-tenant data transformation plan.
- **Acceptance (P1):** Concurrent migration only one runner; interruption safe; schema downgrade tested where supported.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** GitHubWorkflowAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-093

**Full-text search** — Data & content

- **Product:** Bounded cursor-based search and optional database search; dedicated full-text index for scale. Registered actions: `search`.
- **P0 requirement:** Use indexed tenant-scoped FTS with stable pagination, language configuration and relevance limits.
- **Acceptance (P1):** Live Postgres explain plan confirms index and RLS; no cross-tenant results.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-094

**CDN integration** — Data & content

- **Product:** CDN provider. Registered actions: `purge`, `configure`.
- **P0 requirement:** Bind CDN cache keys, tenant/domain ownership, cache purge idempotency and TLS control plane.
- **Acceptance (P1):** Purge permitted tenant paths only; verify origin response and cache invalidation in sandbox.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** CloudflareCacheAdapter + GitHubWorkflowAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:808`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-095

**Media processing** — Data & content

- **Product:** Media processing worker. Registered actions: `transform`, `status`.
- **P0 requirement:** Isolate media processing worker, enforce pixel/codec limits, content verification and output ACL.
- **Acceptance (P1):** Malformed and huge image rejected; retry deterministic output; tenant isolation.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** MediaCapabilityAdapter + Sharp transformer; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:809`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-096

**Data validation** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `validate`.
- **P0 requirement:** Define versioned domain schemas, unknown-field policy and reusable typed DTOs on every entry point.
- **Acceptance (P1):** Invalid nested types and unsafe keys rejected; schema changes compatibility-tested.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:810`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-097

**Soft delete** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `delete`.
- **P0 requirement:** Implement soft-delete visibility on all reads, restore permissions and retention transition.
- **Acceptance (P1):** Deleted item invisible except approved restore; held item not hard-deleted.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:811`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-098

**Data archival** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `archive`.
- **P0 requirement:** Define archive transition, storage class, retrieval delay, integrity and legal holds.
- **Acceptance (P1):** Archive and restore with verified checksum; held objects retained and access scoped.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:812`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-099

**Data masking** — Data & content

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `mask`.
- **P0 requirement:** Define field sensitivity classification and context-aware masking; ensure export/log paths obey it.
- **Acceptance (P1):** Privileged role sees approved field; default views and errors contain no sensitive values.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:813`, `packages/sdk/src/storage/storage.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/storage/media.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## analytics

**Primary consumer:** Product analyst / authorized viewer.

**Domain security (P0):** Consent and tenant/subject authorization; pseudonymize or redact PII; enforce report limits.

**Execution and consistency (P1):** Versioned event schema, dedup keys, time-window semantics and reproducible query snapshots; bounded indexing and aggregation.

**Engineering owner:** Analytics engineer.

**Observability (P1):** Ingestion lag, duplicate/rejected event rate, query duration and aggregation discrepancies.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-100](#saas-100) | Product events | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-101](#saas-101) | User identification | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-102](#saas-102) | Group analytics | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-103](#saas-103) | Funnels | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-104](#saas-104) | Retention analysis | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-105](#saas-105) | Cohort analysis | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-106](#saas-106) | Dashboards | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-107](#saas-107) | Reports | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-108](#saas-108) | Scheduled reports | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-109](#saas-109) | Custom metrics | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-110](#saas-110) | Error tracking | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-111](#saas-111) | Experiment analytics | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-112](#saas-112) | Usage analytics | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-100

**Product events** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `track`.
- **P0 requirement:** Implement event schema version, dedup, consent and ingestion backpressure; durable batch ingestion.
- **Acceptance (P1):** Replay batch no double count; unknown tenant/user/event and consent withdrawal handled.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:814`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-101

**User identification** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `identify`.
- **P0 requirement:** Resolve anonymous-to-known identity with consent, merge rules and audit; prevent identity collision.
- **Acceptance (P1):** Merge same anonymous ID only within tenant; conflicting identity rejected.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:815`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-102

**Group analytics** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Version group membership/time dimensions and aggregate without leaking small groups.
- **Acceptance (P1):** Known group fixture totals reconcile; unauthorized group and tenant excluded.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:816`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-103

**Funnels** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Specify ordered event windows, distinct users and conversion rules; indexed query engine.
- **Acceptance (P1):** Fixture with repeated/out-of-order events yields expected funnel counts.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:817`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-104

**Retention analysis** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Define retention cohort timezone, return event and day/week boundaries; handle late events.
- **Acceptance (P1):** Fixture with DST and late data produces expected cohort retention.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:818`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-105

**Cohort analysis** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Define cohort predicates and point-in-time membership, scheduled refresh and limits.
- **Acceptance (P1):** Same input and reference time produce same cohort; membership updates audited.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:819`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-106

**Dashboards** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Add dashboard ownership, typed widget query validation, sharing and revision conflict handling.
- **Acceptance (P1):** Unauthorized edit denied; invalid expensive query rejected; concurrent revision conflict.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:820`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-107

**Reports** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Define bounded report query, permissions, async export and stable result schema.
- **Acceptance (P1):** Report fixture totals match; large range rejected or queued; export redacted.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:821`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-108

**Scheduled reports** — Analytics & insights

- **Product:** Register report worker. Registered actions: `schedule`.
- **P0 requirement:** Schedule report with timezone, misfire policy, idempotent delivery and recipient permissions.
- **Acceptance (P1):** DST/missed schedule runs once; revoked recipient no longer receives report.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-109

**Custom metrics** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Version metric definitions, aggregation types, units and cardinality budgets.
- **Acceptance (P1):** Counter/gauge semantics match fixture; high-cardinality labels bounded.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:836`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-110

**Error tracking** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `capture`, `report`.
- **P0 requirement:** Scrub stack traces and payloads, group by fingerprint, release/source maps and retention.
- **Acceptance (P1):** Sensitive stack/input redacted; repeated event dedups group; source map access restricted.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:837`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-111

**Experiment analytics** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Define assignment stability, exposure event dedup and statistical methodology; avoid peeking bias.
- **Acceptance (P1):** Fixture assignment/exposure conversion matches; variant changes do not corrupt history.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:842`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-112

**Usage analytics** — Analytics & insights

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Reconcile usage analytics to metering, define time window and aggregation semantics.
- **Acceptance (P1):** Duplicate usage events and late windows produce correct totals.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:843`, `packages/sdk/src/analytics/analytics.ts`, `packages/sdk/src/feature-flags/flags.ts`, `packages/sdk/src/tenancy/resources.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## workflows

**Primary consumer:** Workflow operator / scoped worker identity.

**Domain security (P0):** Authorize workflow type and target, least-privileged worker identity; never execute user-supplied code; validate payload.

**Execution and consistency (P1):** Durable lease/attempt/checkpoint, atomic state/outbox, stable idempotency keys and explicit compensation for external effects.

**Engineering owner:** Workflow engineer.

**Observability (P1):** Queue lag, expired leases, retry/DLQ count, workflow age and duplicate effects.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-113](#saas-113) | Background jobs | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-114](#saas-114) | Scheduled jobs | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-115](#saas-115) | Job retries | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-116](#saas-116) | Dead-letter queue | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-117](#saas-117) | Workflow orchestration | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-118](#saas-118) | Approval workflows | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-119](#saas-119) | Business rules | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-120](#saas-120) | Event-driven automation | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-121](#saas-121) | Webhook triggers | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-122](#saas-122) | Idempotency | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-123](#saas-123) | Outbox pattern | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-113

**Background jobs** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `enqueue`, `list`.
- **P0 requirement:** Enforce leased worker execution, bounded payloads, idempotent handlers and cancellation.
- **Acceptance (P1):** Worker dies after claim; lease recovery executes at most one committed local effect.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:844`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-114

**Scheduled jobs** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `enqueue`, `list`.
- **P0 requirement:** Implement cron/timezone and misfire rules, durable schedule and dedup across replicas.
- **Acceptance (P1):** Concurrent schedulers and DST transition produce defined one-run behavior.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:844`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-115

**Job retries** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `requeue`.
- **P0 requirement:** Classify retryable errors, enforce max attempts and jitter; preserve idempotency.
- **Acceptance (P1):** Transient succeeds after retry; permanent/exhausted job goes DLQ once.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:853`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-116

**Dead-letter queue** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `list`, `requeue`.
- **P0 requirement:** Add DLQ access, redaction, search, reason and approved replay with original key.
- **Acceptance (P1):** Requeue unauthorized or completed job denied; replay preserves identity and audit.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:854`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-117

**Workflow orchestration** — Workflows & automation

- **Product:** Workflow worker required; no arbitrary code evaluation. Registered actions: `start`.
- **P0 requirement:** Version workflow definitions, validated DAG/steps, compensation, cancellation and crash recovery.
- **Acceptance (P1):** Fail after external effect; reconcile rather than duplicate; terminal and compensation states audited.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-118

**Approval workflows** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `request`, `decide`.
- **P0 requirement:** Require distinct approver, eligibility, expiry and immutable decisions; prevent self-approval.
- **Acceptance (P1):** Concurrent approve/reject only one terminal state; requestor cannot approve prohibited action.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:878`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-119

**Business rules** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `evaluate`.
- **P0 requirement:** Use bounded declarative rule DSL, type validation, version and decision audit; no arbitrary eval.
- **Acceptance (P1):** Invalid expression rejected; missing fields and conflicting rules deterministic.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:879`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-120

**Event-driven automation** — Workflows & automation

- **Product:** Register event worker. Registered actions: `enqueue`.
- **P0 requirement:** Route durable events to handlers with tenant scoping, subscription version and checkpointing.
- **Acceptance (P1):** Crash/replay of event does not duplicate local effect; poison event isolated.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-121

**Webhook triggers** — Workflows & automation

- **Product:** Timestamp signature, replay inbox and atomic outbox; configure trusted secrets. Registered actions: `verify`, `dispatch`.
- **P0 requirement:** Bind webhook source identity, signature and replay record to tenant; atomically enqueue trusted event.
- **Acceptance (P1):** Duplicate delivery and tampered/expired signature denied; crash after enqueue no loss.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-122

**Idempotency** — Workflows & automation

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `record`.
- **P0 requirement:** Use transactional business mutation + key fingerprint + response replay; expire keys only after safe retention.
- **Acceptance (P1):** Parallel same-key commits once; conflicting input 409; rollback leaves no partial effect.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:904`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-123

**Outbox pattern** — Workflows & automation

- **Product:** Atomic local append; delivery relay must be configured. Registered actions: `append`.
- **P0 requirement:** Ensure atomic domain/outbox commit, bounded relay, retry/lease and consumer dedup.
- **Acceptance (P1):** Kill relay after publish before ack; duplicate delivery tolerated and no lost event.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/workflows/automation.ts`, `packages/sdk/src/data/governance.ts`, `packages/sdk/src/workflows/worker.ts`, `packages/sdk/src/workflows/jobs.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

## developer

**Primary consumer:** API developer / service owner.

**Domain security (P0):** Authorize each route and action, validate schema, redact errors; enforce tenant and client scope.

**Execution and consistency (P1):** Versioned typed contract, bounded request/response handling, idempotency and observability where applicable.

**Engineering owner:** SDK / API engineer.

**Observability (P1):** Contract failures, request duration, rate-limit rejection, invalid DTOs and trace correlation.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-124](#saas-124) | REST API patterns | @saplings/harbor | implemented-delegate; live validation pending |
| [SAAS-125](#saas-125) | GraphQL APIs | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-126](#saas-126) | OpenAPI specification | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-127](#saas-127) | SDK clients | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-128](#saas-128) | API versioning | @saplings/harbor | implemented-delegate; live validation pending |
| [SAAS-129](#saas-129) | API pagination | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-130](#saas-130) | API filtering | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-131](#saas-131) | API rate-limit headers | @saplings/harbor | implemented-delegate; live validation pending |
| [SAAS-132](#saas-132) | Developer portal | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-133](#saas-133) | API key scopes | @saplings/harbor | partial/shared enforcement |
| [SAAS-134](#saas-134) | Webhook signing | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-135](#saas-135) | Webhook delivery | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-136](#saas-136) | Event bus | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-137](#saas-137) | Correlation IDs | @saplings/harbor | implemented-delegate; live validation pending |
| [SAAS-138](#saas-138) | Error envelope | @saplings/harbor | implemented-delegate; live validation pending |

### SAAS-124

**REST API patterns** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `envelope`.
- **P0 requirement:** Define stable REST envelope, status codes and versioned DTO/error contracts; avoid exception leakage.
- **Acceptance (P1):** Contract tests compare success/errors to OpenAPI; internal exception sanitized.
- **Implementation:** @saplings/harbor — GatewayHttpPolicies SDK binding. implemented-delegate; live validation pending. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:921`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-125

**GraphQL APIs** — APIs & developer tools

- **Product:** Application supplies vetted GraphQL executor and schema. Registered actions: `execute`, `schema`.
- **P0 requirement:** Apply per-field/row authorization, query depth/cost and batching to vetted GraphQL schema.
- **Acceptance (P1):** Cross-tenant nested resolver denied; query complexity and introspection policy enforced.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-126

**OpenAPI specification** — APIs & developer tools

- **Product:** Provide application OpenAPI document in unified config. Registered actions: `document`.
- **P0 requirement:** Generate/version OpenAPI from actual routes and validate schema drift and security definitions.
- **Acceptance (P1):** Spec validator and route contract tests fail on incompatible change or missing auth.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. SDK owns OpenAPI schema; Harbor routes versions and HTTP policy
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-127

**SDK clients** — APIs & developer tools

- **Product:** Generates TypeScript fetch client from configured OpenAPI operations; not schema-typed. Registered actions: `generate`.
- **P0 requirement:** Generate schema-typed clients with auth, cancellation, error union and version compatibility.
- **Acceptance (P1):** Type test rejects invalid DTO; mocked 4xx/5xx/abort paths return typed results.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-128

**API versioning** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `resolve`.
- **P0 requirement:** Define supported versions, deprecation headers, routing and compatibility migration strategy.
- **Acceptance (P1):** Unknown version fails explicitly; legacy supported route retains contract.
- **Implementation:** @saplings/harbor — GatewayHttpPolicies SDK binding. implemented-delegate; live validation pending. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:943`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-129

**API pagination** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `page`.
- **P0 requirement:** Use stable cursor over immutable sort key, bounded page size and tenant filter; handle deletion.
- **Acceptance (P1):** Concurrent inserts/deletes do not leak or duplicate rows beyond documented semantics.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:944`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-130

**API filtering** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `filter`.
- **P0 requirement:** Whitelist fields/operators, parameterize queries and cap nested filters and execution cost.
- **Acceptance (P1):** Unknown operator/SQL payload rejected; tenant filter cannot be overridden.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; domains; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:955`, `packages/sdk/src/data/domain-policy.ts`, `packages/sdk/src/data/data.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-131

**API rate-limit headers** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `headers`.
- **P0 requirement:** Align limit/reset/retry headers with shared limiter and gateway; expose only needed quota info.
- **Acceptance (P1):** 429 carries correct retry time; multiple replicas return consistent headers.
- **Implementation:** @saplings/harbor — GatewayHttpPolicies SDK binding. implemented-delegate; live validation pending. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:976`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-132

**Developer portal** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Implement portal access, API docs onboarding, credential management and secure content rendering.
- **Acceptance (P1):** User sees own projects/keys only; unsafe HTML and unauthorized portal edit denied.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:977`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-133

**API key scopes** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `check`.
- **P0 requirement:** Enforce API key scopes at each endpoint and worker; revoke cached grants and prevent wildcard elevation.
- **Acceptance (P1):** Key with read scope cannot mutate; revoked key rejected across replicas.
- **Implementation:** @saplings/harbor — Kingsman AccessService authorization consumed at HTTP boundary. partial/shared enforcement. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:978`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-134

**Webhook signing** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `sign`, `verify`.
- **P0 requirement:** Version signature scheme, secret rotation overlap, timestamp tolerance and replay store.
- **Acceptance (P1):** Tampered bytes, expired/replayed signature and wrong secret rejected.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK signs outbound webhook; Harbor validates ingress only
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:979`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-135

**Webhook delivery** — APIs & developer tools

- **Product:** Configure outbound destinations and signed delivery worker. Registered actions: `enqueue`.
- **P0 requirement:** Use signed outbound delivery, SSRF-safe destinations, bounded retries and DLQ with delivery history.
- **Acceptance (P1):** Private network destination blocked; receiver timeout/retry and duplicate event tolerated.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-136

**Event bus** — APIs & developer tools

- **Product:** Local event bus; durable broker external. Registered actions: `emit`.
- **P0 requirement:** Replace local-only bus with durable broker where required; define order, fan-out, consumer group and replay.
- **Acceptance (P1):** Restart node after event; consumer recovers checkpoint; duplicate delivery tolerated.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-137

**Correlation IDs** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `get`.
- **P0 requirement:** Generate/validate correlation IDs, propagate through jobs and external calls; redact untrusted values.
- **Acceptance (P1):** Concurrent requests retain distinct IDs; invalid/oversized header replaced.
- **Implementation:** @saplings/harbor — GatewayHttpPolicies SDK binding. implemented-delegate; live validation pending. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1013`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-138

**Error envelope** — APIs & developer tools

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `envelope`.
- **P0 requirement:** Define stable machine codes, HTTP mapping and validation issues; hide internal stack and secrets.
- **Acceptance (P1):** Known failure maps correct status; unexpected exception sanitized with correlation ID.
- **Implementation:** @saplings/harbor — GatewayHttpPolicies SDK binding. implemented-delegate; live validation pending. Harbor authenticates/limits ingress; SDK does not drop application-level RBAC, CSRF, business quotas or authorization.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1014`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## configuration

**Primary consumer:** Application / tenant administrator.

**Domain security (P0):** Restrict config changes and isolate tenant settings; validate allowlists, never expose secret values.

**Execution and consistency (P1):** Schema and revision version, atomic updates, audit and rollback; distributed cache invalidation.

**Engineering owner:** Platform engineer.

**Observability (P1):** Config validation failures, drift, cache propagation delay and revision conflicts.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-139](#saas-139) | Feature flags | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-140](#saas-140) | Percentage rollouts | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-141](#saas-141) | A/B experiments | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-142](#saas-142) | Environment configuration | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-143](#saas-143) | Tenant configuration | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-144](#saas-144) | Remote configuration | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-145](#saas-145) | Plugins | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-146](#saas-146) | Custom integrations | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-147](#saas-147) | White labeling | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-148](#saas-148) | Custom domains | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-149](#saas-149) | Localization | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-150](#saas-150) | Timezone handling | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-151](#saas-151) | Theme configuration | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-152](#saas-152) | App branding | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-153](#saas-153) | Maintenance mode | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-139

**Feature flags** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`, `evaluate`.
- **P0 requirement:** Version feature flag configuration, tenant/subject context and safe default; audit changes.
- **Acceptance (P1):** Missing flag disabled; permission denied for other tenant; change invalidates cache.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1015`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-140

**Percentage rollouts** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`, `evaluate`.
- **P0 requirement:** Stable deterministic hash buckets and revision-aware rollout; define subject identity and rollback.
- **Acceptance (P1):** Same subject remains in bucket; boundary percentages and rollout rollback verified.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1015`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-141

**A/B experiments** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `set`, `evaluate`.
- **P0 requirement:** Version experiment allocation, exclusion, exposure recording and metrics integration.
- **Acceptance (P1):** Variant assignment stable; duplicate exposure dedup; paused experiment stops new assignments.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1015`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-142

**Environment configuration** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `get`.
- **P0 requirement:** Define typed environment config and secret references; reject production-insecure defaults.
- **Acceptance (P1):** Missing required production env fails startup; sensitive config never exposed.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1030`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-143

**Tenant configuration** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Validate tenant settings schema, version and audit, use optimistic concurrency and cache invalidation.
- **Acceptance (P1):** Concurrent update conflicts; other tenant settings inaccessible.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1032`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-144

**Remote configuration** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Implement signed/versioned config distribution and cache refresh with safe offline fallback.
- **Acceptance (P1):** Client receives approved revision only; rollback and stale config policy tested.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1033`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-145

**Plugins** — Product configuration

- **Product:** Trusted catalog activation metadata; plugin runtime is application registered. Registered actions: `install`, `uninstall`, `list`.
- **P0 requirement:** Implement trusted plugin registry, capability isolation, permission review and upgrade/uninstall lifecycle.
- **Acceptance (P1):** Untrusted plugin cannot execute; failed activation rollback preserves configuration.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-146

**Custom integrations** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Add typed integration credential store, health checks and tenant-bound lifecycle; secrets not in metadata.
- **Acceptance (P1):** Rotate/revoke integration; other tenant cannot use credentials; failure visible.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1051`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-147

**White labeling** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Define white-label assets, domain ownership and tenant-specific rendering; sanitize supplied content.
- **Acceptance (P1):** Other tenant brand inaccessible; unsafe HTML/assets rejected; fallback theme works.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1034`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-148

**Custom domains** — Product configuration

- **Product:** DNS TXT challenge and verified activation/removal through configured routing/TLS control plane. Registered actions: `request`, `verify`, `activate`, `remove`.
- **P0 requirement:** Verify DNS challenge, certificate issuance, routing ownership and cleanup on domain removal.
- **Acceptance (P1):** Wrong TXT record denied; domain reassignment and certificate renewal tested in sandbox.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. SDK domain ownership, Harbor TLS/host routing
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-149

**Localization** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `format`.
- **P0 requirement:** Define locale negotiation, fallback, currency/number formatting and missing translation policy.
- **Acceptance (P1):** Fixtures for Indian/other locale, pluralization and invalid locale; no crash.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1063`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-150

**Timezone handling** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `format`.
- **P0 requirement:** Use explicit IANA timezone, DST policy and UTC storage; avoid ambiguous local dates.
- **Acceptance (P1):** DST gap/fold and invalid timezone fixtures produce documented behavior.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1069`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-151

**Theme configuration** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Validate theme tokens, contrast and CSS safety; version settings and defaults.
- **Acceptance (P1):** Invalid token/CSS rejected; theme updates isolated by tenant and accessibility tested.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1035`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-152

**App branding** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Validate branding assets, MIME, dimensions and content; link to tenant object ACL.
- **Acceptance (P1):** Unsafe or cross-tenant asset rejected; cache invalidation updates public brand.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1036`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-153

**Maintenance mode** — Product configuration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Enforce maintenance policy at route/worker, scoped exceptions and expiry with audit.
- **Acceptance (P1):** Maintenance blocks intended mutation, allows health and authorized recovery; expiry restores.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1037`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## operations

**Primary consumer:** SRE / platform operator.

**Domain security (P0):** Scoped service accounts, approved environment and explicit authorization for destructive operations; redact secrets.

**Execution and consistency (P1):** Bounded deadlines and retries, durable operation state and reconciled external effects; rollback and recovery runbooks.

**Engineering owner:** SRE / platform engineer.

**Observability (P1):** Operation duration/errors, dependency readiness, saturation, alert delivery and recovery time.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-154](#saas-154) | Structured logging | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-155](#saas-155) | Distributed tracing | @saplings/sdk | provider-needed |
| [SAAS-156](#saas-156) | Request metrics | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-157](#saas-157) | Application health | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-158](#saas-158) | Readiness checks | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-159](#saas-159) | Circuit breaker | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-160](#saas-160) | Retry with backoff | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-161](#saas-161) | Timeouts | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-162](#saas-162) | Bulkheads | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-163](#saas-163) | SLO and SLI | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-164](#saas-164) | Alerting | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-165](#saas-165) | Deployment pipelines | @saplings/sdk | provider-needed |
| [SAAS-166](#saas-166) | Environment provisioning | @saplings/sdk | provider-needed |
| [SAAS-167](#saas-167) | Horizontal scaling | @saplings/sdk | provider-needed |
| [SAAS-168](#saas-168) | Disaster recovery | @saplings/sdk | provider-needed |
| [SAAS-169](#saas-169) | Graceful shutdown | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-170](#saas-170) | Configuration validation | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-154

**Structured logging** — Operations & reliability

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `log`.
- **P0 requirement:** Structured logs with redaction, sampling, retention, correlation and sink backpressure.
- **Acceptance (P1):** Secret-bearing input never logged; sink outage doesn't leak or block unboundedly.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK/business audit and Harbor ingress telemetry are separate
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1077`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-155

**Distributed tracing** — Operations & reliability

- **Product:** OpenTelemetry tracing provider. Registered actions: `export`, `status`.
- **P0 requirement:** Propagate W3C trace context, bounded sampling, OTLP export and redacted attributes.
- **Acceptance (P1):** Multi-service trace correlates request/job; exporter outage bounded and no sensitive attributes.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. Trace context is shared; SDK owns internal spans and Harbor edge spans
- **Configuration:** OtlpTraceAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1080`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-156

**Request metrics** — Operations & reliability

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `observe`, `snapshot`.
- **P0 requirement:** Use low-cardinality metrics, histograms and distributed aggregation; distinguish tenant-safe views.
- **Acceptance (P1):** Known request mix yields expected counts/latencies; label cardinality bounded.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Each layer owns its own low-cardinality metrics
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1081`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-157

**Application health** — Operations & reliability

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `get`.
- **P0 requirement:** Separate liveness from readiness and expose minimal health response; prevent internal data leakage.
- **Acceptance (P1):** Dependency failure does not cause restart storm; public health contains no secrets.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Distinct app and gateway health/readiness
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1088`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-158

**Readiness checks** — Operations & reliability

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `get`.
- **P0 requirement:** Check real DB/broker/provider readiness with deadline and startup/shutdown states.
- **Acceptance (P1):** Unavailable required dependency makes instance unready; restore recovers within policy.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. SDK checks DB/provider; Harbor tracks upstream health
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1089`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-159

**Circuit breaker** — Operations & reliability

- **Product:** Executable typed utilities exported; do not expose callbacks over HTTP. Registered actions: `describe`.
- **P0 requirement:** Tune breaker thresholds, half-open concurrency and per-provider isolation; instrument transitions.
- **Acceptance (P1):** Failure burst opens breaker, one probe half-open, success restores; no cross-provider bleed.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Harbor upstream circuit breaker; SDK internal provider breaker
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-160

**Retry with backoff** — Operations & reliability

- **Product:** Executable typed utilities exported; do not expose callbacks over HTTP. Registered actions: `describe`.
- **P0 requirement:** Retry only safe/idempotent operations, classify errors, cap exponential jitter and honor cancellation.
- **Acceptance (P1):** Nonretryable not retried; maximum deadline and jitter bounds verified.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Harbor safe HTTP retry; SDK idempotent internal retry
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-161

**Timeouts** — Operations & reliability

- **Product:** Executable typed utilities exported; do not expose callbacks over HTTP. Registered actions: `describe`.
- **P0 requirement:** Propagate AbortSignal to I/O and handlers; late effects must reconcile and never double-respond.
- **Acceptance (P1):** Timeout returns bounded response; ignored cancellation cannot commit stale lease.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Harbor request timeout; SDK job/business deadline
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-162

**Bulkheads** — Operations & reliability

- **Product:** Executable typed utilities exported; do not expose callbacks over HTTP. Registered actions: `describe`.
- **P0 requirement:** Set per-tenant/provider concurrency bulkheads, bounded queues and load shedding.
- **Acceptance (P1):** Saturated tenant/provider cannot starve unrelated traffic; queue stays bounded.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. Harbor upstream concurrency; SDK tenant job bulkheads
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-163

**SLO and SLI** — Operations & reliability

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `report`.
- **P0 requirement:** Define SLI denominator, latency/error windows, burn-rate alerts and source of truth.
- **Acceptance (P1):** Known traffic fixture yields correct availability/error budget; alert triggers threshold.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1101`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-164

**Alerting** — Operations & reliability

- **Product:** Alert routing external. Registered actions: `record`, `list`.
- **P0 requirement:** Connect alert provider, escalation, cooldown, ownership and incident acknowledgement.
- **Acceptance (P1):** Duplicate alert dedup, route to correct team, retry delivery and audit.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-165

**Deployment pipelines** — Operations & reliability

- **Product:** CI/CD control plane. Registered actions: `deploy`, `status`, `rollback`.
- **P0 requirement:** Implement concrete deployment workflow, environment approval, artifact digest, health gate and rollback.
- **Acceptance (P1):** Failed rollout restores previous revision; stale callback cannot mark newer release ready.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** GitHubWorkflowAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1116`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-166

**Environment provisioning** — Operations & reliability

- **Product:** Infrastructure provisioning control plane. Registered actions: `plan`, `apply`, `destroy`.
- **P0 requirement:** Implement IaC plan/apply/destroy drivers, state lock, cost/quota and approvals; no arbitrary commands.
- **Acceptance (P1):** Plan diff approved; interrupted apply reconciled; destroy requires explicit confirmation.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** GitHubWorkflowAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1117`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-167

**Horizontal scaling** — Operations & reliability

- **Product:** Kubernetes autoscaler/control plane. Registered actions: `scale`, `status`.
- **P0 requirement:** Validate HPA min/max, resource metrics, cooldown, tenant budget and rollback.
- **Acceptance (P1):** Staging ramp scales within limits and returns baseline; missing metrics fail safely.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** KubernetesScaleAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1118`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-168

**Disaster recovery** — Operations & reliability

- **Product:** Disaster recovery provider and operational drills. Registered actions: `backup`, `restore`, `drill`.
- **P0 requirement:** Implement physical PITR and object recovery orchestration; signed evidence and RTO/RPO criteria.
- **Acceptance (P1):** Isolated restore drill verifies DB/blob consistency and measured recovery objectives.
- **Implementation:** @saplings/sdk — SDK capability adapter or provider placeholder. provider-needed. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** GitHubWorkflowAdapter; must configure a real capability adapter; provider registration is not execution.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Configure named provider, verify permissions, success, failure, replay/idempotency, tenant isolation and reconciliation against sandbox.

### SAAS-169

**Graceful shutdown** — Operations & reliability

- **Product:** Lifecycle.close() explicitly called by application shutdown hook. Registered actions: `status`.
- **P0 requirement:** Drain HTTP/realtime/jobs and close providers with deadlines; readiness false before accepting new work.
- **Acceptance (P1):** SIGTERM during active work no new claims; unfinished jobs recover via lease.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-170

**Configuration validation** — Operations & reliability

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `validate`.
- **P0 requirement:** Validate all config sections and dependency combinations; fail production insecure or missing required settings.
- **Acceptance (P1):** Malformed feature/provider config rejected; missing secrets and conflicting aliases fail.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1130`, `packages/sdk/src/platform/providers.ts`, `packages/sdk/src/platform/provider-operations.ts`, `packages/sdk/src/workflows/provider-workflow.ts`, `packages/sdk/src/platform/control-plane.ts`, `packages/sdk/src/runtime/reliability.ts`, `packages/sdk/src/platform/operations.ts`, `packages/sdk/src/workflows/worker.ts`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

## business

**Primary consumer:** Resource owner / authorized collaborator.

**Domain security (P0):** Row and field authorization, verified tenant and actor, input sanitization and least privilege.

**Execution and consistency (P1):** Domain constraints, parent references, explicit state machine and immutable audit; stable pagination and concurrency protection.

**Engineering owner:** Application engineer.

**Observability (P1):** Authorization denial, validation failure, conflict rate and state-transition latency.

### Feature index

| ID | Feature | Implementation owner | State |
|---|---|---|---|
| [SAAS-171](#saas-171) | Comments | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-172](#saas-172) | Activity feeds | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-173](#saas-173) | Task assignments | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-174](#saas-174) | Approval history | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-175](#saas-175) | Shared resources | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-176](#saas-176) | Contacts and accounts | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-177](#saas-177) | User directories | @saplings/kingsman | implemented-delegate; live validation pending |
| [SAAS-178](#saas-178) | Helpdesk tickets | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-179](#saas-179) | Feedback collection | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-180](#saas-180) | Admin console | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-181](#saas-181) | Usage policies | @saplings/sdk | existing-implementation; feature-specific acceptance pending |
| [SAAS-182](#saas-182) | Data ownership transitions | @saplings/sdk | existing-implementation; feature-specific acceptance pending |

### SAAS-171

**Comments** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Validate comment parent ACL, sanitization, edit/delete ownership and moderation.
- **Acceptance (P1):** Other tenant/unauthorized parent denied; unsafe markup sanitized and audit retained.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1131`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-172

**Activity feeds** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Generate append-only activity from domain events, pagination and field visibility.
- **Acceptance (P1):** Replay event dedup; users see only authorized resource activity.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; shared controls only; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1132`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-173

**Task assignments** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `assign`, `complete`, `list`.
- **P0 requirement:** Enforce assignee membership, state transitions, due dates and notifications.
- **Acceptance (P1):** Assign outside tenant denied; concurrent completion terminal once.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; business; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1133`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-174

**Approval history** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `list`.
- **P0 requirement:** Link approval history to immutable request/decision and resource visibility; redact evidence.
- **Acceptance (P1):** Non-participant cannot view; decisions append-only and ordered.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; business; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1148`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-175

**Shared resources** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Enforce resource sharing permission, grantee validity, expiry and revocation on reads.
- **Acceptance (P1):** Revoked share loses access immediately; cross-tenant share requires explicit policy.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1154`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-176

**Contacts and accounts** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Define contacts/account schema, dedup, ownership and consent/PII lifecycle.
- **Acceptance (P1):** Duplicate normalized contact handled; cross-tenant and unauthorized field read denied.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1155`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-177

**User directories** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `list`.
- **P0 requirement:** Limit directory attributes to role and tenant; pagination and search privacy.
- **Acceptance (P1):** Other tenant not listed; private fields redacted; deleted user removed.
- **Implementation:** @saplings/kingsman — Kingsman legacy account/role/MFA lifecycle. implemented-delegate; live validation pending. No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** baseline-reference; business; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1156`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-178

**Helpdesk tickets** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `update`, `list`.
- **P0 requirement:** Define ticket workflow, requester/agent ACL, SLA timers and notifications.
- **Acceptance (P1):** Requester cannot edit agent-only status; concurrent close and reopen follow policy.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; business; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1162`, `packages/sdk/src/workflows/business-workflows.ts`, `packages/sdk/src/capabilities/registry.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-179

**Feedback collection** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Validate feedback ownership/consent, spam protection, redaction and retention.
- **Acceptance (P1):** Anonymous rate limit and unsafe payload; other tenant cannot read feedback.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1174`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-180

**Admin console** — Business & collaboration

- **Product:** Backend overview; admin UI not part of backend SDK. Registered actions: `overview`.
- **P0 requirement:** Implement authorized admin UI/aggregate APIs, pagination, redaction and scoped operational actions.
- **Acceptance (P1):** Non-admin denied; dashboard reflects current tenant only, no secret config.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** cross-cutting-and-domain-hardening; business; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

### SAAS-181

**Usage policies** — Business & collaboration

- **Product:** Reference implementation; production validation and app-specific authorization pending. Registered actions: `create`, `get`, `list`, `update`, `delete`.
- **P0 requirement:** Version usage policy definitions, enforce at request/worker and audit changes.
- **Acceptance (P1):** Expired policy and conflicting limits fail deterministic; unauthorized edit denied.
- **Implementation:** @saplings/sdk — SDK local binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; transactional/persistent infrastructure where state is written.
- **Engineering audit:** cross-cutting-and-domain-hardening; crud; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts:1190`, `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/data/domain-policy.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute all registered actions (or exported typed utility), test input boundaries, error paths, authorization, tenant isolation and persistence/concurrency where applicable.

### SAAS-182

**Data ownership transitions** — Business & collaboration

- **Product:** App must validate target ownership and resource-specific permissions. Registered actions: `transfer`.
- **P0 requirement:** Require ownership transfer target membership, approval and atomic dependent ACL updates.
- **Acceptance (P1):** Transfer to nonmember denied; concurrent transfer single winner and audit records both owners.
- **Implementation:** @saplings/sdk — SDK hybrid binding. existing-implementation; feature-specific acceptance pending. No ownership relocation; application/provider contracts and production evidence remain required.
- **Configuration:** SDK reference path; configure provider, worker or application policy as applicable.
- **Engineering audit:** cross-cutting-and-domain-hardening; business; 12 historical open checklist items; production-ready: no.
- **Sources:** `packages/sdk/src/capabilities/registry.ts`, `packages/sdk/src/workflows/business-workflows.ts`, `tests/v012.test.mjs`.
- **Verification:** `tests/v012.test.mjs`; Execute registered operations and configured dependency paths; verify failure, concurrency, tenant isolation, app authorization and deployment behavior.

## Historical records

The original 546 product, technical and gap documents are preserved at the [pinned pre-consolidation Git revision](https://github.com/snrakshith/saplings/tree/061b7c0635effd35a70b497969406a517d4423f8/docs/features/saas). Consult that revision for exact historical binding excerpts, release annotations and individual checklist wording. The handbook preserves stable IDs, curated requirements, acceptance, source references, ownership, limitations and shared controls without treating archived snapshots as current verification.
