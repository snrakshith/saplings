# @saplings/utils

## 0.19.3

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/types@1.0.0

## 0.19.2

### Patch Changes

- Updated dependencies [0557cde]
  - @saplings/types@0.2.1

## 0.19.1

### Patch Changes

- 4270951: Centralize existing shared public type contracts in a dependency-free package while preserving published import paths.
- Updated dependencies [4270951]
  - @saplings/types@0.2.0

## 0.19.0

### Minor Changes

- 0a438a8: Move the Node-only GraphQL executor and Sharp image transformer from the retired
  adapter-app workspace into optional-peer utils subpaths. Browser-safe imports
  are unchanged. See ADAPTER_APP_README.md for migration and rollback.

## 0.18.0

### Minor Changes

- d1c9968: Consolidate AWS and Drizzle into the adapter hub. Add reusable HTTP instrumentation, a bounded JSON client, optional analytics, queue, Sentry and shared-cache adapters, and consent-gated browser diagnostics.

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

## Unreleased

- Consolidate application adapters into Node-only utils subpaths. The old package is removed from the workspace; existing published releases remain available.
