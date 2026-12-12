# saplings-workflows — @saplings/workflows

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/workflows/src/index.ts`. Manifest: `packages/workflows/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
Automation, JobService, worker, business and provider workflows. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/workflows from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use trusted registered handlers and a durable store. External side effects need reconciliation; distributed worker validation remains open.

## Production boundary
Use trusted registered handlers and a durable store. External side effects need reconciliation; distributed worker validation remains open. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
