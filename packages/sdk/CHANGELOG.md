# @saplings/sdk

## 0.20.0

### Minor Changes

- b3dd13b: Add reusable authorization-code and managed credential helpers, conflict-aware entitlement updates, flat translation catalog auditing, WCAG contrast calculations, a restricted canonical MCP tool runner and shared console management contracts. The developer console consumes these capabilities without duplicating domain logic.
- 5d75ead: Consolidate Chance and HTTP errors into Utils, security primitives into Security, and Harbor, Kingsman, and Miner into SDK. Replace retired workspace imports with the new package subpaths and remove the standalone packages. Consolidate the quality contracts, core, backend, frontend, browser runtime and Node diagnostics into Quality, and update CLI consumers. No old package names are published by this workspace.
- 13b02bd: Add canonical owned idempotency reservations, durable recovery, exact-byte signed webhook policies, safe HTTP response and terminal error helpers, request lifecycle instrumentation and route template logging. Existing request logs now use declared route templates instead of raw URL paths; SDK idempotency stores support owned reservation, committed receipt reconciliation and expired completion cleanup. Observability records one HTTP span/metric set per request.
- b3dd13b: Coordinate IndexedDB replay across tabs with Web Locks and serialize secure-store writes across instances sharing a storage object and key. IndexedDB flush requires Web Locks support.
- 1281854: Consolidate 17 Siza Core domains into SDK subpaths. Remove standalone workspace packages; use `@saplings/sdk/<domain>`. Preserve all original implementation files and historical domain guides. No backwards compatibility packages are provided.

### Patch Changes

- 13b02bd: Add verified request identity and tenant/resource guards, request context, gateway raw-body binding, trusted ingress, bounded parsing, typed validation, browser security policies and HTTP method/media negotiation. Connect SDK verified identity to the middleware ledger. Validation errors retain their 422 envelope but intentionally redact arbitrary schema issue messages and field paths unless explicitly allowlisted.
- 13b02bd: Roll shared middleware into active consumer boundaries, add opt-in Fetch and SSE adapters and named policy profiles, reuse SDK realtime authority, and provide Node HTTP contract/fault/load fixtures. Close the earlier raw-upload test admission gap and document migration, source provenance and release qualification.
- b3dd13b: Make browser event retries with a reused ID deduplicate across calls and allow callers to provide a stable occurrence timestamp.
- Updated dependencies [b3dd13b]
- Updated dependencies [5d75ead]
- Updated dependencies [6ef5300]
- Updated dependencies [3fcb7c2]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
  - @saplings/catalog@0.19.0
  - @saplings/uikit@0.3.0
  - @saplings/types@1.1.0
  - @saplings/security@0.18.0
  - @saplings/quality@0.2.0
  - @saplings/middleware@0.19.0
  - @saplings/observability@0.3.4

## 0.19.4

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/types@1.0.0
  - @saplings/observability@0.3.3
  - @saplings/security@0.17.6

## 0.19.3

### Patch Changes

- Updated dependencies [0557cde]
  - @saplings/types@0.2.1
  - @saplings/observability@0.3.2
  - @saplings/security@0.17.5

## 0.19.2

### Patch Changes

- 4270951: Centralize existing shared public type contracts in a dependency-free package while preserving published import paths.
- Updated dependencies [4270951]
  - @saplings/types@0.2.0
  - @saplings/security@0.17.4
  - @saplings/observability@0.3.1

## 0.19.1

### Patch Changes

- Updated dependencies [22bc4ac]
  - @saplings/observability@0.3.0

## 0.19.0

### Minor Changes

- 92e45c0: Add transactional, bounded usage metering batches with replay protection and quota rollback.
- 92e45c0: Expose 15 domain-oriented SDK entry points and bounded domain helpers; add opt-in event contract validation and active-tenant metering checks.
- 92e45c0: Add fifteen domain workspaces; five own standalone helpers and ten provide SDK-backed transitional public entry points. Production readiness and publication remain open.
- 92e45c0: Add atomic default quota initialization, isolated mock provider journeys and a durable machine API template.
- 92e45c0: Add tenant-scoped transaction-backed worker lease fencing for database-only effects.

### Patch Changes

- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
  - @saplings/data-exchange@0.1.1
  - @saplings/branding@0.1.1
  - @saplings/growth@0.1.1
  - @saplings/support@0.1.1
  - @saplings/reporting@0.1.1
  - @saplings/catalog@0.18.0
  - @saplings/security@0.17.3

## 0.18.0

### Minor Changes

- 4abba0b: Add bounded chronological resource reads, preserve per-record authorization, reserve HTTP idempotency records from retention, and validate identity signing keys and rate limit inputs.

### Patch Changes

- 4abba0b: Fence stale concurrent circuit completions, interrupt worker polling delay on shutdown, and protect the local idempotency ledger from generic retention.
- 4abba0b: Preserve regional locale preference, validate billing inputs and keys, add an SQS publisher and provide a safe quality-config initializer.
- 4abba0b: Add an OpenAI Responses provider, bounded HTML text interpolation and single-flight lifecycle shutdown.
- 4abba0b: Harden resource pagination, event listener lifecycle, cache limits, broker subscriptions and cancelled test requests.
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
  - @saplings/middleware@0.18.0
  - @saplings/sdk/harbor@0.18.0
  - @saplings/realtime@0.17.4
  - @saplings/sdk/kingsman@0.17.4

## 0.17.5

### Patch Changes

- Updated dependencies [d1c9968]
  - @saplings/observability@0.2.0

## 0.17.4

### Patch Changes

- 98f90ee: Harden required MFA, trusted proxy identity, SDK authorization, SSE backpressure, and native email validation, login attempt limits, concurrent config reads, and memoization of failing requests.
- Updated dependencies [98f90ee]
  - @saplings/sdk/kingsman@0.17.3
  - @saplings/sdk/harbor@0.17.3
  - @saplings/realtime@0.17.3

## 0.17.3

### Patch Changes

- d8be144: Add a shared Node.js observability package for structured logs, OpenTelemetry traces and metrics, and process and request diagnostics. The SDK and quality diagnostics use the shared implementations through their existing exports.
- Updated dependencies [d8be144]
  - @saplings/observability@0.1.0

## 0.17.2

### Patch Changes

- 886be53: Enforce the tenant freeze inside transactions for direct resource mutations and durable job admission. Paused tenants retain pending work and can resume after reactivation.
- 886be53: Publish onboarding guides, API summaries, and examples in each npm package.
  
  Use the single sapling executable for catalog, scan, doctor, and quality commands. Install @saplings/cli and replace sapling-quality with sapling quality. Replace sapling-quality-legacy with sapling quality legacy.
- Updated dependencies [886be53]
  - @saplings/catalog@0.17.2
  - @saplings/sdk/harbor@0.17.2
  - @saplings/sdk/kingsman@0.17.2
  - @saplings/middleware@0.17.2
  - @saplings/quality-contracts@0.17.2
  - @saplings/realtime@0.17.2
  - @saplings/security@0.17.2

## 0.17.1

### Patch Changes

- cf8fe00: Prepare the reusable Sapling packages for their first release under the `@saplings` npm scope. Include package license notices and publish installable tarballs with resolved internal dependencies.
- Updated dependencies [cf8fe00]
  - @saplings/catalog@0.17.1
  - @saplings/sdk/harbor@0.17.1
  - @saplings/sdk/kingsman@0.17.1
  - @saplings/middleware@0.17.1
  - @saplings/quality-contracts@0.17.1
  - @saplings/realtime@0.17.1
  - @saplings/security@0.17.1
