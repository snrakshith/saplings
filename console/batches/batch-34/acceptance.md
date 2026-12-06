# Batch 34 — engineering increment
Base: 6879b4fb. This is a partial implementation; no CI workflow was inspected or modified.

- 042/043: verified receipt-to-outbox linkage, bounded sanitized attempt history, and independent exact-digest replay approval. Replay is opt-in only for explicitly configured idempotent durable event handlers; the original job is reused, completed/leased events are denied, and legacy unlinked receipts remain read-only.
- 044/045: provider signature rejection, concurrent duplicate reconciliation, and generic signed callback/approved replay regression cases.
- 047/050: existing canonical report schedule and workflow execution retained; existing API coverage remains unexecuted.
- 048: fixed registered starter.report v1 template metadata with empty input schema; dynamic template approval not included.
- 051: durable, bounded single-step workflow attempt timeline with retry, completion, failure, lease expiry and duration.
- 057: existing Starter Chromium journey extended with schedule/reschedule/cancel, immediate generation and downloaded snapshot digest checks; local report handler registered.
- 052: owner-only cancellation before first claim and recovery of dead, lease-free starter report workflows.
- 053: regression fixture for persisted report step and stale acknowledgement during retry.
- 055: browser-side report scope, shape and SHA-256 verification before download.
- 054: existing independent reviewer approval controls retained, not newly certified.
- 049/056: remain open (version approval, destination configuration). The timeline covers the one registered report step, not arbitrary multi-step workflows.

Run after workspace dependencies and packages are built:
`pnpm exec vitest run tests/console-batch-34.test.mjs tests/console-operations.test.mjs console/fixtures/batch-23-report.test.mjs`
No test execution evidence is claimed. Do not close canonical checklist rows until acceptance is reproduced.

Browser acceptance: build the console and Starter frontend/backend, then run `node templates/starter/frontend/test/starter-browser.mjs` using a local Playwright Chromium installation.

Webhook replay is deliberately disabled unless a trusted host configures both a webhook source in `webhookReplaySources` and an idempotent durable handler for `webhook.<source>`. Do not enable this for payment or arbitrary external handlers without independently verified idempotency.
