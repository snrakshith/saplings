# UIKit core icons — @saplings/uikit/core/icons

Release: 0.17.0 · Technical specification

## Implementation status
UIKit module consolidated; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/uikit/package.json`
- `packages/uikit/src/core/icons`

## Public contract / current implementation
```json
{
  "name": "@saplings/uikit",
  "version": "0.2.0",
  "exports": {
    "./core/icons": {
      "types": "./dist/core/icons/index.d.ts",
      "import": "./dist/core/icons/index.js",
      "default": "./dist/core/icons/index.js"
    },
    "./core/icons/*": {
      "types": "./dist/core/icons/definitions/*.d.ts",
      "import": "./dist/core/icons/definitions/*.js",
      "default": "./dist/core/icons/definitions/*.js"
    }
  }
}
```

## Configuration and dependencies
The geometry subpaths have no runtime or renderer dependencies; UIKit has its own package-level dependency and peer declarations.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/uikit from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
Use pnpm workspace builds and the matching package manifest versions. Preserve the geometry contract through the UIKit subpaths, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
