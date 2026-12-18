# @saplings/murphi-ui

## 1.0.1

### Patch Changes

- 6ef5300: Consolidate the former UI core and search workspaces into UIKit core and Utils search. Use the new subpath exports; the standalone package names are removed. Preserve the existing core and search implementations and share debounce/throttle from Utils without a cyclic dependency.
- Updated dependencies [b3dd13b]
- Updated dependencies [6ef5300]
- Updated dependencies [3fcb7c2]
  - @saplings/uikit@0.3.0

## 1.0.0

### Major Changes

- 424e414: Rename the shared theme type to MurphUITheme and the web provider alias to MurphUIThemeProvider. Update imports of XloxTheme and XloxThemeProvider to the new names.

### Patch Changes

- Updated dependencies [424e414]
  - @saplings/ui-core@1.0.0

## 0.17.4

### Patch Changes

- @saplings/ui-core@0.17.4

## 0.17.3

### Patch Changes

- Updated dependencies [4270951]
  - @saplings/ui-core@0.17.3

## 0.17.2

### Patch Changes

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

- Add 20 component folders and typed root exports, extend 20 existing component implementations, and add consolidated documentation and stories. Runtime verification remains pending.
