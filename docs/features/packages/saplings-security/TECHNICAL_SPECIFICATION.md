# saplings-security — @saplings/security

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/security/package.json`
- `packages/security/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/security",
  "version": "0.17.6",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    },
    "./bcrypt": {
      "node": {
        "types": "./dist/bcrypt/index.d.ts",
        "import": "./dist/bcrypt/index.js"
      }
    },
    "./cors": {
      "node": {
        "types": "./dist/cors/index.d.cts",
        "default": "./dist/cors/index.cjs"
      }
    },
    "./dompurify": {
      "types": "./dist/dompurify/index.d.mts",
      "import": "./dist/dompurify/index.mjs"
    },
    "./jwt": {
      "node": {
        "types": "./dist/jwt/index.d.ts",
        "default": "./dist/jwt/index.js"
      }
    },
    "./helmet": {
      "node": {
        "types": "./dist/helmet/index.d.ts",
        "import": "./dist/helmet/index.js"
      }
    },
    "./primitives": {
      "node": {
        "types": "./dist/primitives.d.ts",
        "import": "./dist/primitives.js"
      }
    }
  },
  "dependencies": {
    "@saplings/types": "workspace:*",
    "@saplings/catalog": "workspace:*",
    "jws": "4.0.1",
    "lodash.includes": "4.3.0",
    "lodash.isboolean": "3.0.3",
    "lodash.isinteger": "4.0.4",
    "lodash.isnumber": "3.0.3",
    "lodash.isplainobject": "4.0.6",
    "lodash.isstring": "4.0.1",
    "lodash.once": "4.1.1",
    "ms": "2.1.3",
    "object-assign": "4.1.1",
    "semver": "7.8.6",
    "vary": "1.1.2"
  }
}
```

## Configuration and dependencies
Dependencies: @saplings/types, @saplings/catalog, jws, lodash.includes, lodash.isboolean, lodash.isinteger, lodash.isnumber, lodash.isplainobject, lodash.isstring, lodash.once, ms, object-assign, semver, vary. Peer dependencies: none.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/security from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
