# Console IDP Batch 32 — implementation evidence

Base: `main` at `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. The canonical checklist remains unchanged because build, runtime and browser verification have not been performed in this session. This file is an implementation handoff, not a second closure tracker.

| Task | Evidence / remaining work |
| --- | --- |
| IDP-12-009 | Application-owned configurable starter entitlement registry, dated proposals, explicit apply/discard and transactional activation on the next effective-plan or subscription-feature read; stale revisions are preserved for discard. The product must use subscription-specific feature resolution where relevant. |
| IDP-12-010 | SDK expiry, compare-and-set, audit, editor, regression test. |
| IDP-12-011 | Stored-schedule proration quote, amount, expiry, operator preview. |
| IDP-12-012 | Durable quote, canonical digest, inspect, separate approver, expected state and expiry checks. Approval is not plan application or settlement. |
| IDP-12-013 | CAS cancellation and canonical replacement subscription; cancelled state remains terminal. |
| IDP-12-014 | Cashfree deterministic merchant subscription reference, trusted SDK binding, signed status event and authenticated provider read, stale event and illegal-transition handling, prevention of local/provider double billing. Provisioning of the provider subscription is an application responsibility; sandbox and route acceptance are still pending. |
| IDP-12-015 | Tenant-scoped projected invoice detail and redacted JSON download (not a tax invoice PDF). |
| IDP-12-016 | Local comparison plus operator-triggered authenticated provider payment reconciliation through the canonical PaymentService, with tenant, order, payment, amount and currency correlation. No arbitrary provider credentials or endpoints accepted. |
| IDP-12-017 | Two-operator durable review, captured payment and amount checks, explicit execution/recovery with canonical payment service. |
| IDP-12-018 | Extended concurrent PayPal refund regression coverage; tests not executed. |
| IDP-12-019 | Razorpay and Cashfree signed refund event handling, Cashfree authenticated refund read, exact ledger reservation correlation, replay protection and terminal conflict checks. Cashfree uses the existing starter webhook route. Other provider-specific webhook integration is outside this implementation. |
| IDP-12-020 | Bounded calendar-period usage/limit/overage projection, generic monthly counter reported separately; no historical quota snapshots. |
| IDP-12-021 | Concurrent replay test. |
| IDP-12-022 | Quota exhaustion and unchanged counter test. |
| IDP-12-023 | Recurring pending/declined/recovered mock regression scenario. |

## Verification

No GitHub Actions workflow was inspected, rerun or modified. The local environment did not have a checkout or network access to GitHub. These commands are intended for an installed workspace after reviewing the changes:

- `pnpm --filter @saplings/console typecheck`
- `pnpm exec vitest run tests/console-batch-32-billing.test.mjs tests/console-batch-32-refund.test.mjs tests/console-batch-32-provider.test.mjs tests/payment-expansion.test.mjs` (build workspace dependencies first)
- Exercise the new operator forms against the starter service with tenant-isolation, read-only operator and separate-approver fixtures.
- Add route/browser-level tests for the new forms, including stale proposals, quote expiry, cross-tenant invoice access and refund recovery.

Do not interpret source changes or mock scenarios as live provider acceptance.

## Provider integration notes

- Cashfree status payloads: https://www.cashfree.com/docs/payments/subscription/webhooks
- Before native provider subscription creation, derive the merchant ID with `CashfreeAdapter.subscriptionReference(ctx, localId)`. A trusted provisioning service must create that exact provider subscription, then call `bindSubscription(store, ctx, localId)` after provider verification. Do not expose that method to arbitrary customer input. Configure the existing Cashfree raw callback for subscription status events. No local recurring charge schedule may coexist with a bound provider subscription.
- Native provider subscription cancellation requires the provider's own management flow; this implementation does not claim to cancel a remote mandate through the console.
- Provider tests mock reads rather than contact a merchant account; verify actual webhook payloads and permissions in a sandbox before deployment.
- The new regression suite includes invalid signatures, exact payment and subscription identity, cross-tenant rejection, duplicate delivery, illegal transitions and due/stale plan mappings.
