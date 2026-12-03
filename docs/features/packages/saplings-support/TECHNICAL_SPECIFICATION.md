# saplings-support — @saplings/support

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/support/src/index.ts`. Manifest: `packages/support/package.json`. Runtime export and declarations are built to dist. No runtime dependencies; SDK re-exports the domain contract.

## Public contract
supportDeadline. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/support from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Elapsed wall-clock deadline only. Does not implement ticket persistence, working hours or paused clocks.

## Production boundary
Elapsed wall-clock deadline only. Does not implement ticket persistence, working hours or paused clocks. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
