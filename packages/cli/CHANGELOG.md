# @saplings/cli

## 0.21.6

### Patch Changes

- 5d75ead: Consolidate Chance and HTTP errors into Utils, security primitives into Security, and Harbor, Kingsman, and Miner into SDK. Replace retired workspace imports with the new package subpaths and remove the standalone packages. Consolidate the quality contracts, core, backend, frontend, browser runtime and Node diagnostics into Quality, and update CLI consumers. No old package names are published by this workspace.
- Updated dependencies [b3dd13b]
- Updated dependencies [5d75ead]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [b3dd13b]
- Updated dependencies [b3dd13b]
- Updated dependencies [1281854]
  - @saplings/catalog@0.19.0
  - @saplings/sdk@0.20.0
  - @saplings/mcp@0.6.0
  - @saplings/security@0.18.0
  - @saplings/quality@0.2.0

## 0.21.5

### Patch Changes

- @saplings/sdk@0.19.4
  - @saplings/security@0.17.6
  - @saplings/mcp@0.5.3
  - @saplings/backend-quality@0.18.9

## 0.21.4

### Patch Changes

- Updated dependencies [0557cde]
  - @saplings/mcp@0.5.2
  - @saplings/sdk@0.19.3
  - @saplings/security@0.17.5
  - @saplings/backend-quality@0.18.8

## 0.21.3

### Patch Changes

- Updated dependencies [4270951]
  - @saplings/sdk@0.19.2
  - @saplings/security@0.17.4
  - @saplings/backend-quality@0.18.7
  - @saplings/mcp@0.5.1

## 0.21.2

### Patch Changes

- Updated dependencies [f00a557]
  - @saplings/mcp@0.5.0

## 0.21.1

### Patch Changes

- @saplings/sdk@0.19.1
  - @saplings/backend-quality@0.18.6

## 0.21.0

### Minor Changes

- 92e45c0: Use the canonical mature starter for web category generation with explicit lightweight fallback.
- 92e45c0: Add read-only SaaS expansion listing and profile dependency previews.
- 92e45c0: Generate ten source-backed category pnpm monorepos through the shared MCP and CLI generation path.
- 92e45c0: Add atomic default quota initialization, isolated mock provider journeys and a durable machine API template.

### Patch Changes

- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
- Updated dependencies [92e45c0]
  - @saplings/sdk@0.19.0
  - @saplings/mcp@0.4.0
  - @saplings/catalog@0.18.0
  - @saplings/backend-quality@0.18.5
  - @saplings/security@0.17.3

## 0.20.0

### Minor Changes

- 4abba0b: Preserve regional locale preference, validate billing inputs and keys, add an SQS publisher and provide a safe quality-config initializer.
- 4abba0b: Add local service scaffolding, headless row grouping and page selection, and signed plugin artifact verification.
- 4abba0b: Expose version-specific declaration files, protected-resource discovery and authenticated MCP SDK transport. Keep host tools scoped to stdio and support catalog selection by verified tenant.

### Patch Changes

- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
- Updated dependencies [4abba0b]
  - @saplings/sdk@0.18.0
  - @saplings/mcp@0.3.0
  - @saplings/backend-quality@0.18.4

## 0.19.0

### Minor Changes

- 5e530ba: Introduce the Saplings MCP server, catalog resources, generator previews and CLI transport entry point.

### Patch Changes

- Updated dependencies [5e530ba]
  - @saplings/mcp@0.2.0

## 0.18.3

### Patch Changes

- @saplings/sdk@0.17.5
  - @saplings/frontend-quality@0.17.3
  - @saplings/backend-quality@0.18.3

## 0.18.2

### Patch Changes

- Updated dependencies [98f90ee]
  - @saplings/sdk@0.17.4
  - @saplings/backend-quality@0.18.2

## 0.18.1

### Patch Changes

- Updated dependencies [d8be144]
  - @saplings/sdk@0.17.3
  - @saplings/backend-quality@0.18.1

## 0.18.0

### Minor Changes

- 886be53: Publish onboarding guides, API summaries, and examples in each npm package.
  
  Use the single sapling executable for catalog, scan, doctor, and quality commands. Install @saplings/cli and replace sapling-quality with sapling quality. Replace sapling-quality-legacy with sapling quality legacy.

### Patch Changes

- Updated dependencies [886be53]
- Updated dependencies [886be53]
  - @saplings/sdk@0.17.2
  - @saplings/backend-quality@0.18.0
  - @saplings/catalog@0.17.2
  - @saplings/frontend-quality@0.17.2
  - @saplings/quality-core@0.17.2
  - @saplings/security@0.17.2

## 0.17.1

### Patch Changes

- cf8fe00: Prepare the reusable Sapling packages for their first release under the `@saplings` npm scope. Include package license notices and publish installable tarballs with resolved internal dependencies.
- Updated dependencies [cf8fe00]
  - @saplings/catalog@0.17.1
  - @saplings/sdk@0.17.1
  - @saplings/security@0.17.1
