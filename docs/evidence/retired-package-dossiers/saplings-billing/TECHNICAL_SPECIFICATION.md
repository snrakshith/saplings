# saplings-billing — @saplings/billing

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/billing/src/index.ts`. Manifest: `packages/billing/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
BillingService, Commerce, recurring billing and quotePlanChange. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/billing from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use a durable store and verified payment adapters. Provider settlement, tax and reconciliation still require acceptance evidence.

## Production boundary
Use a durable store and verified payment adapters. Provider settlement, tax and reconciliation still require acceptance evidence. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
