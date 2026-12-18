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

- All previous root exports remain available. Focused entrypoints are `/core`, `/context`, `/auth`, `/security`, `/parsing`, `/response`, `/cache`, `/reliability`, `/express`, `/api`, `/upload`, and `/operations`.
- `AsyncSchema<T>`, `ValidatedData<S>`, `Request<T>`, `PrincipalContext`, `Middleware<R, S>` and `ErrorMiddleware<R, S>` define structural TypeScript contracts without requiring a framework or validation engine.
- `validate(schemas)` calls `safeParseAsync` and places validated values in `req.validated`. Install your error middleware after the routes.
- `createMiddleware(config?)` constructs correlation/logging/deadline middleware from configuration. In-memory cache and idempotency stores are local process state; shared implementations are required for multiple replicas.
- Compression and multipart upload remain lazy, optional Express integrations. Multipart upload now checks declared MIME against content signatures and bounds the whole wire body; use a host full-file scanner before storing or publishing untrusted files. The streaming upload adapter requires an inspection hook.

Read the [architecture and integration guide](./docs/ARCHITECTURE.md), [engineering roadmap](./docs/EXPANSION-ROADMAP.md), [MW01 closure evidence](./docs/MW01-CLOSURE.md), [MW02–MW03 closure evidence](./docs/MW02-MW03-CLOSURE.md), [MW04 closure evidence](./docs/MW04-CLOSURE.md), [MW05–MW06 closure evidence and examples](./docs/MW05-MW06-CLOSURE.md), [MW07–MW08 consumer and API policy guide](./docs/MW07-MW08-CLOSURE.md), and [MW09–MW10 operational guide](./docs/MW09-MW10-CLOSURE.md).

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

## Rate limits, cancellation and admission

Inject the existing SDK shared rate state, backed by a transactional host store. For example, a protected route's rate limit and concurrency gate can be shared across all handlers with the same declared policy:

```ts
import { StoreRateState } from '@saplings/sdk';
import {
  requestContext,
  requestDeadline,
  trustedIngress,
  authenticate,
  rateLimit,
  concurrencyLimit,
  composeMiddleware,
} from '@saplings/middleware';

// store and verifyAccessToken are authoritative application-owned implementations.
const rateState = new StoreRateState(store);
const admit = concurrencyLimit({
  maxConcurrent: 100,
  maxPerTenant: 10,
  maxQueued: 50,
  queueTimeoutMs: 250,
});

const protectedPolicy = composeMiddleware(
  requestContext(),
  requestDeadline(5_000),
  trustedIngress({ allowedHosts: ['api.example.com'] }),
  rateLimit({
    store: rateState,
    namespace: 'production-api',
    route: 'projects.update',
    scope: 'ip',
    maxRequests: 120,
    windowMs: 60_000,
  }),
  authenticate({ bearer: verifyAccessToken, timeoutMs: 1_000 }),
  rateLimit({
    store: rateState,
    namespace: 'production-api',
    route: 'projects.update',
    scope: 'tenant',
    maxRequests: 60,
    windowMs: 60_000,
  }),
  admit,
);
```

Add request parsing, schema validation and resource authorization before the mutation handler; the example is a resilience/identity policy, not a complete protected route.

- `rateLimit` supports route, verified ingress IP, verified principal and verified tenant scopes. It uses stable declared route labels, atomic fixed windows, HTTP 429, Retry-After, remaining limit headers and no-store. `MemoryRateLimitStore` is constrained local state for development; use SDK StoreRateState with a transactional shared production backend and run its expiry cleanup. SQLiteStore provides a durable single-host option; SQLite is not an HA cluster.
- `requestDeadline` (also available as the existing `requestTimeout`) provides `req.saplingSignal` and `getRequestDeadline(req)`. Mount before slow work, pass the signal to downstream IO, and check it before committing. The first mounted deadline wins. It returns 504 on timeout, aborts on disconnect and cleans timers/listeners; it cannot undo a provider mutation.
- `concurrencyLimit` bounds global and optional per-tenant active HTTP requests. Instantiate once per desired admission pool instead of once per request. It uses a bounded optional queue, fair eligible admission, 503 load shedding with Retry-After and exactly-once permit release. This is per-process transport admission, not a cluster-wide semaphore.
- Auth, tenant/resource resolution, gateway verification, CSRF and injected browser policies accept bounded provider waits through `timeoutMs` and `onPolicyEvent`. Verifier and store callbacks can honor a supplied AbortSignal; callback-style browser hooks must respect the request-level signal. `policyBudget` provides the same pattern for custom security work. Fail closed on outages/timeouts; no automatic mutation retry. Only explicitly public unauthenticated GET/HEAD may opt into the rate-store `failureMode: 'public-read'` bypass; use the default closed policy for security-sensitive surfaces.

