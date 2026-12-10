# Batch 25 — Remote Config release engineering

Scope: the 15 IDs from docs/CONSOLE_IDP_ENGINEERING_BATCHES.md. No CI/workflow changes. Status below records implementation evidence, not passed tests or production closure.

| Task | Status | Evidence / remaining |
| --- | --- | --- |
| IDP-08-020 | Verification pending | Durable release job, restart regression and Starter worker startup wiring. |
| IDP-08-021 | Verification pending | Scoped reviewer cancellation and claimed lease fencing. |
| IDP-08-022 | Verification pending | Current reviewer resolver, policy, schema, digest and expected revision preflight; resolver must be backed by current host authorization. |
| IDP-08-024 | Verification pending | Host-declared typed attributes, Console selector and package-side value/operator validation; browser acceptance outstanding. |
| IDP-08-027 | Verification pending | Canonical Miner scoped lookup via shared transaction, consent-bound member projection and fail-closed fixture preview; integration tests not run. |
| IDP-08-028 | Verification pending | Bounded strictly increasing stage timestamps and percentages. |
| IDP-08-029 | Verification pending | Durable worker loop and local interval wired to scope enumeration, claims, expiry and revision fences; concurrent PostgreSQL acceptance outstanding. |
| IDP-08-030 | Verification pending | Transactional halt prevents subsequent stages and invalidates claims. |
| IDP-08-031 | Verification pending | Emergency disable requires current revision and both config edit/review permissions, creates audited immutable publication. |
| IDP-08-032 | Verification pending | Independent digest-bound safe-revision certification and revocation, API and UI; rollback rejects uncertified revisions. |
| IDP-08-033 | Verification pending | Current publication/revision and registered schema validation before rollback. |
| IDP-08-034 | Verification pending | Transactional managed consumer registration and archive fence plus host-owned external consumer manifest; archive fails closed without explicit manifest. Unmanaged consumer discovery not claimed. |
| IDP-08-037 | Verification pending | Transactional canonical SDK outbox, registered durable dispatch handler, deterministic idempotent canonical inbox delivery. |
| IDP-08-039 | Verification pending | Transactional append-only scoped lifecycle event sequence, bounded cursor pagination, actor, digest and timestamp, Console timeline. Historical entries before this change remain in legacy audit. |
| IDP-08-043 | Verification pending | Tests submitted for current authorization revocation, rejected approval and subsequent stage revocation. |

## Host integration

Starter local and durable services now supply a scope-bound current-principal resolver. Durable login resolves enabled Kingsman user roles without reusing browser credentials, and the existing worker polls registered document scopes including the public namespace. Local mode runs an in-process interval; it remains volatile. Cross-system concurrent permission revocation is not an atomic guarantee.

The host must explicitly set SAPLINGS_FLAG_CONSUMERS to a JSON object mapping each managed flag to its known external consumer IDs, e.g. {"feature-rollout":[]} only if deployment owners confirm no unmanaged references. The registry fences concurrent managed registration/archive and keeps disabled documents readable. External integrations must register before use; no automatic discovery of arbitrary source-code references is claimed.

Emergency rollback requires independent digest-bound safety certification; reviewers can revoke it. The canonical SDK outbox and its registered handler provide retryable in-app delivery to the originating author, with deterministic notification ID and transaction-scoped deduplication. Provider email delivery and cache propagation are outside this batch. Existing publications before timeline/outbox installation are not backfilled.

Tests added in tests/config-governance.test.mjs and tests/starter-config-releases.test.mjs. Local and durable profiles use the canonical SDK outbox and handler, which validates the authoritative persisted publication before idempotent inbox delivery. Run the package build and targeted Vitest suite in a checked-out workspace. Neither the tests nor full typecheck/browser tests were executed here. Canonical Markdown/HTML checklist entries are Verification pending, with no Closed tasks claimed pending independent verification. No CI investigation, workflow edits or external provider claims.
