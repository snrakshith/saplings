# @saplings/observability

## 0.3.4

### Patch Changes

- 13b02bd: Add canonical owned idempotency reservations, durable recovery, exact-byte signed webhook policies, safe HTTP response and terminal error helpers, request lifecycle instrumentation and route template logging. Existing request logs now use declared route templates instead of raw URL paths; SDK idempotency stores support owned reservation, committed receipt reconciliation and expired completion cleanup. Observability records one HTTP span/metric set per request.
- Updated dependencies [b3dd13b]
  - @saplings/types@1.1.0

## 0.3.3

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/types@1.0.0

## 0.3.2

### Patch Changes

- Updated dependencies [0557cde]
  - @saplings/types@0.2.1

## 0.3.1

### Patch Changes

- 4270951: Centralize existing shared public type contracts in a dependency-free package while preserving published import paths.
- Updated dependencies [4270951]
  - @saplings/types@0.2.0

## 0.3.0

### Minor Changes

- 22bc4ac: Add allowlisted HTTPS navigation, deterministic version and feature rollout policy, and consent-gated local aggregate telemetry for native applications.

## 0.2.0

### Minor Changes

- d1c9968: Consolidate AWS and Drizzle into the adapter hub. Add reusable HTTP instrumentation, a bounded JSON client, optional analytics, queue, Sentry and shared-cache adapters, and consent-gated browser diagnostics.

## 0.1.0

### Minor Changes

- d8be144: Add a shared Node.js observability package for structured logs, OpenTelemetry traces and metrics, and process and request diagnostics. The SDK and quality diagnostics use the shared implementations through their existing exports.
