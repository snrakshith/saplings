# saplings-tenancy — @saplings/tenancy

Release: 0.17.0 · Product specification

## Purpose
Tenant lifecycle and resource services. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
ResourceService and TenantOffboarding. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/tenancy from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned.

## Production boundary
Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
