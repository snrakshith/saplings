# Middleware architecture and integration

MW01 separates the Node HTTP baseline into acyclic leaf modules. The SDK consumes middleware; middleware must not import the SDK, Security, UIKit, Observability or a provider driver at runtime. Inject host verification, policy, schema, cache and idempotency implementations.

## Internal structure

| Directory | Ownership |
| --- | --- |
| core | Structural contracts, errors, callback composition, declared pipeline checks, existing configuration factory |
| context | Correlation IDs |
| telemetry | Request logging callback |
| auth | Existing auth/permission guards and signed gateway assertion receiver |
| parsing | Content type/declared length guards and structural schema parsing |
| reliability | Cooperative deadline and idempotency store/handler |
| cache | Explicit anonymous public JSON cache and in-memory store |
| response | Internal JSON writer and optional response compression |
| upload | Optional bounded single-file multipart parser |
| express | Optional transport-specific factory exports |

The root and documented subpaths re-export the same implementation objects; they are not parallel implementations. Leaf files import explicit siblings (never the root barrel). The JSON response writer remains internal. No provider dependency or lockfile change is required.

## Public contracts

Root exports include all v0.18.0 functions plus composition and typed contracts. Public subpaths:

| Entry | Runtime exports |
| --- | --- |
| @saplings/middleware/core | HttpError, errorHandler, notFound, asyncHandler, createMiddleware, composeMiddleware, createMiddlewarePipeline |
| @saplings/middleware/auth | requireAuth, authorize, requirePermissions, requireGatewayAssertion |
| @saplings/middleware/parsing | validate, requireContentType, limitContentLength |
| @saplings/middleware/cache | MemoryCache, publicJsonCache |
| @saplings/middleware/reliability | requestTimeout, MemoryIdempotencyStore, idempotentJson |
| @saplings/middleware/express | compressionMiddleware, uploadSingle |

The schema interface is structural and generic. `ValidatedData<typeof schemas>` derives the shape of parsed values and `Request<ValidatedData<typeof schemas>>` describes a typed consumer after validation. `req.validated` remains optional: a type parameter does not itself run validation. The existing validator and wire error envelopes are unchanged; powerful schema-issue mapping and runtime DTO inference are deferred to MW03/MW06.

## Pipeline contract

Use `composeMiddleware(...middleware)` when composing an existing callback-style chain. It snapshots the stages, schedules the next stage without recursive stack growth, does not advance an exhausted/ended/destroyed response, and calls the outer next at most once. Async rejection/throw before delegation goes to the outer error handler (including non-Error reasons that Express could otherwise treat as route control). The first completion signal wins; callers must not call next and subsequently throw/reject expecting retry or rollback. A resolved promise does not replace next. This does not implement Express router skip semantics.

Use `createMiddlewarePipeline` for a named and ordered chain. The order is:
`context → boundary → rawBody → authentication → parsing → validation → authorization → execution`.

A stage can require named earlier stages. Profiles must be declared explicitly:

| Mode | Required phases |
| --- | --- |
| public | none (at least one step; explicitly public) |
| protected | authentication and authorization |
| gateway | rawBody, authentication and authorization |
| webhook | rawBody and authentication |

Authorization cannot appear without authentication. Stage names are bounded, unique and valid; each middleware is a function. The compiler rejects missing or out-of-order declared prerequisites. The chain can include execution or leave the final handler to a host router. For direct credentials that require parsed data, route handlers such as login can use separate public pipelines with a dedicated identity service; do not mark authenticated routes public to bypass phase checks. Prefer mounting this API per route, not indiscriminately at the server root.

A phase label is metadata, not a verifier. For gateway/webhook modes the host supplies exact raw body capture and a real verifier; for protected routes it supplies real auth and resource authorization. MW02 and MW03 standardize these pieces. For cookie sessions, the host must additionally enforce CSRF and origin policies. Still mount a terminal error handler after routes. Keep sensitive responses out of public cache and compression policies.

## Baseline behavior retained

Require trusted tenant+actor for authenticated middleware, preserve 401/403 distinction, async schema issue and 422 envelope, 415/413 guards, request logging with query excluded, 504 cooperative deadline, trusted HttpError mapping and masked unknown errors, public anonymous cache, actor+tenant bound idempotency, raw signed assertion failure behavior. Compression and bounded multipart lazily import optional peers; consumers must opt in and install them. MW04–MW06 and MW09 add durable shared limits, improved errors, cache and upload guarantees; no production-readiness claim follows from the structural pipeline alone.

## Verification

Build and typecheck against emitted declarations, run the package suite in root Vitest, and test the npm package with no optional peers installed. Preserve the existing SDK/gateway/foundation/transport suites for whole-workspace qualification. See [MW01 closure evidence](./MW01-CLOSURE.md).
