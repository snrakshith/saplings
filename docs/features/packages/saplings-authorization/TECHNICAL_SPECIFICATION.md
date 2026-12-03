# saplings-authorization — @saplings/authorization

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/authorization/src/index.ts`. Manifest: `packages/authorization/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
AccessService and DomainPolicyService. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/authorization from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases.

## Production boundary
Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
