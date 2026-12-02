# saplings-backend-quality — @saplings/backend-quality

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/backend-quality/package.json`
- `packages/backend-quality/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/backend-quality",
  "version": "0.18.4",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./diagnostics": {
      "types": "./dist/diagnostics.d.ts",
      "default": "./dist/diagnostics.js"
    }
  },
  "dependencies": {
    "@saplings/quality-core": "workspace:*",
    "autocannon": "^8.0.0",
    "@saplings/quality-node-diagnostics": "workspace:*",
    "vitest": "5.0.0"
  },
  "peerDependencies": {
    "@saplings/sdk": "workspace:*"
  }
}
```

## Configuration and dependencies
Dependencies: @saplings/quality-core, autocannon, @saplings/quality-node-diagnostics, vitest. Peer dependencies: @saplings/sdk.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/backend-quality from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
The root workspace version is 0.17.0; this package declares version 0.18.4. Use its actual manifest and published release metadata to resolve compatibility. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
