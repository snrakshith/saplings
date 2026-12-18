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

- All previous root exports remain available. Focused entrypoints are `/core`, `/context`, `/auth`, `/security`, `/parsing`, `/response`, `/cache`, `/reliability`, and `/express`.
- `AsyncSchema<T>`, `ValidatedData<S>`, `Request<T>`, `PrincipalContext`, `Middleware<R, S>` and `ErrorMiddleware<R, S>` define structural TypeScript contracts without requiring a framework or validation engine.
- `validate(schemas)` calls `safeParseAsync` and places validated values in `req.validated`. Install your error middleware after the routes.
- `createMiddleware(config?)` constructs correlation/logging/deadline middleware from configuration. In-memory cache and idempotency stores are local process state; shared implementations are required for multiple replicas.
- Compression and multipart upload remain lazy, optional Express integrations. Upload MIME must be verified by content in the application, not solely by declared MIME type; the content-length guard does not replace a bounded streaming parser.

Read the [architecture and integration guide](./docs/ARCHITECTURE.md), [engineering roadmap](./docs/EXPANSION-ROADMAP.md) and [MW01 closure evidence](./docs/MW01-CLOSURE.md), and [MW02–MW03 closure evidence](./docs/MW02-MW03-CLOSURE.md).

## Trusted identity and HTTP boundaries

Mount one bounded, ordered chain per protected JSON route. The verifier and policy callbacks below are application-owned functions, not implementations supplied by this package.

```ts
import {
  composeMiddleware,
  requestContext,
  noStore,
  trustedIngress,
  requireMethod,
  captureRawBody,
  authenticate,
  requireActiveTenant,
  parseJsonBody,
  validate,
  requireVerifiedPermissions,
  authorizeResource,
} from '@saplings/middleware';
import { z } from '@saplings/uikit/validations/native';

const updateProject = composeMiddleware(
  requestContext(),
  noStore(),
  trustedIngress({ allowedHosts: ['api.example.com'], maxBodyBytes: 65_536 }),
  requireMethod('PATCH'),
  captureRawBody({ maxBytes: 65_536, timeoutMs: 5_000 }),
  authenticate({ bearer: verifyAccessToken }),
  requireActiveTenant(isTenantActive),
  parseJsonBody(),
  validate(
    { body: z.object({ name: z.string().min(1).max(80) }) },
    { publicFieldNames: ['name'] },
  ),
  requireVerifiedPermissions('projects:write'),
  authorizeResource(findProjectForPrincipal, mayUpdateProject),
);
```

- `requestContext` assigns a bounded ID and provides async-local metadata via `getRequestContext()`; the optional `onContext` hook bridges to host-local metadata. Neither metadata nor client identity headers are authority.
- `authenticate` supports injected bearer, API-key, service and cookie session verifiers. Ambiguous credentials, invalid identities and reserved tenant namespaces are rejected. Provider exceptions fail closed. Strict guards use the immutable verified principal, not mutable `req.sapling`. The SDK registers its verified identity via `adoptVerifiedIdentity`; legacy guards remain available for trusted host pipelines.
- `trustedIngress` expects exact allowed hosts and, if configured, exact trusted socket peer addresses. A trusted proxy must overwrite forwarding headers with a single client address, host and protocol. Do not trust arbitrary forwarding chains; network controls must restrict proxy access.
- `captureRawBody` must mount before other stream parsers. It limits actual streamed bytes and capture duration, preserves original URL/method and returns defensive copies. `parseJsonBody` and `parseFormBody` accept strict UTF-8, bounded structures and reject unsafe keys. Use route-specific limits; compressed request bodies are not supported.
- `validatedHandler` couples a typed handler to successful schema validation. Validation errors retain the 422 envelope but expose only safe issue codes, generic messages and explicitly allowlisted field names. Use validated values, not raw request input.
- `browserSecurity` applies no-store and security headers, exact origin/method/header allowances and preflight termination. Inject existing Security/Defender preflight and Helmet-style header policies with aligned configuration. Apply `csrfProtection` after authentication and before mutations when a session cookie is present; inject a session-bound token verifier. Bearer-only requests do not require a CSRF token.
- `negotiateContentType` selects an allowed response media type and sets Vary; use `getNegotiatedContentType` when writing the response. `requireMethod` emits 405 with Allow. Mount no-store before early rejections.

Install centralized error middleware after the routes. Keep provider authentication, tenant state and resource ownership checks in the authoritative host or SDK; do not implement a duplicate policy engine in the middleware package.

## Verified gateway identity

`requireGatewayAssertion({ verify })` integrates Harbor's issuer, audience, signature, request binding and expiry verification. Mount `captureRawBody` before the assertion middleware and parse only after verification. The original mounted request target and exact bounded bytes (including zero bytes for an empty request) are preserved. A custom `rawBody` callback, when used, must provide the exact wire bytes. Use a shared atomic nonce store (e.g. the Redis nonce adapter), never isolated per-process sets in production. Gateway authentication is separate from direct-credential routes. Only the verified tenant and subject are assigned; load roles and permissions separately. Missing or invalid assertions, replays and verifier errors fail closed.

## Development

From the repository root, run:

```bash
pnpm --filter @saplings/middleware build
pnpm --filter @saplings/middleware test:types
pnpm --filter @saplings/middleware test
```

The package tests join the root Vitest suite and include a real HTTP regression suite and an offline npm pack / clean consumer test. The root typecheck also verifies the declaration fixture.
