# saplings-entitlements — @saplings/entitlements

Release: 0.17.0 · Product specification

## Purpose
Tenant feature entitlement checks. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
BillingService hasEntitlement and setEntitlement. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/entitlements from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use verified actor context and server-side access checks. Seat, plan and add-on composition is still expansion scope.

## Production boundary
Use verified actor context and server-side access checks. Seat, plan and add-on composition is still expansion scope. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
