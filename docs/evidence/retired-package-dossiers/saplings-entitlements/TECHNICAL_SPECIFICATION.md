# saplings-entitlements — @saplings/entitlements

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/entitlements/src/index.ts`. Manifest: `packages/entitlements/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
BillingService hasEntitlement and setEntitlement. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/entitlements from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use verified actor context and server-side access checks. Seat, plan and add-on composition is still expansion scope.

## Production boundary
Use verified actor context and server-side access checks. Seat, plan and add-on composition is still expansion scope. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
