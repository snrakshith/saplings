# saplings-billing — @saplings/billing

Release: 0.17.0 · Product specification

## Purpose
Subscription and billing services. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
BillingService, Commerce, recurring billing and quotePlanChange. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/billing from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use a durable store and verified payment adapters. Provider settlement, tax and reconciliation still require acceptance evidence.

## Production boundary
Use a durable store and verified payment adapters. Provider settlement, tax and reconciliation still require acceptance evidence. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
