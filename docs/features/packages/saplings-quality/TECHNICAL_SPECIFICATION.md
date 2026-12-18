# saplings-quality — @saplings/quality

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/quality/package.json`
- `packages/quality/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/quality",
  "version": "0.1.0",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./core": {
      "node": {
        "types": "./dist/core/index.d.ts",
        "default": "./dist/core/index.js"
      }
    },
    "./backend": {
      "node": {
        "types": "./dist/backend/index.d.ts",
        "default": "./dist/backend/index.js"
      }
    },
    "./frontend": {
      "node": {
        "types": "./dist/frontend/index.d.ts",
        "default": "./dist/frontend/index.js"
      }
    },
    "./browser": {
      "types": "./dist/browser/index.d.ts",
      "default": "./dist/browser/index.js"
    },
    "./react": {
      "types": "./dist/browser/react.d.ts",
      "default": "./dist/browser/react.js"
    },
    "./node-diagnostics": {
      "node": {
        "types": "./dist/node-diagnostics/index.d.ts",
        "default": "./dist/node-diagnostics/index.js"
      }
    }
  },
  "dependencies": {
    "@axe-core/playwright": "^4.14.1",
    "@saplings/observability": "workspace:*",
    "autocannon": "^8.0.0",
    "jiti": "^2.6.0",
    "pixelmatch": "^8.0.0",
    "playwright": "1.65.1",
    "pngjs": "^7.0.0",
    "vitest": "5.0.0",
    "web-vitals": "^6.2.3"
  },
  "peerDependencies": {
    "react": ">=18"
  }
}
```

## Configuration and dependencies
Dependencies: @axe-core/playwright, @saplings/observability, autocannon, jiti, pixelmatch, playwright, pngjs, vitest, web-vitals. Peer dependencies: react.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/quality from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
