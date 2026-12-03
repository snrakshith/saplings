# saplings-storage — @saplings/storage

Release: 0.17.0 · Technical specification

## Implementation
Source: `packages/storage/src/index.ts`. Manifest: `packages/storage/package.json`. Runtime export and declarations are built to dist. Runtime workspace dependency: @saplings/sdk; source methods remain owned there.

## Public contract
StorageService, InMemoryStorage and media helpers. Do not replace configured stores, access policies or provider adapters with convenience defaults for production.

## Verification and security
Validate the package archive, version compatibility, public import, authorization boundaries and failure handling. Preserve the existing SDK release gate and test independently in a representative application.

## Acceptance
Build and pack @saplings/storage from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use a durable provider, tenant keys and authorization. InMemoryStorage is for local development only.

## Production boundary
Use a durable provider, tenant keys and authorization. InMemoryStorage is for local development only. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
