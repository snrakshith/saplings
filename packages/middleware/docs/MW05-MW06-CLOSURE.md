# MW05–MW06 — idempotency, signed ingress, responses and observability

Scope: ten P0 implementation items in PR #163; full CI and the production deployment gate are separate from implementation.

| Task | Implementation and verification |
| --- | --- |
| MW05-01 | Canonical bounded JSON (sorted fields, array order preserved; finite data only), exact original request-target binding, mutation method/key/operation/identity limits. Native HTTP tests verify replay despite object ordering and rejection on actor, tenant, target, or body changes. |
| MW05-02 | Owned transactional reservation, replay, conflict/pending, bounded completed retention, explicit atomic completed cleanup and receipt-based reconciliation; never steal pending claims. Wrong-owner, conflicting completion, expired/completed vs pending tests. |
| MW05-03 | Actual SDK TenantIdempotencyStore + SQLiteStore on two separate connections, two HTTP servers; atomic contention, one business receipt, failed completion returns 503, repeated pending request returns 409, operator reconciles verified committed receipt then receives replay. |
| MW05-04 | Bounded raw-byte capture, singleton signature/timestamp headers, signed-event freshness, injected provider verifier and atomic host receipt port. Native HTTP tests reject stale/tampered/oversized events, verify before dispatch, and reject same-ID/different signed payload. |
| MW05-05 | SAP BusinessEntitlements uses the shared portable verifier and its original Mongo transaction/receipt; starter Cashfree route uses shared raw capture/verification, then the original SDK provider verifier and atomic verified-payment receipt. SAP and actual SDK Cashfree adapter/SQLite fixtures passed, starter integration fixture extended (CI must run the full starter). |
| MW06-01 | Canonical error mapping, safe parser/upload/known SDK codes, unknown error redaction, opt-in success envelope, no-content helper. Existing payload shapes remain unchanged; native and Express tests verify status/body/IDs. |
| MW06-02 | Standard notFound, methodNotAllowed/Allow, terminalErrorHandler and asyncHandler. Headers already sent delegate/close rather than appending JSON; duplicate next/rejection prevented. Real HTTP tests verify 404/405/403 and partial response abortion. |
| MW06-03 | Route declaration, one lifecycle event on finish/close/abort/error, 499 for aborted response, fixed method/route labels and approved request/trace IDs only. No raw URL, headers, body or actor information in generic logs. |
| MW06-04 | Dependency-inverted instrumentRequest + createMiddleware instrumentation option, using Observability HTTP instrumentation with template labels. Observability itself prevents duplicate spans and records finish/close once. The focused actual Observability HTTP leaf integration test passed with trace and request IDs, exact metric labels and a tracer/meter port fixture using the installed OTel API. Full workspace OTel qualification remains CI. |
| MW06-05 | Native HTTP and Express 5 fixture, plus SAP Express 4 CI contract suite compiling actual middleware source in a temporary test-only fixture; package smoke imports, docs and examples. Express 4 execution is a SAP CI gate. |

## Mutations and ambiguous outcomes

Use `durableIdempotentJson` only after verified authentication, authorization and validation. Its host factory must choose the transactional tenant store from verified identity, never a client tenant header. Bind the operation name at route definition; the exact original target (including query ordering) and validated data are fingerprinted, not persisted as raw request data. Avoid volatile credentials in validated headers. The default request/result bound is 64 KiB, cap 1 MiB, retention defaults to 24 hours (1 second–30 days). Reuse after completed expiry is intentional. Legacy `idempotentJson` accepts a trusted host context and old claim port; new code should use the strict owned contract. Existing unexpired legacy records may conflict after fingerprint schema change; non-impersonated keys deliberately retain the old namespace so they cannot silently duplicate an earlier mutation.

```ts
import { durableIdempotentJson, verifiedPrincipal } from '@saplings/middleware';
import { TenantIdempotencyStore } from '@saplings/sdk';

const saveOrder = durableIdempotentJson(
  (req) => new TenantIdempotencyStore(store, verifiedPrincipal(req).tenantId),
  'orders.create',
  async (req, reservation) => {
    // Application-owned transaction: create the order AND its durable receipt,
    // including reservation.key/owner/fingerprint/retentionMs, status and response.
    return orderService.createWithReceipt(req.validated, reservation);
  },
  { timeoutMs: 2000, retentionMs: 86400000 },
);
```

