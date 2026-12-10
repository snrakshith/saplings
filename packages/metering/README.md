# @saplings/metering

Usage metering and quota enforcement for SaaS applications.

## Install

```bash
pnpm add @saplings/metering
```

This is a new workspace candidate; publish/install availability has not been verified. This transitional facade depends on @saplings/sdk; the SDK implementation remains authoritative.

## Public API

BillingService meter, meterBatch, setQuota and getUsage.

## Integration and limitations

Shared BillingService preserves one usage ledger. Set stable event IDs and validate serialized durable transactions; independent meter engine not yet extracted.

Construct the service with the same trusted SDK dependencies as the unified SDK, or use the existing configured SDK instance. Do not create an independent store or duplicate provider state merely to consume this import path.

## Verification

Run `pnpm run build` and `pnpm test tests/saas-domain-entrypoints.test.mjs` in the repository. For a released package, verify the installed tarball and application-level negative cases. A workspace build is not production certification.
