# saplings-notifications — @saplings/notifications

Release: 0.17.0 · Product specification

## Purpose
Notification delivery integration. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
NotificationService. Delegate to the canonical SDK implementation; avoid duplicate domain data and provider side effects.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/notifications from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure a provider and verified application scope. This facade does not add durable inbox or outbox features beyond the canonical implementation.

## Production boundary
Configure a provider and verified application scope. This facade does not add durable inbox or outbox features beyond the canonical implementation. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
