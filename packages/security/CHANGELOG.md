# @saplings/security

## 0.18.0

### Minor Changes

- 5d75ead: Consolidate Chance and HTTP errors into Utils, security primitives into Security, and Harbor, Kingsman, and Miner into SDK. Replace retired workspace imports with the new package subpaths and remove the standalone packages. Consolidate the quality contracts, core, backend, frontend, browser runtime and Node diagnostics into Quality, and update CLI consumers. No old package names are published by this workspace.

### Patch Changes

- Updated dependencies [b3dd13b]
  - @saplings/catalog@0.19.0
  - @saplings/types@1.1.0

## 0.17.6

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/types@1.0.0

## 0.17.5

### Patch Changes

- Updated dependencies [0557cde]
  - @saplings/types@0.2.1

## 0.17.4

### Patch Changes

- 4270951: Centralize existing shared public type contracts in a dependency-free package while preserving published import paths.
- Updated dependencies [4270951]
  - @saplings/types@0.2.0

## 0.17.3

### Patch Changes

- Updated dependencies [92e45c0]
  - @saplings/catalog@0.18.0

## 0.17.2

### Patch Changes

- 886be53: Publish onboarding guides, API summaries, and examples in each npm package.
  
  Use the single sapling executable for catalog, scan, doctor, and quality commands. Install @saplings/cli and replace sapling-quality with sapling quality. Replace sapling-quality-legacy with sapling quality legacy.
- Updated dependencies [886be53]
  - @saplings/catalog@0.17.2

## 0.17.1

### Patch Changes

- cf8fe00: Prepare the reusable Sapling packages for their first release under the `@saplings` npm scope. Include package license notices and publish installable tarballs with resolved internal dependencies.
- Updated dependencies [cf8fe00]
  - @saplings/catalog@0.17.1
