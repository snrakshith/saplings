# saplings-branding — @saplings/branding

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/branding/src/index.ts`. Manifest: `packages/branding/package.json`. Runtime export and declarations are built to dist. No runtime dependencies; SDK re-exports the domain contract.

## Public contract
normalizeCustomDomain. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/branding from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. ASCII DNS names only. DNS ownership, uniqueness, certificate provisioning and routing are not implemented.

## Production boundary
ASCII DNS names only. DNS ownership, uniqueness, certificate provisioning and routing are not implemented. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
