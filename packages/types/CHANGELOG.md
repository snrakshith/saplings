# @saplings/types

## 1.1.0

### Minor Changes

- b3dd13b: Add reusable authorization-code and managed credential helpers, conflict-aware entitlement updates, flat translation catalog auditing, WCAG contrast calculations, a restricted canonical MCP tool runner and shared console management contracts. The developer console consumes these capabilities without duplicating domain logic.

## 1.0.0

### Major Changes

- 424e414: Rename the shared theme type to MurphUITheme and the web provider alias to MurphUIThemeProvider. Update imports of XloxTheme and XloxThemeProvider to the new names.

## 0.2.1

### Patch Changes

- 0557cde: Bind approvals to the Kubernetes target, preserve active-workload drift observations during updates, and support fenced recovery of interrupted deployments. Bundle provider lockfiles, preflight setup jobs, and restore PostgreSQL archives into the selected database.

## 0.2.0

### Minor Changes

- 4270951: Centralize existing shared public type contracts in a dependency-free package while preserving published import paths.

## 0.1.0

- Initial dependency-free shared contract package.
