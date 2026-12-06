# Batch 35 engineering acceptance

Base: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. No CI investigation or workflow edits.

| Task | Evidence | Status |
| --- | --- | --- |
| IDP-12-069 | Bounded domain usage and freshness | Verification pending |
| IDP-12-074 | Hold UI and atomic audit | Verification pending |
| IDP-12-075 | Exact scoped retention preview and approval binding | Verification pending |
| IDP-12-076 | Independent/stale reviewer regressions | Verification pending |
| IDP-12-077 | Export manifest with sequence, digest chain | Verification pending |
| IDP-12-078 | Durable scoped checkpoints, stable replay, stale page denial, bounded cleanup helper and UI resume | Verification pending: stable start and continuation replay; live traversal is not a frozen snapshot and cleanup scheduling is host-owned |
| IDP-12-082 | 10,001 object traversal test | Verification pending |
| IDP-12-087 | SDK tenant directory, scoped pagination, portal controls | Verification pending |
| IDP-12-088 | Canonical invitation, durable provider effects, safe retry, local tenant/session revocation fence and mock acceptance tests | Verification pending; live idempotent provider configuration required |
| IDP-12-089 | Own subscription and plan projection | Verification pending |
| IDP-12-090 | Verified scope, server-derived quote, stale quote fence, durable pending-review request | Verification pending; no provider charge or automatic plan posting |
| IDP-12-091 | Own invoice and exact authorized stored PDF version | Verification pending; application must write authoritative invoice file reference |
| IDP-12-092 | Redacted metadata and revision-fenced integration toggle | Verification pending |
| IDP-12-093 | Own actor audit projection | Verification pending |
| IDP-12-094 | Canonical ticket assignment, assignee role check and revision fence | Verification pending |

## Runtime binding

The console intentionally does not convert customer tokens into operator credentials. Embed via `createConsoleApp({customerRuntime: resolver, ...})` or set `SAPLINGS_CUSTOMER_RUNTIME_MODULE` to a deployment-owned absolute file URL exporting an async `resolveCustomerRuntime(session, token)`. The resolver must independently verify the application principal, tenant, current membership and permissions, and return the canonical application SDK and ActorContext. No resolver means HTTP 503. The fixture injects a deterministic resolver only for tests. Required permissions are customer:admin plus the individual canonical operation permission; invitation also requires roles:assign and role grants; invoice requires storage:read. Subscription changes are pending review, not a claimed completed charge. Invoice generation and payment execution belong to the host. Membership effects require an explicit idempotent provider on the runtime binding; the console persists pending/completed receipts, derives one-time invitation codes from a deployment-held 32-byte key, and fences the last membership immediately. The host must enforce the external provider contract and authoritative identity verification. Use persistent SDK store for deployment.

Tests authored but not executed; repository checkout unavailable in this session (network/DNS inaccessible). Checkpoints support explicit bounded cleanup, which must be scheduled by the host. Do not mark tasks Closed before independent verification. Cursor format invalidates old export cursors; exports are live keyset traversals, not immutable snapshots.

## Membership effect deployment and recovery

Provide `membershipEffects: { invitationKey, deliver, revoke }` on the runtime binding. Keep the 32-byte key stable across replicas and restarts; use a secret manager. Never log invitation codes. Both provider methods must durably deduplicate operationId, including lost acknowledgements; delivery completion means provider acceptance, not inbox receipt. Missing adapter fails closed. Pending effects can be rediscovered after refresh in the actor-scoped, paginated membership-effects view and retried by their creator with the same effect ID using POST /customer-api/runtime/membership-effect-retry; no new invitation or external revocation is generated. Last-member revocation writes a tenant-scoped access deny marker, clears local roles, revokes local sessions and invalidates outstanding invitations for a known local user; other active memberships retain access. Privileged users are refused. Local reactivation requires explicit operator-reviewed restoration; generic invite acceptance does not remove the deny marker. External identities must also be fenced by the deployment resolver and provider. Mock provider exercises ambiguous acknowledgements; no claim of live delivery or external IdP revocation.

Tagged customer invitations accepted through the canonical Kingsman account flow atomically create an active tenant membership and consume the code; duplicate acceptance is denied, and role changes after issuance invalidate the invitation. External account hosts must use the same verified acceptance contract. Tests cover the local acceptance flow, provider lost acknowledgements, cross-tenant retry denial and session revocation. These tests have not been executed.
