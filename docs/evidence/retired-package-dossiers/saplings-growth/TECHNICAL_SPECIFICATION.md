# saplings-growth — @saplings/growth

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/growth/src/index.ts`. Manifest: `packages/growth/package.json`. Runtime export and declarations are built to dist. No runtime dependencies; SDK re-exports the domain contract.

## Public contract
referralEligible. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/growth from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Pure eligibility only. Durable unique claims, attribution and financial credit posting remain application-owned.

## Production boundary
Pure eligibility only. Durable unique claims, attribution and financial credit posting remain application-owned. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
