# saplings-authorization — @saplings/authorization

Release: 0.17.0 · Engineering backlog — open

## Scope and limitations
Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases.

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
Build and pack @saplings/authorization from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases.

## Production boundary
Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
