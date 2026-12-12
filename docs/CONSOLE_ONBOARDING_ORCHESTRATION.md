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

## Iteration 2 — runtime execution and evidence

- Shared package owns all eleven form/validation contracts. Console and Starter independently validate the same values.
- Dedicated target API observes the actual SDK, not the Miner flag store. Domain checks report partial configuration honestly. Evidence is actor-, environment-, revision- and value-bound, stored at the target, expires after 60 seconds, and never stores credentials.
- Non-production SDK flag apply and rollback use transactional idempotency, audit, version fencing and preserve variants. Production changes are intentionally disabled; real application operator must hold console:onboarding:read and console:onboarding:write plus flags:write. Flag inspection additionally needs flags:read. Read-only checks require console:onboarding:read and existing domain-specific read permissions where applicable.
- No arbitrary provider URL, webhook invocation, external payment or destructive operation is permitted. Workspace creation, quota/plan apply, notification/worker execution, deployment approval integration, durable cross-operator orchestration, provider-specific checks, and recovery UI across reload remain open. In-memory runtime stores are not durable; use a persistent transactional target store for evidence and receipts.

## Iteration 3 — provisioning, recovery and approval

- Workspace/project and billing plan/quota provisioning use SDK resource and billing services within a single transaction and actor-bound idempotency receipt. Existing matching resources are reused; conflicting existing plans/quotas fail closed. No destructive rollback of customer resources: use the existing governed lifecycle.
- Recovery looks up original actor/domain operation receipts. Missing receipt is unknown, not a guarantee of failure. Copy the key before mutation; same-key retries remain possible while the original screen is open. Receipt lookup works after reopening; automatic browser recovery is not implemented.
- Independent SDK setup approval binds the complete revision set and native platform digest. Review requires a distinct decision maker; edits invalidate approval and export is gated on both approvals. Export remains a deployment input, not a deployment action.
- Billing observation now compares the plan and feature as well as quota/currency. External storage write/isolation, provider sandbox actions, adapter binding, worker and notification execution, deployment consumption and broader reconciliation remain open. Tests added; not executed in this session.

Domain adapter bindings now persist compatible active adapter revisions against draft revisions. Stale bindings are displayed as unknown, and binding changes invalidate the setup approval digest. Binding is metadata, not proof that the host uses the selected adapter. No external provider or storage action is dispatched from the binding UI.

## Iteration 4 — recovery, isolated execution and reconciliation

- Tab-scoped execution journal retains only operation metadata across reloads; mutation fails closed if the journal cannot be written. Operator token is never persisted. Recovery requires original application identity; no automatic resubmission. Changing the draft blocks replay of a previous revision.
- Isolated SDK fixture runner exercises storage versioned round-trip, tenant isolation and cleanup; mock payment creation/replay and generic SDK webhook signing/tampering/expiry; mock notification acceptance; local SDK job success/retry exhaustion; and mock provider submission/reconciliation/isolation. Fixtures use only fresh in-memory stores and local adapters, never live credentials, endpoint URLs or production provider drivers. Results never advance runtime evidence.
- Environment-wide reconciliation iterates the eleven saved domains through existing authorized verification routes and reports partial field drift or unknown/unavailable evidence, without mutating configuration. Approval/export remain separate from deployment.
- Remaining acceptance: actual governed storage deployment round-trip, provider-specific sandbox callback and delivery evidence, durable worker execution, host-allowlisted live provider submission and reconciliation, approved manifest consumption by deployment automation, and end-to-end regression verification. No claim of full production closure.

Starter deployment preflight consumes the approved export with an independently supplied trusted current approval digest and exact target scope. It validates both native configurations, eleven SDK revisions, binding metadata and recomputes both digests. Run after build using `pnpm --filter @saplings/starter-api onboarding:preflight` with SAPLINGS_ONBOARDING_MANIFEST, SAPLINGS_ONBOARDING_PROJECT, SAPLINGS_ONBOARDING_TENANT, SAPLINGS_ONBOARDING_ENVIRONMENT and SAPLINGS_ONBOARDING_APPROVED_DIGEST supplied by the deployment host. It outputs a read-only plan, never secrets or credentials, and never applies configuration. A file digest alone is not proof of approval; the caller must get the expected digest from the current trusted Console approval. Actual deployment and post-deployment verification remain distinct.
