# SAAS-044 — Tax calculation

Release: 0.17.0 · Technical specification

## Implementation status
hybrid reference mapping; per-feature production proof not established. Supplied rate calculation, not jurisdiction tax determination.

## Source of truth
- `packages/sdk/src/capabilities/registry.ts:74`
- `packages/sdk/src/billing/billing.ts`
- `packages/sdk/src/billing/commerce.ts`
- `packages/sdk/src/billing/recurring.ts`
- `packages/sdk/src/workflows/business-workflows.ts`
- `packages/sdk/src/billing/billing-policy.ts`
- `packages/sdk/src/billing/stripe-recurring.ts`
- `packages/sdk/src/payments/razorpay-webhook.ts`
- `packages/sdk/src/payments/cashfree.ts`
- `packages/sdk/src/payments/stripe-payment.ts`
- `packages/sdk/src/integrations/integrations.ts`

## Public contract / current implementation
Typed registry call: `sapling.invokeCapability(ctx, 'SAAS-044', 'calculate', input)`. All registered actions: calculate. Context: `ActorContext`; generic payload: `JsonRecord`; result currently `unknown` through the generic registry. Require `capabilities:SAAS-044:<action>` permission plus service/domain checks.

Current binding excerpt (may include adjacent registrations):
```typescript
bind(44,{calculate:(_c,i)=>({taxMinor:Number((BigInt(integer(i.netMinor))*BigInt(integer(i.taxBps,'taxBps',0,10000))+5000n)/10000n)})},'hybrid','Supplied rate calculation, not jurisdiction tax determination.');bind(45,{create:(c,i)=>b.coupon(c,i),redeem:(c,i)=>b.redeem(c,i)});bind(46,{post:(c,i)=>b.wallet(c,i)});bind(47,{refund:(c,i)=>sdk.payments.refund(c,{paymentId:text(i.paymentId),amountMinor:i.amountMinor===undefined?undefined:integer(i.amountMinor,'amount',1),idempotencyKey:text(i.idempotencyKey)})},'hybrid','Cashfree refund reconciliation via payments.reconcileRefund; other providers require verified provider-specific reconciliation.');bind(48,{enqueue:(c,i)=>w.enqueue(c,{type:'billing.dunning',payload:i,idempotencyKey:i.idempotencyKey}),chargeDue:(c,i)=>this.recurring.chargeDue(c,i.invoiceId),resume:(c,i)=>this.recurring.resume(c,i.invoiceId),sweep:(c,i)=>this.recurring.sweep(c,i)},'hybrid','Durable retry schedule and idempotent recurring gateway; verify provider payment result.');bind(49,{report:c=>b.revenue(c)});provider(50,['verify','reconcile'],'Cashfree signed webhook built in when configured; Razorpay webhook retained; …
```

## Configuration and dependencies
SDK reference path; configure provider, worker or application policy as applicable.

## Execution, persistence and consistency
Integer minor units, stable business keys, immutable finance ledger/transaction boundaries and provider reconciliation; external effects outside DB transactions.

## Security boundary
Verified server-calculated prices; billing authorization, currency and captured-payment ownership; no card data or checkout secrets in logs.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Duplicate charges, mismatch, pending operation age, refund reservation, settlement delta and reconciliation failures.

## Verification design
Test inclusive/exclusive tax, discounts, exemptions and tax-rate transitions with finance-approved fixtures.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)

## v0.15.0 — root refactor and critical-code review

**Source location:** `packages/sdk/src/capabilities/registry.ts` and adjacent root modules, not `packages/sdk/src/expanded/`. **Readiness:** OPEN; previous acceptance items and production requirements remain mandatory.

SDK source moved to root; no additional feature-specific implementation claimed for this feature in this release.

- The previous SaaS implementation, input authorization and integration acceptance tasks remain open; nothing was marked complete on the basis of a directory move.

**Evidence:** `scripts/verify-sdk-root-refactor.mjs` checks all 31 moved modules; `tests/v015.test.mjs` covers direct platform and tenant-export hardening; `docs/technical-specifications/PRODUCTION_READINESS_015.md` separates code and live acceptance. Provider, authorization, restore and full regression gates are not automatically closed.
## v0.17.0 architectural ownership

**Authoritative package:** `@saplings/sdk`. **Implementation path:** SDK hybrid binding. **Status:** existing-implementation; feature-specific acceptance pending.

No ownership relocation; application/provider contracts and production evidence remain required.

**Remaining verification:** Run matching Vitest feature/action tests, live adapter checks, tenant isolation/security regressions and documented acceptance criteria before closing this feature. A namespace move does not constitute functional parity.


## v0.17.0 implementation cross-check

- No new feature-specific implementation in this patch; original gap checklist remains authoritative.

See the [release audit](../../../technical-specifications/saas-gap-audit.json) for source references, shared contract checks and remaining feature-specific verification. The original implementation path above remains in place; the new shared controls do not replace application-defined domain policies.
