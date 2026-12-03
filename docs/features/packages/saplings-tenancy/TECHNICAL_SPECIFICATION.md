# saplings-tenancy — @saplings/tenancy

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/tenancy/src/index.ts`. Manifest: `packages/tenancy/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
ResourceService and TenantOffboarding. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/tenancy from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned.

## Production boundary
Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
