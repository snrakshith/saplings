# Package improvement observations

Reviewed against main at commit `71857521b62907bb48e917014275c9122805af07`. This backlog records source and configuration observations across the 59 packages. Priorities reflect potential impact on production consumers. The review did not run live provider, cluster or device acceptance tests. Existing readiness evidence remains tied to its own recorded baseline.

## P0 — durable operations

The webhooks and workflows packages expose SDK implementations and state that retry infrastructure and distributed-worker validation remain open. Billing requires provider settlement and reconciliation evidence. An external request can succeed even when its response is lost, so automatic retries require a durable operation identity and outcome reconciliation.

- Sources: [webhooks](../../packages/webhooks/README.md), [workflows](../../packages/workflows/README.md), [billing](../../packages/billing/README.md).
- Improvement: define and reuse a durable operation contract covering idempotency, claim and lease ownership, retries, dead-letter state and reconciliation. Keep provider-specific settlement behavior explicit.
- Acceptance: exercise concurrent workers, process termination before and after provider acceptance, duplicate delivery, lease expiry, replay and provider timeout. Record sandbox settlement evidence for the payment providers in scope.

## P0 — accessible dialogs

The web Modal declares a dialog and handles Escape, but does not implement initial focus, focus containment, focus restoration or a programmatic association between the visible title and the dialog.

- Source: [Modal](../../packages/murphi-ui/src/components/Modal/Modal.tsx).
- Improvement: use a shared dialog primitive with accessible naming, focus management and a defined nested-dialog policy. Review other overlays against the same behavior.
- Acceptance: browser tests cover keyboard entry and tab containment, Escape, backdrop dismissal, focus restoration, accessible name and nested dialogs. Include screen-reader and mobile-device acceptance for the supported platforms.

## P0 — infrastructure acceptance

The infrastructure package provides approval, state and recovery primitives. Its readiness tracker identifies live Kubernetes, concurrent PostgreSQL and operational recovery qualification as open work.

- Source: [infrastructure readiness](../../packages/infra/ENGINEERING_READINESS.md).
- Improvement: run the lifecycle and operations against an isolated staging environment with real state, credentials and cluster networking.
- Acceptance: record the commit and environment alongside evidence for concurrent approval and execution, interrupted writes, worker fencing, drift, rollback, backups and a measured restore drill. Include IAM and network isolation checks.

## P1 — offline replay and storage concurrency

A queue coalesces flushes within one queue instance. Separate tabs or queue instances can replay the same operation. Secure storage serializes operations within one adapter instance. The server must deduplicate operation IDs.

- Sources: [offline queue](../../packages/offline/src/index.ts), [secure store](../../packages/offline/src/secure-store.ts), [integration guidance](../../packages/offline/README.md).
- Improvement: provide a cross-tab replay lease for the browser adapter and define the concurrency contract for secure storage. Retain server-side idempotency.
- Acceptance: test two concurrent instances, termination during delivery, lease expiry, storage quota failures and account switching. Verify server-side deduplication after delivery succeeds but local removal fails.

## P1 — AI budget and provider recovery

The generation client reserves capacity before calling a provider and retains ambiguous reservations for reconciliation. Cancellation is cooperative, and hosts supply the durable budget and reconciliation process.

- Sources: [generation client](../../packages/ai/src/index.ts), [AI package guide](../../packages/ai/README.md).
- Improvement: define a durable reservation lifecycle with request identity, status and age queries, evidence for provider outcomes, and an explicit resolution operation. Bound host resource use when providers ignore cancellation.
- Acceptance: test lost provider responses, settlement failures, cancelled streams and providers that ignore cancellation. Qualify real provider usage reporting in a sandbox.

## P1 — package boundaries

Billing, webhooks and notifications are domain entry points whose implementations remain in the central SDK. This preserves a single implementation, while package names alone do not indicate independent ownership or dependencies.

- Sources: [billing entry point](../../packages/billing/src/index.ts), [webhooks entry point](../../packages/webhooks/src/index.ts), [notifications entry point](../../packages/notifications/src/index.ts), [SDK composition](../../packages/sdk/src/index.ts).
- Improvement: document supported imports, dependency direction, ownership and shared store requirements. Decide which domains benefit from independent implementation before extracting code.
- Acceptance: a published ownership and dependency matrix covers each domain package. Package install and compatibility checks exercise each supported entry point without creating duplicate runtime state.

## P1 — identity and edge deployment

Kingsman rejects enabled external identity providers in production when no approved broker is integrated. Harbor supports a process-local rate-limit store and requires a shared store for distributed enforcement.

- Sources: [Kingsman](../../packages/sdk/src/kingsman/index.ts), [Harbor integration guidance](../../packages/harbor/README.md).
- Improvement: publish a supported identity-flow and provider matrix, document the intended broker integration, and qualify shared rate limiting for the deployment topology.
- Acceptance: test supported and rejected flows, broker failure and identity mapping. Test rate-limit enforcement across replicas with the configured shared store and an outage of that store.

## P2 — build and verification

Root build and CI commands repeat several package builds. An affected-package planner already tracks reverse dependencies. The UI architecture verification script references `starter/frontend/src/main.tsx`, while the current Starter lives under `templates/starter`.

- Sources: [root commands](../../package.json), [affected-package planner](../../scripts/affected-packages.mjs), [UI verifier](../../scripts/verify-ui-platforms.mjs).
- Improvement: repair the verifier path, measure CI execution time, and use the dependency graph for targeted PR feedback while retaining complete release validation.
- Acceptance: run the verifier from a clean checkout, compare affected-package results with full builds for representative changes, and record before-and-after CI time without reducing release checks.

## Sequencing

Start with durable-operation acceptance and the dialog primitive. Follow with offline concurrency and AI reservation recovery, then package ownership, identity integration and build improvements. Assign owners and create implementation work items before treating the backlog as a release plan.
