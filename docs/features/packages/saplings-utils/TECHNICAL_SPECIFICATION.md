# saplings-utils — @saplings/utils

Release: 0.17.0 · Technical specification

## Implementation status
Workspace package retained; full installed-workspace release gate open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/utils/package.json`
- `packages/utils/src`

## Public contract / current implementation
```json
{
  "name": "@saplings/utils",
  "version": "0.1.0",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./slugify": {
      "types": "./dist/slugify/index.d.cts",
      "default": "./dist/slugify/index.cjs"
    },
    "./currency": {
      "types": "./dist/currency/index.d.ts",
      "import": "./dist/currency/index.js"
    },
    "./decimal": {
      "types": "./dist/decimal/index.d.mts",
      "import": "./dist/decimal/index.mjs"
    },
    "./camelcase": {
      "types": "./dist/camelcase/index.d.ts",
      "import": "./dist/camelcase/index.js"
    },
    "./nanoid": {
      "types": "./dist/nanoid/index.d.ts",
      "browser": "./dist/nanoid/index.browser.js",
      "react-native": "./dist/nanoid/index.browser.js",
      "default": "./dist/nanoid/index.js"
    },
    "./nanoid/non-secure": {
      "types": "./dist/nanoid/non-secure/index.d.ts",
      "import": "./dist/nanoid/non-secure/index.js"
    },
    "./lodash": {
      "types": "./dist/lodash/index.d.ts",
      "default": "./dist/lodash/index.js"
    },
    "./marked": {
      "types": "./dist/marked/marked.d.ts",
      "import": "./dist/marked/marked.js"
    },
    "./rrule": {
      "types": "./dist/rrule/index.d.ts",
      "default": "./dist/rrule/index.js"
    },
    "./qrcode": {
      "browser": {
        "types": "./dist/qrcode/browser.d.ts",
        "default": "./dist/qrcode/lib/browser.js"
      },
      "node": {
        "types": "./dist/qrcode/index.d.ts",
        "default": "./dist/qrcode/lib/index.js"
      },
      "default": {
        "types": "./dist/qrcode/browser.d.ts",
        "default": "./dist/qrcode/lib/browser.js"
      }
    },
    "./qrcode/browser": {
      "types": "./dist/qrcode/browser.d.ts",
      "default": "./dist/qrcode/lib/browser.js"
    },
    "./qrcode/to-sjis": {
      "types": "./dist/qrcode/helper/to-sjis.d.ts",
      "default": "./dist/qrcode/helper/to-sjis.js"
    },
    "./dayjs": {
      "types": "./dist/dayjs/index.d.ts",
      "default": "./dist/dayjs/index.js"
    },
    "./dayjs/plugin/*": {
      "types": "./dist/dayjs/plugin/*.d.ts",
      "default": "./dist/dayjs/plugin/*/index.js"
    },
    "./dayjs/locale/*": {
      "types": "./dist/dayjs/locale/*.d.ts",
      "default": "./dist/dayjs/locale/*.js"
    },
    "./chance": {
      "types": "./dist/chance/index.d.cts",
      "import": "./dist/chance/index.cjs",
      "require": "./dist/chance/index.cjs",
      "default": "./dist/chance/index.cjs"
    },
    "./http-errors": {
      "types": "./dist/http-errors/index.d.cts",
      "import": "./dist/http-errors/index.cjs",
      "require": "./dist/http-errors/index.cjs",
      "default": "./dist/http-errors/index.cjs"
    },
    "./search": {
      "types": "./dist/search/index.d.ts",
      "import": "./dist/search/index.js"
    },
    "./search/timing": {
      "types": "./dist/search/timing.d.ts",
      "import": "./dist/search/timing.js"
    }
  },
  "dependencies": {
    "dijkstrajs": "1.0.2",
    "pngjs": "5.0.0",
    "depd": "~2.0.0",
    "inherits": "~2.0.4",
    "setprototypeof": "~1.2.0",
    "statuses": "~2.0.2",
    "toidentifier": "~1.0.1"
  }
}
```

## Configuration and dependencies
Dependencies: dijkstrajs, pngjs, depd, inherits, setprototypeof, statuses, toidentifier. Peer dependencies: none.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and pack @saplings/utils from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
