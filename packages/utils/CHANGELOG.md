# @saplings/utils

## 0.20.0

### Minor Changes

- 5d75ead: Consolidate Chance and HTTP errors into Utils, security primitives into Security, and Harbor, Kingsman, and Miner into SDK. Replace retired workspace imports with the new package subpaths and remove the standalone packages. Consolidate the quality contracts, core, backend, frontend, browser runtime and Node diagnostics into Quality, and update CLI consumers. No old package names are published by this workspace.
- 6ef5300: Consolidate the former UI core and search workspaces into UIKit core and Utils search. Use the new subpath exports; the standalone package names are removed. Preserve the existing core and search implementations and share debounce/throttle from Utils without a cyclic dependency.
- 990f31a: Add source-owned HTTP error and seeded fixture generation utilities, preserving upstream APIs and licenses.
