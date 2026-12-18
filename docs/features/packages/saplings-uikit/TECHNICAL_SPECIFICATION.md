# saplings-uikit — @saplings/uikit

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/uikit/package.json`
- `packages/uikit/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/uikit",
  "version": "0.2.0",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./hooks": {
      "types": "./dist/hooks/index.d.ts",
      "import": "./dist/hooks/index.js"
    },
    "./state": {
      "types": "./dist/state/index.d.ts",
      "import": "./dist/state/index.js"
    },
    "./query": {
      "types": "./dist/query/index.d.ts",
      "import": "./dist/query/index.js"
    },
    "./validation": {
      "types": "./dist/validation/index.d.ts",
      "import": "./dist/validation/index.js"
    },
    "./utils": {
      "types": "./dist/utils/index.d.ts",
      "import": "./dist/utils/index.js"
    },
    "./utils/es-toolkit": {
      "types": "./dist/utils/es-toolkit.d.ts",
      "import": "./dist/utils/es-toolkit.js"
    },
    "./utils/date": {
      "types": "./dist/utils/date.d.ts",
      "import": "./dist/utils/date.js"
    },
    "./utils/fp": {
      "types": "./dist/utils/fp.d.ts",
      "import": "./dist/utils/fp.js"
    },
    "./utils/hooks": {
      "types": "./dist/utils/hooks.d.ts",
      "import": "./dist/utils/hooks.js"
    },
    "./utils/i18n": {
      "types": "./dist/utils/i18n.d.ts",
      "import": "./dist/utils/i18n.js"
    },
    "./utils/iterators": {
      "types": "./dist/utils/iterators.d.ts",
      "import": "./dist/utils/iterators.js"
    },
    "./utils/permissions": {
      "types": "./dist/utils/permissions.d.ts",
      "import": "./dist/utils/permissions.js"
    },
    "./utils/storage": {
      "types": "./dist/utils/storage.d.ts",
      "import": "./dist/utils/storage.js"
    },
    "./utils/types": {
      "types": "./dist/utils/types.d.ts",
      "import": "./dist/utils/types.js"
    },
    "./server": {
      "node": {
        "types": "./dist/utils/server.d.ts",
        "import": "./dist/utils/server.js"
      }
    },
    "./client": {
      "types": "./dist/client/index.d.ts",
      "import": "./dist/client/index.js"
    },
    "./forms": {
      "types": "./dist/forms/index.d.ts",
      "import": "./dist/forms/index.js"
    },
    "./react": {
      "types": "./dist/react/index.d.ts",
      "import": "./dist/react/index.js"
    },
    "./i18n": {
      "types": "./dist/i18n/index.d.ts",
      "import": "./dist/i18n/index.js"
    },
    "./remote-config": {
      "node": {
        "types": "./dist/remote-config/index.d.ts",
        "import": "./dist/remote-config/index.js"
      }
    },
    "./support": {
      "types": "./dist/support/index.d.ts",
      "import": "./dist/support/index.js"
    },
    "./storage": {
      "node": {
        "types": "./dist/storage/index.d.mts",
        "import": "./dist/storage/index.mjs"
      }
    },
    "./validations": {
      "import": {
        "types": "./dist/validation/compat/index.d.mts",
        "default": "./dist/validation/compat/index.mjs"
      },
      "require": {
        "types": "./dist/validation/compat/index.d.cts",
        "default": "./dist/validation/compat/index.cjs"
      }
    },
    "./validations/native": {
      "types": "./dist/validation/native.d.ts",
      "import": "./dist/validation/native.js"
    },
    "./hooks/standard": {
      "types": "./dist/hooks/standard.d.ts",
      "import": "./dist/hooks/standard.js"
    },
    "./state/standard": {
      "types": "./dist/state/standard.d.ts",
      "import": "./dist/state/standard.js"
    },
    "./remote-config/browser": {
      "types": "./dist/remote-config/browser.d.ts",
      "import": "./dist/remote-config/browser.js"
    },
    "./utils/id": {
      "types": "./dist/utils/id.d.ts",
      "import": "./dist/utils/id.js"
    },
    "./utils/http": {
      "types": "./dist/utils/http.d.ts",
      "import": "./dist/utils/http.js"
    },
    "./utils/adapter-app": {
      "node": {
        "types": "./dist/utils/adapter-app.d.ts",
        "import": "./dist/utils/adapter-app.js"
      }
    },
    "./utils/graphql": {
      "node": {
        "types": "./dist/utils/graphql.d.ts",
        "import": "./dist/utils/graphql.js"
      }
    },
    "./utils/image": {
      "node": {
        "types": "./dist/utils/image.d.ts",
        "import": "./dist/utils/image.js"
      }
    },
    "./validation/native": {
      "types": "./dist/validation/native.d.ts",
      "import": "./dist/validation/native.js"
    },
    "./validation/zod": {
      "types": "./dist/validation/zod.d.ts",
      "import": "./dist/validation/zod.js"
    },
    "./utils/server": {
      "node": {
        "types": "./dist/utils/server.d.ts",
        "import": "./dist/utils/server.js"
      }
    },
    "./validations/mini": {
      "import": {
        "types": "./dist/validation/compat/mini.d.mts",
        "default": "./dist/validation/compat/mini.mjs"
      },
      "require": {
        "types": "./dist/validation/compat/mini.d.cts",
        "default": "./dist/validation/compat/mini.cjs"
      }
    },
    "./validations/compile": {
      "import": {
        "types": "./dist/validation/compat/comp
```

## Configuration and dependencies
Dependencies: @saplings/types, intl-messageformat, zod, @saplings/utils. Peer dependencies: react, @saplings/sdk, graphql, sharp.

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
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)

## Shared icon geometry

The former shared icon workspace is now a UIKit core module. See the [module specifications and verification guide](../../../../packages/uikit/docs/modules/core/icons/README.md). Root catalog exports are `@saplings/uikit/core/icons`; individual definitions use `@saplings/uikit/core/icons/<slug>`.
