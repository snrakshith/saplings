# @saplings/harbor

## 0.18.0

### Minor Changes

- 4abba0b: Add opt-in request-bound Ed25519 upstream assertions with replay claim contract and snapshot plugin verification inputs.

### Patch Changes

- 4abba0b: Add bounded chronological resource reads, preserve per-record authorization, reserve HTTP idempotency records from retention, and validate identity signing keys and rate limit inputs.

## 0.17.3

### Patch Changes

- 98f90ee: Harden required MFA, trusted proxy identity, SDK authorization, SSE backpressure, and native email validation, login attempt limits, concurrent config reads, and memoization of failing requests.

## 0.17.2

### Patch Changes

- 886be53: Publish onboarding guides, API summaries, and examples in each npm package.
  
  Use the single sapling executable for catalog, scan, doctor, and quality commands. Install @saplings/cli and replace sapling-quality with sapling quality. Replace sapling-quality-legacy with sapling quality legacy.

## 0.17.1

### Patch Changes

- cf8fe00: Prepare the reusable Sapling packages for their first release under the `@saplings` npm scope. Include package license notices and publish installable tarballs with resolved internal dependencies.
