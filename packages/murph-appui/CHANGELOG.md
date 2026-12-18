# @saplings/murph-appui

## 0.18.4

### Patch Changes

- 6ef5300: Consolidate the former UI core and search workspaces into UIKit core and Utils search. Use the new subpath exports; the standalone package names are removed. Preserve the existing core and search implementations and share debounce/throttle from Utils without a cyclic dependency.
- Updated dependencies [b3dd13b]
- Updated dependencies [6ef5300]
- Updated dependencies [3fcb7c2]
  - @saplings/uikit@0.3.0

## 0.18.3

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/ui-core@1.0.0

## 0.18.2

### Patch Changes

- @saplings/ui-core@0.17.4

## 0.18.1

### Patch Changes

- Updated dependencies [4270951]
  - @saplings/ui-core@0.17.3

## 0.18.0

### Minor Changes

- 22bc4ac: Add a serialized asynchronous document repository and reusable native page headers, settings rows, metric cards and empty states for local-first applications.
- 22bc4ac: Expose typed global primitive style slots and instance-level button label and input label/helper overrides. Add feature-grouped native application styling examples.

## 0.17.2

### Patch Changes

- 886be53: Use compiled JavaScript for the React Native entry points and omit the original TypeScript and TSX files from the npm package.
- 886be53: Publish onboarding guides, API summaries, and examples in each npm package.
  
  Use the single sapling executable for catalog, scan, doctor, and quality commands. Install @saplings/cli and replace sapling-quality with sapling quality. Replace sapling-quality-legacy with sapling quality legacy.
- Updated dependencies [886be53]
  - @saplings/ui-core@0.17.2

## 0.17.1

### Patch Changes

- cf8fe00: Prepare the reusable Sapling packages for their first release under the `@saplings` npm scope. Include package license notices and publish installable tarballs with resolved internal dependencies.
- Updated dependencies [cf8fe00]
  - @saplings/ui-core@0.17.1

## Unreleased

- Add 19 native components plus a story for existing EmptyState, and extend common components. Device verification and OS picker integration remain open.
