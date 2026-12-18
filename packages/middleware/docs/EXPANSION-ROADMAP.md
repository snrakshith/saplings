# Middleware expansion tracker

Baseline: main at 6ef5300967f35cb6d8b1b6b19c5cac6963d9c074. The roadmap preserves the existing middleware package and expands through twelve batches. See [MW01 closure evidence](./MW01-CLOSURE.md), [MW02–MW03 closure evidence](./MW02-MW03-CLOSURE.md), and [MW04 closure evidence](./MW04-CLOSURE.md).

## Delivery backlog — 12 batches / 60 independently verifiable tasks

MW01–MW12 have implementation in this PR (60/60 tasks, 100% implementation coverage; all 35 P0, 20 P1 and 5 P2). The MW01–MW08 head aadf9d7 passed all five GitHub workflows. MW09–MW10 head b7380bf passed CI, SAP Qualification, documentation and lockfile verification; DevSecOps failed two test upload route admission findings, addressed in MW11–MW12. First MW11–MW12 combined-head audit exposed a transitive IP parser advisory; the rate limiter and parser were aligned with SAP’s patched dependency versions. Fresh combined-head CI/DevSecOps qualification is pending. Implementation is distinct from release and live production qualification; see [MW11–MW12 closure evidence](./MW11-MW12-CLOSURE.md).

