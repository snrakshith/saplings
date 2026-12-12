# saplings-tenancy — @saplings/tenancy

Release: 0.17.0 · Engineering backlog — open

## Scope and limitations
Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned.

## P0
- [ ] Verify exported runtime and declaration paths in a clean frozen workspace and packed consumer.
- [ ] Exercise malformed input, permission or tenant boundaries as applicable, including failure recovery.

## P1
- [ ] Verify package-level compatibility and domain-specific acceptance criteria.
- [ ] For stateful operations verify provider integration, transactions, concurrency and restart behavior.
- [ ] Review package ownership and move shared contracts only where independent consumption warrants extraction.

## P2
- [ ] Document operational limits, migration, observability and release evidence.

## Acceptance
Build and pack @saplings/tenancy from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned.

## Production boundary
Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
