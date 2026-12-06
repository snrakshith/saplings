# Console IDP Batch 33 implementation evidence

Scope: IDP-12-025 through IDP-12-035 and IDP-12-038 through IDP-12-041 (15 tasks).

| Task | Source evidence | Verification remaining |
| --- | --- | --- |
| 025 | Existing SAAS-076 CRUD and metadata editor | Runtime regression |
| 026 | Existing SAAS-082 canonical fixture preview | Runtime regression |
| 027 | NotificationGovernance.publish | Immutable revision test |
| 028 | NotificationGovernance.configure and console controls | Host binding validation |
| 029 | Separate channel reviewer permission; exact revision and self-approval denial | Reviewer test |
| 030 | Scoped SAAS-077 preference editor | API/browser acceptance |
| 031 | NotificationRetry.detail: receipt digest, attempt counters and job state | Provider callback and browser acceptance |
| 032 | SAAS-079 delivery ID, registered worker and provider idempotency key | Durable idempotent driver integration |
| 033 | NotificationRetry.dead and console paginated projection | Runtime acceptance |
| 034 | Transactional mock success, bounce, timeout and retry fixture | Mock tests |
| 035 | Duplicate enqueue and ambiguous timeout tests | Execute regression suite |
| 038 | Exact HTTPS allowlist, public IPv4 DNS pinning and no redirects | Transport integration/security tests |
| 039 | Host secret binding and revision-controlled rotation | Runtime acceptance |
| 040 | Registered event subscriptions | Runtime acceptance |
| 041 | Dispatcher resolves active endpoint before each attempt | Disabled worker test |

## Host configuration

- SAPLINGS_NOTIFICATION_HOST_REFERENCES: comma-separated approved channel references.
- SAPLINGS_WEBHOOK_ENDPOINTS: comma-separated canonical HTTPS URLs.
- SAPLINGS_WEBHOOK_EVENTS: comma-separated registered event names.
- SAPLINGS_WEBHOOK_SECRET_BINDINGS: JSON object mapping host references to deployment-owned environment variable names beginning with SAPLINGS_WEBHOOK_SECRET_. Inject actual values through secret management; never expose them in the console.
- Managed webhook worker payload: destination (registered endpoint ID), event (registered event type), payload. IPv6-only destinations are intentionally denied.
- Notification retry capability SAAS-079 now takes deliveryId, not arbitrary recipient or message data. The worker requires a host NotificationRetryDriver that durably deduplicates its supplied provider key. Local runtime has a synthetic driver; production does not automatically retry providers without this contract.
- A disable action prevents subsequent dispatch resolution; already in-flight requests cannot be recalled.

## Validation

Regression source: tests/console-batch33.test.mjs. Build the SDK and execute this test file using the repository's Vitest setup. Also run console/starter typechecks and browser/API acceptance. The full repository and dependencies were not available in the editing environment; no successful build or test execution is asserted. CI workflows were not modified or debugged. Do not treat code delivery as verified task closure.


## PR #100 durable Starter retry driver

PR #100 7b74045, c90eef0: opt-in production Starter worker NotificationRetryDriver using fixed trusted HTTPS endpoint, transactional request-binding/receipt ledger, same idempotency key on unknown outcomes, restart-safe receipt replay and scoped receipt validation. Two isolated exact-source Node 22 tests passed using actual reopened SQLite files with minimal transaction harness and simulated idempotent provider fetch. A real endpoint must durably deduplicate the supplied key and reconcile ambiguous outcomes; no direct blind SMTP/SES resend. Verification pending for the contract-backed worker integration; real provider service implementation/acceptance required for live delivery.

Set `SAPLINGS_NOTIFICATION_RETRY_ENDPOINT` to a fixed host-owned HTTPS service and `SAPLINGS_NOTIFICATION_RETRY_TOKEN` to a secret. The service must accept `{tenantId,originalProviderId,channel,idempotencyKey}`, durably deduplicate across independent workers and unknown outcomes, and return a JSON receipt with exact tenantId/idempotencyKey plus provider id and queued/sent status. The Starter persists endpoint-bound fingerprints and accepted receipts before reuse. An ambiguous provider outcome may be retried only through this contract. No broker is supplied or deployed; require real service contract acceptance before enabling live retry. No direct SES/SMTP fallback. Batch 33: 15 Verification pending, 0 documented development for the integrated driver contract.
