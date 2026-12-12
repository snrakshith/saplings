# saplings-data-exchange — @saplings/data-exchange

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/data-exchange/src/index.ts`. Manifest: `packages/data-exchange/package.json`. Runtime export and declarations are built to dist. No runtime dependencies; SDK re-exports the domain contract.

## Public contract
previewImport and validateImportColumns. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/data-exchange from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Preview-only: does not parse CSV/XLSX, write rows, or establish import authorization. Application owns persistence and row-level access.

## Production boundary
Preview-only: does not parse CSV/XLSX, write rows, or establish import authorization. Application owns persistence and row-level access. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
