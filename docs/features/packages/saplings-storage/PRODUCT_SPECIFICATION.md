# saplings-storage — @saplings/storage

Release: 0.17.0 · Product specification

## Purpose
Tenant-aware storage services. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
StorageService, InMemoryStorage and media helpers. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/storage from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use a durable provider, tenant keys and authorization. InMemoryStorage is for local development only.

## Production boundary
Use a durable provider, tenant keys and authorization. InMemoryStorage is for local development only. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