On reservation outage, reject before business mutation. On ambiguous completion or handler error, do not retry or steal. A trusted operator can inspect the reservation and obtain a **proven** business receipt from the same tenant's transactional database, compare owner/fingerprint, then call `reconcile(reservation, result)`; this is not an HTTP endpoint and must not accept caller-supplied results. If no proof exists, investigate manually. `pruneCompleted(key)` atomically deletes only expired completed records; schedule a bounded host sweeper over the tenant collection. Pending reservations stay until explicitly resolved. SQLite is durable single-host evidence, not HA; qualify the actual production Mongo/other shared store and retention schedule in MW07. Memory is for local use only.

## Signed webhook ingress

Mount `signedWebhook` before all JSON/form parsers, with provider-signed timestamp, provider verifier and byte limits. `getVerifiedWebhook(req)` returns a snapshot of verified bytes. `dispatchVerifiedWebhook(event, scope, eventId, atomicPort, work)` requires the host to commit business effect and deduplication receipt atomically in the same transaction or equivalent provider-owned workflow. Do not return success merely because a pending entry exists. No duplicate receipt ledger is introduced around the Cashfree SDK's existing verified-payment receipt (and inbox for refunds/subscriptions). Provider verification is unchanged, including configured signature age, upstream read/reconciliation, and tenant binding. SAP's existing signed inner envelope HMAC and event/revision rules remain authoritative. SAP stays an independent npm project: the dependency-free portable signed-webhook core has a byte-identical checked-in snapshot, guarded by a SAP test; replace with a single package delivery strategy in MW07, not a non-reproducible workspace dependency. Regenerate with `cp packages/middleware/src/reliability/signed-webhook-core.ts sap/server/app/generated/signed-webhook-core.ts` from repository root after editing the source.

## Responses and lifecycle

```ts
import {
  requestContext, requestRoute, requestLifecycle, instrumentRequest,
  getRequestRoute, asyncHandler, sendSuccess, methodNotAllowed, notFound, errorHandler,
} from '@saplings/middleware';
import { createHttpInstrumentation } from '@saplings/observability';

app.use(requestContext());
app.use(instrumentRequest(createHttpInstrumentation({ telemetry, route: getRequestRoute })));
app.use(requestLifecycle({ onComplete: logSafeEvent }));
app.get('/orders/:id', requestRoute('/orders/:id'), asyncHandler(async (_req, res) => {
  sendSuccess(res, { accepted: true });
}));
app.all('/orders/:id', methodNotAllowed('GET'));
app.use(notFound(), errorHandler());
```

Native HTTP consumers use `terminalErrorHandler()` for the terminal callback. Existing raw success JSON is preserved; use `sendSuccess` only when adopting the explicit `{ data, correlationId? }` contract. Errors are `{ error: { code, message, details? }, correlationId }`. Only deliberate host HttpError messages and safe validation details are trusted, not arbitrary SDK/provider/parser/upload text. Keep SAP's `{error, requestId}` and starter's existing `{error: string}` contract while migrating; no forced consumer wire change. Do not pass raw provider messages to HttpError. Existing requestLogger.path now contains only a declared static route template (or unmatched); never interpolate dynamic IDs. Trace and request IDs are log fields only, not metrics attributes. Do not mount another auto-HTTP span provider for the same server.

## Verification boundaries

44/44 targeted local Vitest tests across seven files (including Node HTTP, Express 5, SQLite, actual SDK Cashfree and Observability HTTP leaves, baseline regressions and offline packed package), two SAP test cases passed, middleware type/declaration build and focused lint/format. The SAP contract fixture uses the locally installed Express 5 during local execution; actual Express 4 comes from SAP's independent npm CI install. The full workspace OTel integration, full Cashfree starter contract fixture, actual SAP Mongo replica-set, workspace coverage and DevSecOps require GitHub Actions. No production-provider call, deployment, publish or merge claimed. CI initially found a stale icon asset after main merged UIKit geometry; rename the existing SVG to match the new guide and keep the architecture guard enabled.
