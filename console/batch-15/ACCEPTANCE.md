# Batch 15 — first increment acceptance
Base: d766629b6a2d4105221ae9a2f1a62898cda107ec (PR #61 head when work began). No CI, dependency manifests, lockfile or canonical tracker changes. Isolated branch for coordinator integration.

| ID | Evidence and status |
|---|---|
| IDP-02-048 | Component registration SOP added; review/walkthrough pending. |
| IDP-03-008 | Four-field projection and invalid state/revision rejection locally verified. |
| IDP-03-009 | Existing managed mock lifecycle reused; live transition fencing tested; mock audit/restart test added, not executed. |
| IDP-03-011 | Existing scoped fixture UI enhanced with explicit unknown state and refresh-before-retry; browser pending. |
| IDP-03-012 | Host-side authenticated transport and bounded typed projection tested with deterministic transport; actual remote service endpoint and live verification pending. |
| IDP-03-013 | Existing SQLiteStore wired into opt-in fixture; restart test added, SDK workspace execution pending. |
| IDP-03-017 | Host binding registry, exact target, origin and credential validation locally verified. |
| IDP-03-018 | Scope mismatch, invalid state and oversized response rejection locally verified. |
| IDP-03-019 | Timeout abort and unknown status locally verified. |
| IDP-03-020 | Status-first provisioning and post-commit timeout reconciliation tested; remote authoritative reads and atomic uniqueness required. |
| IDP-03-029 | Bounded runtime tenant directory separates draft status and runtime state; browser pending. |
| IDP-03-034 | Pending: canonical Kingsman runtime realm status service. |
| IDP-03-035 | Pending: canonical Kingsman client lifecycle mutations and audit. |
| IDP-03-036 | Pending: runtime redirect URI validation form using canonical validator. |
| IDP-03-037 | Pending: canonical Kingsman membership administration. |

## Local execution
Node v22.16.0: six tests passed, zero failed against exact copies of runtime-tenant-bound.ts (941b51021b3d61a0cee6946448eabe1f81965048) and runtime-tenant-host.ts (99a5b570d00654cfde8f5b36cc2837ca3560b871); both blob hashes checked against staged GitHub tree. Equivalent node:test wrapper, adjusted imports, and minimal ESM shims for the existing InputError and environment validator were used. The real SDK fixture restart suite, full checkout build and browser acceptance were not executed; GitHub DNS and workspace dependency availability block them in this runner.

This is not a live runtime service deployment. Live providers must implement the documented authenticated host contract, atomic uniqueness, revision CAS and authoritative reconciliation; managed lifecycle options are intentionally unavailable for the live transport. In-process mutation fencing is not distributed locking. No canonical task closure is claimed.

## PR #100 follow-up

- PR #100 b6971ce: trusted HTTPS scope-bound runtime inspection reads the actual Starter Kingsman IdentityPlatform realm and allowlisted client metadata; verifies configured realm, exact target, request ID and bounded response. Console GET route and workspace wired; no mutation, client secret or draft-as-live status. New regression submitted; HTTP/browser and real deployment acceptance pending.
- PR #100 ab2141d, b6971ce: canonical validateRedirectUris shared by realm config and scoped Console dry-run form/route; strict array, URL, wildcard, credential, fragment, duplicate and whitespace checks. No runtime registration performed. New regression submitted; integrated browser and role/scope tests pending.
- IDP-03-035 and IDP-03-037 remain Open: canonical runtime client mutation/audit and membership administration. Current batch 13 Verification pending, 2 Open, 0 Closed.

Configuration: set a distinct random `SAPLINGS_RUNTIME_INSPECTION_TOKEN` on the durable Starter, and `SAPLINGS_CONSOLE_RUNTIME_INSPECTION_TARGETS` on the Console to a JSON array of exact `{target:{projectId,tenantId,environment},origin,realm,credentialEnv}` objects. Use HTTPS origins and independently injected `SAPLINGS_RUNTIME_*` token variables. No secrets or raw provider errors in projected responses. Keep token restricted to authorized runtime inspection clients. `tests/console-live-runtime-inspection.test.mjs` and `tests/console-batch-15-17-identity.test.mjs` added, not executed.

## PR #100 managed runtime administration

- PR #100 2dc992a, c49ec03, 3d7f3fe: canonical Kingsman persistent managed public PKCE client create/update/revoke, revision CAS, exact redirect validation, transaction-bound audit/idempotency and stale code/access/refresh token rejection; separate host-bound admin credential, scoped Console API, MFA for SSO mutation and UI. Bootstrap and confidential clients remain host-managed; offline JWT-only consumers need issuer introspection or short TTL. Regression tests submitted, not executed.
- PR #100 2dc992a, c49ec03, 3d7f3fe: canonical realm organization ordinary-member add/remove with revision fencing, protected owner/privileged memberships, atomic session revocation and pending invitation cleanup, audit/retry receipt, trusted scoped admin transport and UI. Existing realm users only; organizations must be enabled. Regression tests submitted; live provider/HTTP/browser acceptance pending.

Set separate `SAPLINGS_RUNTIME_ADMIN_TOKEN` on durable Starter, and `adminCredentialEnv` on the existing trusted Console runtime inspection binding. The admin token must differ from the inspection token. Use a trusted HTTPS origin and inject secrets independently. Runtime client changes invalidate issuer-verified tokens and authorization/refresh grants by revision. Existing configured bootstrap clients are intentionally not mutable, confidential secret management remains host-controlled, and offline signature-only token consumers must revalidate against issuer or respect short expiry. Organization operations manage existing ordinary members only; owner/admin/privileged changes remain host-managed. Review `tests/kingsman-runtime-admin.test.mjs` after build. Batch 15 now 15 Verification pending, no documented remaining development for this bounded scope, no new formal closure.
