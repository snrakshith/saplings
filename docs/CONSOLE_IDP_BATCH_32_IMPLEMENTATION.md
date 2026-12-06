# Console IDP Batch 32 — implementation evidence

Base: `main` at `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. The canonical checklist remains unchanged because build, runtime and browser verification have not been performed in this session. This file is an implementation handoff, not a second closure tracker.

| Task | Evidence / remaining work |
| --- | --- |
| IDP-12-009 | Plan mapping UI, canonical starter feature, dated proposal and explicit due application/discard; general feature registry and automatic activation are not included. |
| IDP-12-010 | SDK expiry, compare-and-set, audit, editor, regression test. |
| IDP-12-011 | Stored-schedule proration quote, amount, expiry, operator preview. |
| IDP-12-012 | Durable quote, canonical digest, inspect, separate approver, expected state and expiry checks. Approval is not plan application or settlement. |
| IDP-12-013 | CAS cancellation and canonical replacement subscription; cancelled state remains terminal. |
| IDP-12-014 | Open: provider subscription identity binding and verified subscription lifecycle webhook are not implemented. Recurring charge recovery uses existing SDK logic only. |
| IDP-12-015 | Tenant-scoped projected invoice detail and redacted JSON download (not a tax invoice PDF). |
| IDP-12-016 | Local verified capture comparison; live provider status polling is not included. |
| IDP-12-017 | Two-operator durable review, captured payment and amount checks, explicit execution/recovery with canonical payment service. |
| IDP-12-018 | Extended concurrent PayPal refund regression coverage; tests not executed. |
| IDP-12-019 | Razorpay signed-event correlation, reservation bounds, replay/terminal conflict tests; other providers and starter callback mounting need review. |
| IDP-12-020 | Bounded calendar-period usage/limit/overage projection, generic monthly counter reported separately; no historical quota snapshots. |
| IDP-12-021 | Concurrent replay test. |
| IDP-12-022 | Quota exhaustion and unchanged counter test. |
| IDP-12-023 | Recurring pending/declined/recovered mock regression scenario. |

## Verification

No GitHub Actions workflow was inspected, rerun or modified. The local environment did not have a checkout or network access to GitHub. These commands are intended for an installed workspace after reviewing the changes:

- `pnpm --filter @saplings/console typecheck`
- `pnpm exec vitest run tests/console-batch-32-billing.test.mjs tests/console-batch-32-refund.test.mjs tests/payment-expansion.test.mjs` (build workspace dependencies first)
- Exercise the new operator forms against the starter service with tenant-isolation, read-only operator and separate-approver fixtures.
- Add route/browser-level tests for the new forms, including stale proposals, quote expiry, cross-tenant invoice access and refund recovery.

Do not interpret source changes or mock scenarios as live provider acceptance.