Production limits must be selected against measured traffic and provider capacities. Configure transport-level timeouts and connection limits too; the package cannot interrupt CPU-blocking callbacks or force an uncooperative provider to stop.

## Development

From the repository root, run:

```bash
pnpm --filter @saplings/middleware build
pnpm --filter @saplings/middleware test:types
pnpm --filter @saplings/middleware test
```

The package tests join the root Vitest suite and include a real HTTP regression suite and an offline npm pack / clean consumer test. The root typecheck also verifies the declaration fixture.


## API policy middleware

The opt-in `@saplings/middleware/api` subpath exports version selection, cursor input and response metadata, SDK entitlement/flag guards, atomic quota admission, locale negotiation and route/OpenAPI projection.

```ts
import { selectApiVersion, pageInput, getPageInput, sendPage } from '@saplings/middleware/api';

app.get('/records', selectApiVersion(contracts, '1.0.0'), verifiedSession, pageInput(), async (req, res, next) => {
  try {
    const input = getPageInput(req)!;
    // Repository retains cursor validation, active tenant and resource authorization.
    const page = await authorizedRecords.list(req, input);
    sendPage(res, page, input);
  } catch (error) { next(error); }
});
```

Commercial guards consume verified identity and existing SDK billing/flag services. Metering is explicit billable admission with an SDK-owned atomic idempotency receipt; it does not replace business-operation idempotency or charge on every response. See the closure guide for ordering, sandbox delivery, limitations and regression coverage.

## Public caching, upload and download policies

- `cachedPublicJson` scopes a stable public representation by deployment namespace, route, trusted authority, full original target, API version, locale and declared header variants. The default sends no-store; opt into public Cache-Control only on an exclusively public representation with trusted ingress. Never put authenticated or tenant data in a public cache. The existing `RedisCache` from Adapters implements the store contract. See the operational guide for expiry, conditional GET, outage handling and edge cache requirements.
- `compressionMiddleware({ publicRoutes: [...] })` selects declared routes; explicitly apply `disableCompression` to streaming, webhook or sensitive responses. Credentials, Set-Cookie, no-store/private/no-transform, range, attachments and SSE also prevent compression.
- `multipartUpload`, `uploadSingle` and `uploadMultiple` enforce bounded file, total, field and wire limits and MIME checks, with optional inspection callbacks. They buffer the bounded wire body and files; use `streamUpload` for large raw uploads with private temporary quarantine and mandatory scan before host-owned durable storage. `streamedDownload` serves a host-authorized attachment, not inline content, using stream backpressure and exact length checks. Never pass untrusted paths to a storage provider.

## Operational middleware

`auditMutation` records an authoritative intent through an injected audit sink before mutation and supplies a single transport outcome; required intents fail closed. The domain owns business commit evidence. `createHealthChecks` exposes safe liveness/readiness and bounded dependency probes. `createDrainController` stops new admission, reports in-flight requests and supports a bounded wait; the server owner closes its listeners and stores. `createPolicyTelemetry` maps existing policy-budget events into the Observability meter via an explicit bounded operation allowlist. Reuse `instrumentRequest` and Observability HTTP instrumentation for route metrics and tracing.

The [operational runbook](./docs/MW09-MW10-CLOSURE.md) contains examples, failure policy, cleanup requirements, diagnostics and rollout checks.

## Consumer rollout and additional transports (MW11–MW12)

Use named `publicApiProfile`, `machineApiProfile`, `adminApiProfile`, `gatewayApiProfile`, `webhookProfile` and `uploadProfile` compositions from the root or `@saplings/middleware/profiles`. Supply real host admission, verification, authorization and handler functions; profiles do not create identity, persistence, or policy decisions.

For Fetch-native Request/Response runtimes only, use `@saplings/middleware/fetch` (independent of Node HTTP and Express). For Node server-sent events, `@saplings/middleware/stream` provides bounded frames, heartbeat and cleanup; SDK RealtimeHub still owns authentication, channels, journals and subscription state. See the [adoption, onboarding and verification guide](./docs/MW11-MW12-CLOSURE.md).