| ID | Priority | Status | Task and acceptance criterion |
|---|---|---|---|
| MW01-01 | P0 | Implemented | Inventory exported symbols and active consumers at pinned baseline; record baseline regression matrix & intended wire contracts. |
| MW01-02 | P0 | Implemented | Split index into focused modules and remove internal circular import through root; every baseline feature still builds and passes tests. |
| MW01-03 | P0 | Implemented | Define typed Node request/response and principal/schema/error contracts; strict TS compile with representative consumers. |
| MW01-04 | P0 | Implemented | Implement deterministic composition/profile validation and async error propagation; reject unsafe order/missing required dependencies. |
| MW01-05 | P0 | Implemented | Establish root/selected subpath exports, optional peer policy, npm pack/import tests; fix retired validation example and historical docs pointers. |
| MW02-01 | P0 | Implemented | Create normalized request ID/context bridge for SDK, SAP and ALS metadata; IDs consistent in early failures, success and audit. |
| MW02-02 | P0 | Implemented | Inject bearer, session and service/API-key verifier contracts; verify scheme, bound input, reject ambiguous credentials and outages appropriately. |
| MW02-03 | P0 | Implemented | Resolve tenant from trusted identity, active-tenant callback, reserved namespace rejection, strict tenant/resource match; cross-tenant tests. |
| MW02-04 | P0 | Implemented | Generic role/permission/scope/resource guard factories; delegate policy and data invariants to SDK/host, default-deny. |
| MW02-05 | P0 | Implemented | Harden gateway assertion consumer/route mounting, raw target/bytes and shared nonce; forged identity, replays and verifier outages rejected. |
| MW03-01 | P0 | Implemented | Trusted host/proxy/client IP and framing enforcement; reject ambiguous headers and unsafe forwarded identity. |
| MW03-02 | P0 | Implemented | Bounded raw body capture + JSON/form parsing adapters; chunked, malformed, oversize and encoding tests; no double stream consumption. |
| MW03-03 | P0 | Implemented | Typed validation and safe issue mapping for params/query/body/headers; preserve transforms and validated-only values. |
| MW03-04 | P0 | Implemented | Reusable CORS/CSRF/security headers orchestration via Security; distinguish cookie flows and bearer flows; strict trusted origin tests. |
| MW03-05 | P0 | Implemented | Content negotiation/method/size policy, early no-store for sensitive/error routes; prove rejection before handler. |
| MW04-01 | P0 | Implemented | Define atomic rate-store contract and middleware with anonymous IP/verified principal/tenant/route keys, Retry-After and bounded parameters. |
| MW04-02 | P0 | Implemented | Integrate SDK/adapter shared rate implementation and Mongo or SQLite host-backed contract; concurrent two-instance test; memory local only. |
| MW04-03 | P0 | Implemented | Add request timeout/deadline propagation, client disconnect cancellation; timers and listener cleanup under load. |
| MW04-04 | P0 | Implemented | Add request/tenant concurrency admission, bounded queues and load shedding; release permits exactly once on finish/close/error. |
| MW04-05 | P0 | Implemented | Explicit outage/timeouts policy, fail-closed auth/replay/security budgets, observable limits; no mutation auto-retry. |
| MW05-01 | P0 | Implemented | Canonical request fingerprint with tenant/actor/route binding and strict key/size/operation limits. |
| MW05-02 | P0 | Implemented | State machine for reservations, replay, conflicts, retention, ownership and ambiguous-result reconciliation; no silent pending theft. |
| MW05-03 | P0 | Implemented | Reuse SDK TenantIdempotencyStore via injection; demonstrate two replicas and host transaction/reconciliation, including completion failure. |
| MW05-04 | P0 | Implemented | Generic signed-webhook pipeline using bounded exact bytes, injected provider verifier and atomic replay/deduplication port; reject tampering/stale input. |
| MW05-05 | P0 | Implemented | Wire one SAP signed event and one starter payment callback with domain/provider verification unchanged; duplicate event no duplicate business effect. |
| MW06-01 | P0 | Implemented | Define canonical error/response contract with safe SDK/security/parser/upload error mappings; deliberate consumer wire-shape strategy. |
| MW06-02 | P0 | Implemented | Standard not-found, method-not-allowed and async error terminal handlers; verify headers-sent and disconnect behavior. |
| MW06-03 | P0 | Implemented | Request lifecycle hooks incl. aborted requests; bounded route labels, safe logging and redaction. |
| MW06-04 | P0 | Implemented | Plug existing Observability HTTP instrumentation into pipeline; trace correlation, no double spans or IDs in metric labels. |
| MW06-05 | P0 | Implemented | Build real HTTP contract suite and publish-ready error/response examples; native HTTP and Express 4/5 compatibility. |
| MW07-01 | P0 | Implemented | Confirm SAP npm/pnpm package delivery strategy with lockfiles/build order, don't introduce non-reproducible local paths. |
| MW07-02 | P0 | Implemented | Adopt shared context/error/ingress/rate middleware in SAP preserving API contracts and gateway/public/auth route separation. |
| MW07-03 | P0 | Implemented | Migrate SAP session and resource gates/validation/attachment parsing as appropriate; retain role/tenant repository authority. |
| MW07-04 | P0 | Implemented | Upgrade Podium starter request-policy and SDK composition; handle raw callbacks and mirrored template generation without drift. |
| MW07-05 | P0 | Implemented | Run baseline and pilot end-to-end tests, publish/package smoke, typecheck/build and relevant CI; delete replaced generic duplicates only after parity. |
| MW08-01 | P1 | Implemented | Route-level API version selector/deprecation/sunset headers using Harbor/contract metadata. |
| MW08-02 | P1 | Implemented | Typed cursor/page input and response metadata; delegate data-layer cursor validation and ownership. |
| MW08-03 | P1 | Implemented | SDK entitlements/plan and feature-flag guard adapters; consistent denied/disabled responses without overriding domain checks. |
| MW08-04 | P1 | Implemented | Tenant plan/quota and metering hook ports with atomic authoritative debit delegated to SDK; avoid charging duplicate requests. |
| MW08-05 | P1 | Implemented | Locale/request negotiation and declarative route manifest/OpenAPI metadata; test drift without creating another registry. |
| MW09-01 | P1 | Implemented; CI pending | Public cache namespace, vary and cache-control behavior; isolate routes/authority/version/locale; personalized and tenant-bound default no-store. |
| MW09-02 | P1 | Implemented; CI pending | RedisCache integration, store outage policy and bounded cache keys/TTL/bytes; conditional GET/ETag correctness. |
| MW09-03 | P1 | Implemented; CI pending | Explicit compression policy for safe responses; SSE/stream/sensitive/callback exclusion and missing optional-peer errors. |
| MW09-04 | P1 | Implemented; CI pending | Generic upload policies for single/multi/stream uploads, file sniffing and aggregate/field sizes, cleanup on cancellation. |
| MW09-05 | P1 | Implemented; CI pending | Storage/quarantine/scan hooks and streamed download policy; test real multipart I/O, content mismatch and no orphaned temp data. |
| MW10-01 | P1 | Implemented; CI pending | Audit intent/outcome hook contracts for mutating operations; fail closed where audit required before action, preserve domain audit owner. |
| MW10-02 | P1 | Implemented; CI pending | Reuse Observability metrics/tracing/redaction standards and test low-cardinality route labels and failures. |
| MW10-03 | P1 | Implemented; CI pending | Health/liveness/readiness factories with bounded probe deadlines and safe public summaries. |
| MW10-04 | P1 | Implemented; CI pending | Draining/in-flight admission, readiness false on shutdown, request finish/abort cleanup; host owns server close. |
| MW10-05 | P1 | Implemented; CI pending | Add operational runbook, redacted diagnostics and configurable alert/metric recommendations; provider outage and slow consumer exercises. |
| MW11-01 | P1 | Implemented | Adopt generic middleware in active Podium console; preserve trusted ingress, operator/customer separation, approvals/audit and SQLite state. |
| MW11-02 | P1 | Implemented | Adopt Martin control-plane and service profiles; keep their different origin and auth boundaries; migration tests. |
| MW11-03 | P1 | Implemented | Migrate active Siza domains/K12 generic middleware or document why archive/standalone excluded; preserve application-owned rules. |
| MW11-04 | P1 | Implemented | Assess active standalone Harbor, Kingsmen, Pulse, Kubera, Atlas and ecommerce surfaces; adopt shared generic functions only for justified active code. |
| MW11-05 | P1 | Implemented | Verify all adopted consumer locks, build/test and response contracts; enforce duplicate/retired imports check scoped to active code (exclude historical evidence). |
| MW12-01 | P2 | Implemented | Optional Fetch-style adapter for genuinely needed non-Express runtimes, separate subpath with compatibility tests; no forced framework migration. |
| MW12-02 | P2 | Implemented | SSE/stream lifecycle adapter for long-lived routes; wire SDK realtime transport, no duplicate hub. |
| MW12-03 | P2 | Implemented | Profile presets for public APIs, machine APIs, admin, event ingestion and uploads; CLI/MCP/template scaffolding where justified. |
| MW12-04 | P2 | Implemented | Add reusable middleware contract/fault/load fixtures under Testing/Quality; performance baseline and regression budget chosen from measured results. |
| MW12-05 | P2 | Implemented | Migration and onboarding docs, publish review, release notes, complete evidence tracker and remove unjustified presets/duplicates. |

