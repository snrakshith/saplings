# Tenant onboarding orchestration — iteration 1

This change keeps the existing eleven-domain setup registry and revisioned draft APIs. It adds a scoped readiness workspace, reuses existing tenant lifecycle, Miner, adapter and operations endpoints, and avoids transferring application operator credentials into persisted drafts.

| Priority | Improvement | Implementation in this iteration | Remaining acceptance |
| --- | --- | --- | --- |
| P0 | Runtime integration | Read selected tenant lifecycle and service inventory; link existing runtime management and adapter governance | Domain-specific apply orchestration with permissions, idempotency and rollback |
| P0 | Lifecycle status | Setup needed, draft saved, configured, verified and operational; no promotion from fixture health | Durable, revision-bound evidence for every domain |
| P1 | Adapter checks | Scoped catalog and current adapter revision health; existing probe UI | Associate selected adapter revisions with each domain |
| P1 | Shared schemas | SDK provider types and existing Starter manifest/native platform validators reused | Move remaining domain field contracts to shared packages |
| P1 | Environment verification | Exact environment and explicit runtime operator token; Miner flag and event-schema evidence | Other nine domains require domain-specific evidence |
| P2 | Drift | Compare runtime feature flag enabled/rollout against saved draft | Full domain drift and durable reconciliation |
| P2 | Deployment export | Starter-compatible manifest only when native platform approved and all SDK drafts saved | SDK draft review and deployment consumer integration |
| P2 | Dashboard navigation | Tenant tab links to Miner, Operations, platform, adapters | Deep-link exact operations and retain navigation context |

The manifest contains references, not resolved credentials; it may contain internal configuration and must be protected. Export never applies configuration. Native platform approval does not approve SDK draft values. Runtime inventory is a point-in-time observation, not permanent certification. Miner inventory lists registered event schemas, not event deliveries. Operational status is reserved for future direct delivery evidence. Adapter health only advances the adapter itself, not a domain.

Verification: new model and HTTP tests plus existing Console tests; CI must execute them. No direct writes to main or security policy changes.
