# saplings-metering — @saplings/metering

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/metering/src/index.ts`. Manifest: `packages/metering/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
BillingService meter, meterBatch, setQuota and getUsage. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/metering from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Shared BillingService preserves one usage ledger. Set stable event IDs and validate serialized durable transactions; independent meter engine not yet extracted.

## Production boundary
Shared BillingService preserves one usage ledger. Set stable event IDs and validate serialized durable transactions; independent meter engine not yet extracted. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
