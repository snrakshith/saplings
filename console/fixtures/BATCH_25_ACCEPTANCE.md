# Batch 25 — Remote Config release engineering

Scope: the 15 IDs from docs/CONSOLE_IDP_ENGINEERING_BATCHES.md. No CI/workflow changes. Status below records implementation evidence, not passed tests or production closure.

| Task | Status | Evidence / remaining |
| --- | --- | --- |
| IDP-08-020 | Verification pending | Durable per-document release job, restart regression, trusted host runDueRelease; automatic host startup wiring not supplied. |
| IDP-08-021 | Verification pending | Scoped reviewer cancellation and claimed lease fencing. |
| IDP-08-022 | Verification pending | Current reviewer resolver, policy, schema, digest and expected revision preflight; resolver must be backed by current host authorization. |
| IDP-08-024 | Partial | Draft equality-rule editor; existing registered document validator checks supported rule syntax. Host-specific attribute registry and browser acceptance outstanding. |
| IDP-08-027 | Verification pending | Canonical Miner scoped lookup via shared transaction, consent-bound member projection and fail-closed fixture preview; integration tests not run. |
| IDP-08-028 | Verification pending | Bounded strictly increasing stage timestamps and percentages. |
| IDP-08-029 | Partial | Durable claim/execute lease, expiry and revision fencing; automatic host worker integration and concurrent database acceptance outstanding. |
| IDP-08-030 | Verification pending | Transactional halt prevents subsequent stages and invalidates claims. |
| IDP-08-031 | Verification pending | Emergency disable requires current revision and both config edit/review permissions, creates audited immutable publication. |
| IDP-08-032 | Partial | Explicit emergency rollback to prior published revision; explicit safe-revision certification outstanding. |
| IDP-08-033 | Verification pending | Current publication/revision and registered schema validation before rollback. |
| IDP-08-034 | Partial | Archive guards require a trusted reference inventory, disabled publication, no active release; immutable disabled document and history retained. Actual host-wide reference inventory integration remains open. |
| IDP-08-037 | Partial | Deterministic transactional publication event per revision; canonical notification delivery integration outstanding. |
| IDP-08-039 | Partial | Published revision timeline with actor, scope, digest and timestamp; non-publication lifecycle events currently use existing audit collection. |
| IDP-08-043 | Verification pending | Tests submitted for current authorization revocation, rejected approval and subsequent stage revocation. |

## Host integration

Provide a trusted releaseAuthorization(scope, reviewer, key) resolver to createRemoteConfig/createServices. It must resolve current tenant/project/environment grants and public-document privilege and must fail closed on revocation or unavailable identity. Do not use a captured browser token or unconditional allow. Resolver should be bounded, read-only, and must not open a nested write transaction against the same store. The default runtime does not enable scheduled publication without this resolver.

A trusted host worker calls runDueRelease(scope, key) for registered document scopes. The package persists a lease before execution and atomically fences revision, authorization, expiry, publication, event, audit and next stage. Polling/tenant enumeration and worker startup belong to the host; no worker HTTP route or public lease token is provided. Review grants and the host resolver must be maintained continuously. External authorization changes concurrent with a database transaction require an authoritative transactional host policy for strict cross-system atomicity.

Emergency operations publish a new revision using existing edit and review permissions, stop active releases, and reject superseded drafts. They do not certify provider propagation, cache invalidation or earlier revision safety. Scheduled and emergency operations are exposed through existing scoped runtime config routes.

Cohort bindings use Miner hasCohort on the exact shared transaction and consent-gated signed-in membership projection. Fixture preview never claims live membership; missing/failed membership resolution disables delivery. Archive requires a trusted flagReferences resolver (not supplied by default) whose empty array means authoritative absence of references. It preserves the disabled publication and blocks edits; new external references must also be fenced by host policy. No destructive deletion is exposed.

Tests added in tests/config-governance.test.mjs. Run the package build and targeted Vitest suite in a checked-out workspace. Neither the tests nor full typecheck/browser tests were executed here. Canonical checklist statuses are deliberately unchanged pending independent verification. No CI investigation, workflow edits or external provider claims.
