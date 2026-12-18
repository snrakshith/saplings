# @saplings/sdk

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
