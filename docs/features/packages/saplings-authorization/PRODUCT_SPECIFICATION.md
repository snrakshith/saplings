# saplings-authorization — @saplings/authorization

Release: 0.17.0 · Product specification

## Purpose
Resource authorization and domain policies. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
AccessService and DomainPolicyService. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/authorization from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases.

## Production boundary
Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
