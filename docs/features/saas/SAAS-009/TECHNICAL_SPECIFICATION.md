# SAAS-009 — MFA and step-up auth

Release: 0.17.0 · Technical specification

## Implementation status
hybrid reference mapping; per-feature production proof not established. TOTP with encrypted factor, replay prevention and MFA-gated local sessions; external federation MFA separate.

## Source of truth
- `packages/sdk/src/capabilities/registry.ts:56`
- `packages/sdk/src/identity/accounts.ts`
- `packages/sdk/src/identity/identity.ts`
- `packages/sdk/src/identity/federation.ts`
- `packages/sdk/src/identity/totp.ts`
- `packages/sdk/src/identity/access.ts`

## Public contract / current implementation
Typed registry call: `sapling.invokeCapability(ctx, 'SAAS-009', 'enroll', input)`. All registered actions: enroll, confirm, challenge, verify, revoke. Context: `ActorContext`; generic payload: `JsonRecord`; result currently `unknown` through the generic registry. Require `capabilities:SAAS-009:<action>` permission plus service/domain checks.

Current binding excerpt (may include adjacent registrations):
```typescript
bind(9,{enroll:(c,i)=>a.enrollMfa(c,{password:i.password}),confirm:(c,i)=>a.confirmMfa(c,i.code),challenge:(c,i)=>a.login(c.tenantId,{email:i.email,password:i.password}),verify:(c,i)=>a.verifyMfa(c.tenantId,i.challenge,i.code),revoke:(c,i)=>a.revokeMfa(c,{token:i.token,code:i.code})},'hybrid','TOTP with encrypted factor, replay prevention and MFA-gated local sessions; external federation MFA separate.');provider(10,['start','callback','metadata'],'SAML federation identity provider.');provider(11,['authorize','callback','refresh','revoke'],'OAuth2/OIDC provider.');provider(12,['start','callback'],'Social identity provider.');
```

## Configuration and dependencies
SDK reference path; configure provider, worker or application policy as applicable.

## Execution, persistence and consistency
Account/session state and credential hashes must be tenant scoped; unique constraints, atomic credential changes and revocation propagation across replicas.

## Security boundary
Treat all credential/token input as sensitive; no token or password in logs; verify identity, actor, tenant and least-privilege permissions before action.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Authentication success/failure by reason, challenge expiry, lockout and session revocation lag; no email/token in metric labels.

## Verification design
Replay same TOTP concurrently; reject unenrolled/revoked factor and stale step-up.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)

## v0.15.0 — root refactor and critical-code review

**Source location:** `packages/sdk/src/capabilities/registry.ts` and adjacent root modules, not `packages/sdk/src/expanded/`. **Readiness:** OPEN; previous acceptance items and production requirements remain mandatory.

Related shared implementation path hardened; feature-specific acceptance still open.

- The **separate** `@saplings/kingsman` now has confidential client introspection/revocation, refresh replay session invalidation, constrained client-credentials scopes, MFA replay fencing and remember-me expiry fixes. This does **not** automatically upgrade the old SaaS identity route or complete federation/WebAuthn; integrate and test the realm explicitly (`tests/v015.test.mjs`).

**Evidence:** `scripts/verify-sdk-root-refactor.mjs` checks all 31 moved modules; `tests/v015.test.mjs` covers direct platform and tenant-export hardening; `docs/technical-specifications/PRODUCTION_READINESS_015.md` separates code and live acceptance. Provider, authorization, restore and full regression gates are not automatically closed.
## v0.17.0 architectural ownership

**Authoritative package:** `@saplings/kingsman`. **Implementation path:** Kingsman legacy account/role/MFA lifecycle. **Status:** implemented-delegate; live validation pending.

No migration of existing user or session records. Old SDK public classes remain compatibility re-exports.

**Remaining verification:** Run matching Vitest feature/action tests, live adapter checks, tenant isolation/security regressions and documented acceptance criteria before closing this feature. A namespace move does not constitute functional parity.


## v0.17.0 implementation cross-check

- **accounts:** Configurable password strength/breach policy, normalized/atomic registration, reset challenge consumption and session invalidation.

See the [release audit](../../../technical-specifications/saas-gap-audit.json) for source references, shared contract checks and remaining feature-specific verification. The original implementation path above remains in place; the new shared controls do not replace application-defined domain policies.
