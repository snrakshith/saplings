# MW07–MW08 — real consumer adoption and API policies

PR #163 extends the implementation backlog by ten items. Release qualification is separate from implementation progress.

| Task | Implementation |
| --- | --- |
| MW07-01 | SAP uses its locked TypeScript compiler to emit middleware JS/declarations from checked-in monorepo sources. npm pre-scripts enforce the build order even after an ignore-scripts install; no local-path dependency or lockfile change. |
| MW07-02 | Shared request context, bounded ingress, local fixed-window rate limits, async handlers and JSON error writing in SAP. Retain the lower-case error/requestId envelope and global/API rate buckets. Vite proxy rewrites Host. |
| MW07-03 | Shared verifier and permission guard; original identity repository still resolves the session, original role check and resource repositories still authorize. Shared raw capture + JSON validation, typed support upload schema; original error code, file validation, transaction and audit retained. |
| MW07-04 | Podium starter composes shared context, existing Observability and Defender/browser security policies. OIDC and raw Cashfree callback still precede general JSON. Native and SAP template sources are byte-identical and pinned against the historical source and prior import-only adaptation. |
| MW07-05 | Focused source-build and HTTP tests, publish smoke and package tests. Full SAP locked Express 4, Mongo/Playwright, generated starter, repository CI/DevSecOps remain qualification gates; no live production deployment asserted. |
| MW08-01 | Route-scoped selector consumes SDK ApiContract version/deprecation/sunset metadata, rejects ambiguous/unknown versions or retired versions. |
| MW08-02 | Bounded cursor/page query syntax, typed PageInput and success response metadata. Cursor ownership, signature, sorting and data-layer validation remain in tenant-scoped repository. |
| MW08-03 | Structural ports for SDK BillingService entitlement/subscription plan and FlagService evaluation, verified actor identity only, stable 403 denial and fail-closed 503 on ambiguous provider failures. |
| MW08-04 | SDK meter/meterSubscription interfaces receive stable scoped event IDs; authoritative transactional quota check and debit/replay are SDK-owned. No middleware retry or in-memory authoritative billing counter. |
| MW08-05 | Bounded weighted Accept-Language, Content-Language/Vary; route declaration projected into existing OpenAPI paths, operation IDs and method/path collision/drift checks, no second registry. |

## SAP delivery and behavior

From the full repository checkout:

```sh
cd sap
npm ci --ignore-scripts --workspaces=false
npm run build:middleware
npm run check
npm run test:mongo
npm run test:browser:real
```

SAP uses NodeNext ESM output under server/app/generated/middleware/dist, built using its own TypeScript lockfile. The old signed-webhook source snapshot is removed. Direct low-level Node execution requires the build first; use npm scripts instead. The source-built and registry generated-template qualification jobs explicitly build the SAP middleware before invoking their direct CLI scripts. The generated directory is ignored, not vendored/published.

SAP is deliberately a loopback-only preview: no untrusted forwarding or caller identity authority, no arbitrary Host, no implicit decompression of caller request bodies. Ordinary JSON is bounded to 256 KiB; authenticated support attachments have a separate 360 KiB transport limit and remain subject to domain file/type/ownership limits. Non-JSON bodies remain unparsed; gateway raw handling is separate. Previously ambiguous or unsupported ingress now receives a sanitized client error. SAP explicitly discards the previously ignored direct x-tenant-id and gateway x-forwarded-for hints after header bounds/singleton validation and before any policy reads them. Direct tenant selection stays session-owned; gateway IP policy stays socket-owned. All other untrusted identity and forwarding headers retain strict rejection. Shared rate policy maintains draft-7 compatibility headers alongside individual headers; specific identity endpoint limiters remain separate. A separate coarse 600/min Express socket limiter runs before ingress to bound malformed requests as well; accepted traffic continues to use the shared 300/min global and 120/min API limits. This also leaves the independently recognized CodeQL rate-limiting boundary in place without suppressing security findings. The global/IP store is bounded memory for this one process; distributed deployment requires durable backing and explicit proxy topology.

## Version and route ownership

Pass the existing SDK ContractRegistry metadata (or Harbor-backed contract projection), not arbitrary request-supplied version records. For route-specific behavior mount the selected version before handling the request. Unknown version returns 406, retired version returns 410, and Deprecation/Sunset are emitted for a declared lifecycle. The caller decides how to dispatch versions. The route declaration's OpenAPI operation is the existing metadata including responses/security; project with routeOpenApiPaths and test the existing generated paths using assertRouteContractParity. It is not a new route registry or router. Locale negotiation is opt-in and does not change the underlying domain data.

## Commercial policy ordering

```ts
import { requireEntitlement, requireFeatureFlag, meterQuota, getMeterReceipt } from '@saplings/middleware/api';

app.post('/exports',
  verifiedSession,
  resourceAuthorization,
  requireEntitlement(sdk.billing, 'export'),
  requireFeatureFlag(sdk.flags, 'exports'),
  // Place only at the explicit billable admission point, after domain checks.
  meterQuota(sdk.billing, { operation: 'exports.create', metric: 'requests', quantity: 1 }),
  idempotentExportHandler,
);
```

SDK uses only a verified actor context including verified permissions; domain/service authority remains authoritative. Subscription policy requires a host-owned subscription resolver; never take a raw client subscription without verifying ownership. The SDK atomically enforces quota and event replay within the tenant, metric and period. The caller must keep operation, metric, period, quantity policy and idempotency key stable across retries. Admission debits can remain even if a later business handler fails: only mount at a deliberate billable admission point; for charge-on-success coordinate business commit and billing at the domain transaction boundary instead. No implicit refund, duplicate side effect prevention or mutation retry is promised. A timeout may leave an already committed debit; retry with the same key and reconcile using the authoritative SDK event receipt.

## Evidence and remaining qualification

- Package API HTTP test covers version selection/retirement, cursor validation/response, weighted locales, route drift, verified guards/denial/outage and concurrent quota admission.
- SDK integration test uses actual ContractRegistry, BillingService and FlagService and checks concurrent debit replay and tenant isolation.
- SAP middleware contract test imports its actual emitted package, verifies the signed receipt, response lifecycle and legacy ingress/parser/rate error contract. Existing SAP HTTP test adds hostile ingress, malformed JSON, prototype key and size assertions.
- Starter accepts same-origin local Vite proxy requests only when the loopback peer, Origin hostname, and exact Host match; cross-origin callers retain the configured allowlist, and durable mode never infers an origin from Host. Starter receipt and source/mirror checks retain exact callback verification and historical provenance; the full generated starter and SAP CI are mandatory before qualification closure.