### Sequencing and workstreams

B01 foundation -> B02/B03 identity & boundary -> B04/B05 reliability and durable ingress, B06 response/telemetry -> B07 real pilots (P0 release gate). B08/B09/B10 can follow pilots with stable contracts; B11 consumer rollout follows those capabilities; B12 only after adoption proves need.

Suggested implementation PRs:
- PR 1: MW01-MW04 (20 P0 tasks). Foundation, boundary, identity and resilience; keep tests and existing consumers green.
- PR 2: MW05-MW06 (10 P0 tasks). Idempotency/webhooks, normalized errors and telemetry.
- PR 3: MW07 (5 P0 tasks). SAP + starter end-to-end, deploy/CI packaging verification. No claim of production readiness until this gate.
- PR 4: MW08-MW10 (15 P1 tasks). API policies, cache/uploads, lifecycle/observability.
- PR 5: MW11-MW12 (10 tasks). Adoption, cleanup, optional expansion. Defer P2 items lacking a real consumer.

These are proposed grouped review units, not required separate partial code increments. Each PR must be complete for its scoped outcomes; may consolidate PRs if cross-package API migration requires atomicity. No backward-compatibility package/shim by default, but published package/API changes need intentional release and coordinated migration.

## 6. Verification and definition of done

- Baseline tests: foundation.test.mjs, integration/foundation-transports.test.mjs, adk-gateway-consumer.test.mjs, adk-runtime-hardening.test.mjs, package architecture/export tests, SAP HTTP and identity suites, gateway integration, starter rate-limit and Podium ingress tests.
- Add unit/fuzz-style table tests for valid/malformed input, strict unknown context, malformed or duplicate credentials, forbidden tenant/resource, expiry, header injection, body byte counting including chunked bodies, safe error mappings.
- Real Node HTTP and Express 4/5 fixtures: request ID/error correlation, preflight, auth/CSRF, body parsing, streaming disconnect, 404, 429, 413, 415/422, no leaks, error propagation.
- Durable contracts: two concurrent app instances sharing store; tenant isolation; atomic limits/nonce/idempotency; outages; ambiguous business commit; expiry; cache namespace isolation. Use real adapter integration in CI when applicable, not only mocked providers.
- End-to-end: SAP health/login/protected and public routes, gateway assertions, attachment upload, signed events; starter raw payment callback, protected API, telemetry; Podium console/browser/customer policies, Martin split origin. Preserve domain-owned authorization.
- Build/typecheck/lint/format per root and standalone project, generated declarations, npm pack + clean install/optional peers, lockfile integrity, cycle/retired import checks. Run appropriate CI/DevSecOps and package tests. No historical test status treated as present verification.
- Measurement: record p50/p95/p99 request latency, errors, rejection reasons, active requests, memory pressure, event-loop lag; benchmark against current main. Set thresholds after measured baseline, not invented production gains.
- Status: Proposed -> In progress -> Implemented (code + relevant passing tests + real consumer where applicable + docs). Verification pending/blocked reported honestly. Counts are tracker tasks, not middleware function count.

