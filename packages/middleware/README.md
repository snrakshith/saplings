# @saplings/middleware

Compose Node HTTP middleware for correlation IDs, authentication, validation, caching, request limits, and explicitly ordered request pipelines.

## Install

```bash
npm install @saplings/middleware
# Optional, when using Saplings validation schemas:
npm install @saplings/uikit
# Optional, only for the Express compression and upload helpers:
npm install compression multer
```

Node 22 or newer is required. Core middleware has no mandatory runtime dependencies.

## Quick start

```ts
import { correlationId, requireAuth, validate } from '@saplings/middleware';
import { z } from '@saplings/uikit/validations/native';

const createProjectMiddleware = [
  correlationId(),
  requireAuth(),
  validate({ body: z.object({ name: z.string().min(1).max(80) }) }),
];
```

Mount trusted server-side identity and bounded parsing before these guards as appropriate. Authentication cannot be inferred from client headers, and the handler must enforce resource authorization against validated input.

## Compose a pipeline

`composeMiddleware(...steps)` joins callback-driven middleware into one Node HTTP-compatible middleware. A stage advances only when it calls `next()`; an async stage that ends the response or resolves without calling `next()` does not advance. Synchronous exceptions, rejected promises, and `next(error)` propagate once.

For a declarative route, `createMiddlewarePipeline({ mode, steps })` rejects duplicate names, invalid phase order, missing named prerequisites, and missing required phases at construction time.

```ts
import {
  correlationId,
  createMiddlewarePipeline,
  requireAuth,
  requirePermissions,
  type Middleware,
} from '@saplings/middleware';

// Supply the application's real verified identity middleware, not raw identity headers.
function projectPolicy(resolveVerifiedIdentity: Middleware) {
  return createMiddlewarePipeline({
    mode: 'protected',
    steps: [
      { name: 'request-id', phase: 'context', middleware: correlationId() },
      { name: 'identity', phase: 'authentication', middleware: resolveVerifiedIdentity },
      {
        name: 'authenticated',
        phase: 'authentication',
        middleware: requireAuth(),
        requires: ['identity'],
      },
      {
        name: 'permission',
        phase: 'authorization',
        middleware: requirePermissions('projects:create'),
        requires: ['authenticated'],
      },
    ],
  });
}
```

This example is a guard chain, not a complete route. Add bounded parsing, DTO validation and tenant/resource authorization before the handler. Phase labels validate composition declarations; only real verification and policy implementations establish security.

## API and integration

- All previous root exports remain available. Focused entrypoints are `/core`, `/auth`, `/parsing`, `/cache`, `/reliability`, and `/express`.
- `AsyncSchema<T>`, `ValidatedData<S>`, `Request<T>`, `PrincipalContext`, `Middleware<R, S>` and `ErrorMiddleware<R, S>` define structural TypeScript contracts without requiring a framework or validation engine.
- `validate(schemas)` calls `safeParseAsync` and places validated values in `req.validated`. Install your error middleware after the routes.
- `createMiddleware(config?)` constructs correlation/logging/deadline middleware from configuration. In-memory cache and idempotency stores are local process state; shared implementations are required for multiple replicas.
- Compression and multipart upload remain lazy, optional Express integrations. Upload MIME must be verified by content in the application, not solely by declared MIME type; the content-length guard does not replace a bounded streaming parser.

Read the [architecture and integration guide](./docs/ARCHITECTURE.md), [engineering roadmap](./docs/EXPANSION-ROADMAP.md) and [MW01 closure evidence](./docs/MW01-CLOSURE.md).

## Verified gateway identity

`requireGatewayAssertion({ verify, rawBody })` integrates the Harbor assertion verifier before authorization. Capture the exact bounded request bytes, including an empty byte array for empty requests. Mount before route authorization and supply a shared atomic nonce store to the verifier. Only the verified tenant and subject are assigned; load roles and permissions separately. Missing or invalid assertions and verifier errors fail closed.

## Compose a protected route

1. Apply correlation IDs and bounded parsing at the edge. When using Harbor signed assertions, preserve exact bytes before parsing and verify the assertion before loading permissions.
2. Mount `requireAuth` only after trusted identity middleware, then perform schema validation and resource authorization. Use `req.validated` instead of the original untrusted input.
3. Keep raw callback bytes for signed webhooks; install centralized error mapping after routes. Do not return tokens, stack traces or provider secrets in HTTP errors.
4. Exercise malformed bodies, missing context, wrong tenant, invalid assertion, replay, oversized requests and cross-replica idempotency. In-memory stores are only local fixtures.

## Development

From the repository root, run:

```bash
pnpm --filter @saplings/middleware build
pnpm --filter @saplings/middleware test:types
pnpm --filter @saplings/middleware test
```

The package tests join the root Vitest suite and include a real HTTP regression suite and an offline npm pack / clean consumer test. The root typecheck also verifies the declaration fixture.
