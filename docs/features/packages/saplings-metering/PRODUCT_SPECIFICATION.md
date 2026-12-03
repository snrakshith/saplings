# saplings-metering — @saplings/metering

Release: 0.17.0 · Product specification

## Purpose
Usage metering and quota enforcement. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
BillingService meter, meterBatch, setQuota and getUsage. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/metering from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Shared BillingService preserves one usage ledger. Set stable event IDs and validate serialized durable transactions; independent meter engine not yet extracted.

## Production boundary
Shared BillingService preserves one usage ledger. Set stable event IDs and validate serialized durable transactions; independent meter engine not yet extracted. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
