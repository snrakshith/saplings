# SaaS operations runbook — Batch 36

## Purpose and scope

Operator response guide for the SaaS Operator Console and Customer Administration Portal. Never treat fixture data, draft configuration, a queued job or process-local counts as evidence of successful production operations. Confirm the project, tenant, environment, runtime target and signed-in role before making changes. Record incident ID, target, timestamps, authorized actor, resource IDs, observed state, action and result; redact secrets, tokens, payment details, document content and private notes. Use least privilege. If the target or evidence is ambiguous, stop and escalate to its owner.

## Identity and tenant isolation

Customer and operator bearer tokens must carry distinct, single configured audiences. Multi-audience tokens are rejected. Host identity grants must map verified subjects to explicit tenants and roles; never construct them from browser-supplied scope. On 401, sign out and reauthenticate; on 403, verify the grant with the identity owner rather than bypassing policy. Revoke compromised tokens and investigate audit evidence.

Bind customer account access using the trusted server-side createSdkCustomerAccounts adapter and createConsoleApp customerAccounts option. Resolve the already-verified customer session to a canonical SDK principal and billing customer ID; the principal must belong to the same active tenant. Without a binding, application account endpoints return 503. Configure required service permissions explicitly and test cross-tenant, cross-owner and wrong-audience denials. Team and billing review requests are support requests, not automatic membership grants or financial changes.

## Billing and webhooks

1. Inspect the selected tenant's payment/order/subscription state and provider evidence. Reconcile capture/refund by original provider IDs and the canonical verified provider operation. Do not recreate a payment on lost acknowledgement.
2. Compare amount, currency, order and tenant before recording a capture. Investigate a mismatch without changing state. Never expose provider secrets or card details.
3. For failed webhooks, inspect registered receipt IDs and provider signature evidence. Only use a supported, approved replay mechanism if present in the deployed release. Never replay an unverified event or a completed financial effect. Recheck provider state and deduplication evidence before retry.
4. Escalate unreconciled money movement to billing owner; attach redacted evidence and retain the original idempotency key.

## Workflow jobs and storage

Inspect job ID, type, attempts, lease status and last error classification. Only retry a registered, explicitly allowed dead job via the supported operation; do not force release of an active lease or rerun completed effects. Confirm result and audit/outbox receipts. Check storage quotas, paginated inventory, legal holds and backup/export evidence. Never delete or restore across tenants; confirm the exact target and authorization before a destructive operation. Verify output checksum, scope, retention and audit record after an export or restore. Escalate unavailable provider bindings rather than substituting fixture results.

## Support tickets and SLA

Open the scoped ticket details; use public replies for customer-visible information and internal notes only for authorized support staff. Keep comments within 2,000 characters and never paste secrets or sensitive data. Customer access is restricted to their own application tickets; internal notes are stored separately and are excluded from the public projection.

Starter SLA policy is elapsed wall-clock time since ticket creation (24 hours by default; configured limit 1 minute–30 days), not business hours or first-response SLA. Resolved/closed tickets are excluded. For an overdue ticket, authorized support staff may queue the registered support.escalate job. The worker rechecks tenant, original opening timestamp, terminal state and current policy in its effect transaction. Confirm the escalation timestamp and audit record; a queued job is not an escalation. This records a durable escalation marker, not an external pager/email notification. Route incidents requiring notification to the human on-call owner. Retry with the original job key; investigate dead jobs using supported controls only.

## Realtime and collaboration diagnostics

Open the selected runtime's Realtime diagnostics view. Inspect aggregate active connections, distinct users, subscriptions, disconnect reasons and conflict counts. Counts are tenant/process scoped, bounded, volatile and reset on process restart; they are not cluster totals or durable SLIs. Compare timestamp and observation window. A missing collaboration diagnostic provider means unavailable, not zero. Bind the trusted collaboration service diagnostic callback in the application host for actual measurements. Investigate authorization failures and replay gaps before reconnecting; clients must resynchronize from canonical state. Do not inspect raw user/channel identifiers or document contents.

## Offline sync and conflict recovery

The customer preference queue is intentionally session-only (one pending preference operation); it stores no credentials and is not durable across navigation/reload. Leave the page open until the operation is acknowledged. Review pending count, delivery attempts, acknowledgements, failures and bounded ordinal replay evidence. After network failure, retry the existing operation with the same idempotency key; never create a duplicate because the response was lost. A 409 opens a preview of canonical and queued values/revisions. Explicitly keep server value or apply the reviewed local value. The latter creates a new key against the reviewed revision after refreshing; a changed server state requires another review. No silent overwrite. Confirm saved revision and value. Discard/sign-out warnings are intentional; if an earlier response was lost, refresh to reconcile before submitting again. For unauthorized responses, reauthenticate and inspect canonical state.

## Real staging golden-path acceptance (IDP-01-050)

External dependency: obtain an authorized real staging environment, deployed artifact, non-production credentials and approved test tenant. Do not run destructive operations against production. Record the actual staging URL (without tokens), release commit and artifact digest, deployment ID, project/tenant/environment, provider mode, timestamps and operator approval. Verify real authentication, runtime target connectivity and health, project/tenant provisioning, deployed application response, scoped operator and customer access, and at least one permitted SaaS operation with its audit evidence. Capture denial tests for foreign scope and wrong audience. Preserve redacted logs, request IDs, deployment and runtime evidence. Mark acceptance only after the real target is verified; mock fixtures, local browsers and CI alone cannot close this item.

## Verification commands (after installing and building workspace packages)

Run targeted Vitest regression tests and the built console and offline browser scenarios listed in acceptance.md. Report observed results, not expected results. CI investigation is outside Batch 36.
