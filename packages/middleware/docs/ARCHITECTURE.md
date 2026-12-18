# Middleware architecture and integration

MW01–MW03 separate the Node HTTP baseline into acyclic leaf modules. The SDK consumes middleware; middleware must not import the SDK, Security, UIKit, Observability or a provider driver at runtime. Inject host verification, policy, schema, cache and idempotency implementations.

## Internal structure

| Directory | Ownership |
| --- | --- |
| core | Structural contracts, errors, callback composition, declared pipeline checks, existing configuration factory |
| context | Normalized request IDs, async-local request metadata and host bridge |
| telemetry | Request logging callback |
| auth | Verified principal ledger, credential verifier ports, tenant/claim/resource policies and gateway assertion receiver |
| parsing | Content type/framing guards, bounded raw capture, JSON/form parsers and typed validation |
| security | Trusted HTTP ingress and browser/CSRF/header orchestration |
| reliability | Cooperative deadline and idempotency store/handler |
| cache | Explicit anonymous public JSON cache and in-memory store |
| response | Method/media negotiation, internal JSON writer and optional response compression |
| upload | Optional bounded single-file multipart parser |
| express | Optional transport-specific factory exports |

The root and documented subpaths re-export the same implementation objects; they are not parallel implementations. Leaf files import explicit siblings (never the root barrel). The JSON response writer remains internal. No provider dependency or lockfile change is required.

## Public contracts

Root exports include all v0.18.0 functions plus composition and typed contracts. Public subpaths:

| Entry | Runtime exports |
| --- | --- |
| @saplings/middleware/core | HttpError, errorHandler, notFound, asyncHandler, createMiddleware, composeMiddleware, createMiddlewarePipeline |
| @saplings/middleware/context | requestContext, getRequestContext, correlationId |
| @saplings/middleware/auth | Legacy guards; authenticate, adoptVerifiedIdentity, getVerifiedPrincipal, requireVerifiedAuth, tenant/role/permission/scope/resource guards, requireGatewayAssertion |
| @saplings/middleware/parsing | validate, validatedHandler, requireContentType, limitContentLength, captureRawBody, getRawBody, getCapturedTarget, parseJsonBody, parseFormBody |
| @saplings/middleware/security | trustedIngress, getIngressContext, browserSecurity, csrfProtection, noStore |
| @saplings/middleware/response | requireMethod, negotiateContentType, getNegotiatedContentType, compressionMiddleware |
| @saplings/middleware/cache | MemoryCache, publicJsonCache |
| @saplings/middleware/reliability | requestTimeout, MemoryIdempotencyStore, idempotentJson |
| @saplings/middleware/express | compressionMiddleware, uploadSingle |

The schema interface is structural and generic. `ValidatedData<typeof schemas>` derives the shape of parsed values and `Request<ValidatedData<typeof schemas>>` describes a typed consumer after validation. `req.validated` remains optional: a type parameter does not itself run validation. The 422 error envelope remains, but issue details are sanitized and paths redacted unless fields are explicitly allowlisted. Use validatedHandler to couple inference to successful runtime validation.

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

A phase label is metadata, not a verifier. MW02–MW03 supply bounded capture, verified principal and policy middleware, strict ingress, validation and browser orchestration. For gateway/webhook modes inject the real verifier and a shared atomic replay store; for protected routes inject real authentication and authoritative resource decisions. For cookie sessions inject a session-bound CSRF verifier and explicit trusted origins. SAP may bridge request IDs via onContext; actual application migration is MW07. Still mount a terminal error handler after routes. Keep sensitive responses out of public cache and compression policies.

## Baseline behavior retained

Require trusted tenant+actor for authenticated middleware, preserve 401/403 distinction, async schema validation and 422 envelope (safe issue details), 415/413 guards, request logging with query excluded, 504 cooperative deadline, trusted HttpError mapping and masked unknown errors, public anonymous cache, actor+tenant bound idempotency, raw signed assertion failure behavior. Compression and bounded multipart lazily import optional peers; consumers must opt in and install them. MW04–MW06 and MW09 add durable shared limits, improved errors, cache and upload guarantees; no production-readiness claim follows from the structural pipeline alone.

## Verification

Build and typecheck against emitted declarations, run the package suite in root Vitest, and test the npm package with no optional peers installed. Preserve the existing SDK/gateway/foundation/transport suites for whole-workspace qualification. See [MW01 closure evidence](./MW01-CLOSURE.md) and [MW02–MW03 closure evidence](./MW02-MW03-CLOSURE.md).
