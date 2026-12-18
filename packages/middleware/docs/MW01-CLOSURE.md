# MW01 — Foundation implementation and verification

Base revision: [6ef5300](https://github.com/snrakshith/saplings/commit/6ef5300967f35cb6d8b1b6b19c5cac6963d9c074). Scope is package foundation only: no domain route migration, new authentication authority, provider dependencies or infrastructure changes.

## Baseline consumer inventory

Inspected the pinned main tree and 110 package manifests outside archived `_source` trees, fixtures, vendor and nested src package metadata. The root manifest and these active/mirrored package manifests declare @saplings/middleware (the package's own manifest excluded):

- Root `package.json`: development dependency and foundation build.
- `packages/sdk/package.json`: SDK production dependency; `src/index.ts` consumes createMiddleware/errorHandler, `src/types.ts` uses MiddlewareConfig, `src/http/http-idempotency.ts` implements IdempotencyStore/IdempotencyResult.
- `platforms/podium/templates/starter/backend/package.json`: request-policy consumes correlationId and Middleware.
- `sap/templates/starter/backend/package.json`: mirrored starter request-policy consumes the same API.

Checked baseline test consumers: `tests/foundation.test.mjs` (request context, validation, logging, errors, timeouts, idempotency, cache, SDK composition), `tests/integration/foundation-transports.test.mjs` (compression/multipart), `tests/adk-gateway-consumer.test.mjs` (verified identity/replay), `tests/adk-runtime-hardening.test.mjs` (cache limits). Adapter Redis cache is structurally compatible with CacheStore, and the SDK tenant idempotency adapter remains structurally compatible with IdempotencyStore.

SAP, Podium, Martin, Siza and K12 generic wrappers remain migration candidates, not silently converted in MW01. GitHub code search did not provide a complete index, so this is a manifest/source-linked inventory, not an exhaustive proof of all dynamic imports. No root export or original callable API is removed.

## Task closure checklist

| Task | Implementation evidence | Verification |
| --- | --- | --- |
| MW01-01 | Manifest/source consumer inventory and earlier root API preserved | Root/export parity test, existing regression suite retained |
| MW01-02 | Focused source modules; assertion imports errors/contracts directly, never root | TypeScript build, root/subpath identity tests and HTTP regressions |
| MW01-03 | Generic schema/request/middleware, principal and safe error shape contracts | Strict declaration-consumer fixture, structural parser/cache/idempotency integration |
| MW01-04 | composeMiddleware and createMiddlewarePipeline; explicit modes, phase order, named prerequisites | Async/sync failure, duplicate completion, deep chain, invalid mode/order/dependency and real HTTP tests |
| MW01-05 | Root and selective subpaths, docs fixes, optional peers, package build/test scripts | npm pack then offline clean consumer import of every public entrypoint without optional peers; root CI Vitest/typecheck integration |

## Verification commands and scope

```bash
pnpm --filter @saplings/middleware build
pnpm --filter @saplings/middleware typecheck
pnpm --filter @saplings/middleware test:types
pnpm --filter @saplings/middleware test
pnpm run docs:site:check
```

Local verification in the isolated package workspace used Node 24.24.0, TypeScript 5.9.3, Vitest 5.0.0, Prettier 3.10.1, Oxlint 1.95.0 and the optional Express/compression/multer libraries.

- Package build, strict package and emitted declaration-consumer typechecks: passed.
- Package Vitest suite: 12/12 passed, including real HTTP, Express 5 and offline npm pack / clean consumer smoke.
- Focused format and lint: passed.
- Original gateway-consumer suite: 2/2 passed against the pinned assertion and nonce leaves compiled in isolation (not a full SDK build).
- Site package guide regenerated from the README with the existing link helper and visual prelude; full site check deferred to CI. The new test suite is included in root Vitest, and the declaration fixture is included in root typecheck. Full monorepo build, coverage, original cross-package suites and CI still require the PR workflow. Do not treat package-targeted checks as verification of the remaining MW02–MW12 tasks.
