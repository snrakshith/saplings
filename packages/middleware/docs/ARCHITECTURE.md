# Middleware architecture and integration

MW01–MW04 separate the Node HTTP baseline into acyclic leaf modules. The SDK consumes middleware; middleware must not import the SDK, Security, UIKit, Observability or a provider driver at runtime. Inject host verification, policy, schema, cache and idempotency implementations.

## Internal structure

| Directory | Ownership |
| --- | --- |
| core | Structural contracts, errors, callback composition, declared pipeline checks, existing configuration factory |
| context | Normalized request IDs, async-local request metadata and host bridge |
| telemetry | Request logging callback |
| auth | Verified principal ledger, credential verifier ports, tenant/claim/resource policies and gateway assertion receiver |
| parsing | Content type/framing guards, bounded raw capture, JSON/form parsers and typed validation |
| security | Trusted HTTP ingress and browser/CSRF/header orchestration |
| reliability | Request deadline/cancellation, bounded provider budgets, atomic rate-window port, local admission queue, idempotency store/handler |
| cache | Namespaced anonymous JSON cache, conditional GET, store port and in-memory store |
| response | Method/media negotiation, internal JSON writer and optional response compression |
| upload | Bounded multipart, signature inspection, private stream quarantine and host storage hook |
| operations | Pre-action audit intent, transport outcome, health, drain and policy metrics |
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
| @saplings/middleware/response | requireMethod, negotiateContentType, getNegotiatedContentType, compressionMiddleware, disableCompression, streamedDownload |
| @saplings/middleware/cache | MemoryCache, publicJsonCache, cachedPublicJson |
| @saplings/middleware/reliability | requestTimeout, requestDeadline, getRequestDeadline, rateLimit, MemoryRateLimitStore, concurrencyLimit, policyBudget, PolicyBudgetError, MemoryIdempotencyStore, idempotentJson |
| @saplings/middleware/express | compressionMiddleware, disableCompression, uploadSingle, uploadMultiple, multipartUpload, streamUpload |
| @saplings/middleware/upload | multipartUpload, uploadSingle, uploadMultiple, getUploads, sniffUploadMime, streamUpload |
| @saplings/middleware/operations | auditMutation, createHealthChecks, createDrainController, createPolicyTelemetry |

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

## Resilience ownership and failure policy

- Assign a request deadline near context initialization. The first deadline wins; nested timeout middleware does not expand or replace it. HTTP timeout returns 504 if headers are unsent, otherwise closes the response. Disconnect and incomplete input abort the signal; normal finish removes listeners/timers. Native IO must cooperate; a timeout cannot prove an external business mutation did not commit.
- Apply public IP/route rate limits before expensive parsing or verification and tenant/principal limits after trusted identity. Use a stable route ID (not path/query values) and environment-specific namespace. Canonical ingress IPs and immutable verified identity produce hashed keys. The fixed-window port requires atomic increment and expiry semantics. SDK StoreRateState already implements it through transaction-capable stores; SQLite is a single-host reference and MongoStore requires replica-set transactions. Explicitly schedule StoreRateState pruning; use a shared backend for replicated production. MemoryRateLimitStore is bounded and local only.
- Admission is a separate local HTTP load-shedding layer. Create a gate once, share it across the intended routes, and set a bounded queue and queue timeout. Per-tenant admission requires verified tenant. The oldest eligible queued request advances while saturated tenants do not block others. Async context is restored on admission; finish/close/error release only once. Admission bounds active HTTP responses, not background work ignoring aborts. Never claim it is a distributed semaphore.
- Provider budgets wait at most the configured budget (default 5 seconds, 2 seconds for rate state), also honor request cancellation, propagate a cooperative AbortSignal to verifier/store callbacks and observe late rejections. Callback-style browser hooks must respect the request-level signal; the budget cannot interrupt an uncooperative hook. Auth, gateway, resource resolution, authorization, CSRF, and browser hooks fail closed; no retries on ambiguous mutations. Gateway invalid/replayed credentials retain 401; timed-out verifier returns 503. The sole configurable availability bypass is rate-store failure on explicitly public GET/HEAD without credentials; it is prohibited for tenant/principal and mutation routes. Observers receive only bounded operation/route labels, outcomes and durations, not credentials or identities.

## Baseline behavior retained

Require trusted tenant+actor for authenticated middleware, preserve 401/403 distinction, async schema validation and 422 envelope (safe issue details), 415/413 guards, request logging with declared route templates (never raw paths or queries), 504 cooperative deadline, trusted HttpError mapping and masked unknown errors, public anonymous cache, actor+tenant bound idempotency, raw signed assertion failure behavior. Compression and bounded multipart lazily import optional peers; consumers must opt in and install them. MW04 adds shared rate state and local admission; MW05–MW06 add owned durable ingress, safe responses and request telemetry; MW09 adds cache and upload guarantees; no production-readiness claim follows from the structural pipeline alone.

## Verification

Build and typecheck against emitted declarations, run the package suite in root Vitest, and test the npm package with no optional peers installed. Preserve the existing SDK/gateway/foundation/transport suites for whole-workspace qualification. See [MW01 closure evidence](./MW01-CLOSURE.md), [MW02–MW03 closure evidence](./MW02-MW03-CLOSURE.md), [MW04 closure evidence](./MW04-CLOSURE.md), and [MW05–MW06 closure evidence](./MW05-MW06-CLOSURE.md).


## Cache, upload and operational ownership

MW09 isolates explicitly public representations across authority, route, version, locale and Vary dimensions; the existing RedisCache adapter supplies shared storage. Sensitive traffic never uses public caching, and compression must respect route classification and response metadata. Bounded multipart is memory-backed; raw streamed upload uses private temporary quarantine, signature inspection, an injected scanner, and host-owned durable storage and compensation. Download metadata and stream opening remain authorized host functions. MW10 transports audit intent and outcome without replacing domain audit receipts, reuses Observability metric instruments, and separates health/dependency status from per-process draining. See [MW09–MW10 runbook](./MW09-MW10-CLOSURE.md) for limits and fault exercises.


MW11 rolls generic request plumbing into active Podium, Martin, Siza/K12 and ecommerce entry points without replacing their authoritative authentication, routing, audit or persistence. MW12 adds opt-in typed profiles, a distinct Fetch-native subpath and bounded SSE transport used by SDK realtime. The Testing Node-only HTTP fixture subpath supplies real loopback contract and fault/load exercises. See [MW11–MW12 closure](./MW11-MW12-CLOSURE.md).
