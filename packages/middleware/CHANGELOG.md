# @saplings/middleware

## 0.19.0

### Minor Changes

- 13b02bd: Restructure middleware into focused modules with shared request, schema and error contracts. Add callback composition, explicit phase-checked pipelines, and focused entrypoints while preserving the existing root API and HTTP behavior. Document the optional Express integrations and add package, HTTP and declaration-consumer verification.
- 13b02bd: Add verified request identity and tenant/resource guards, request context, gateway raw-body binding, trusted ingress, bounded parsing, typed validation, browser security policies and HTTP method/media negotiation. Connect SDK verified identity to the middleware ledger. Validation errors retain their 422 envelope but intentionally redact arbitrary schema issue messages and field paths unless explicitly allowlisted.
- 13b02bd: Implement atomic scoped HTTP rate limits using the existing SDK shared rate-state contract, bounded memory rate storage, request deadlines and cancellation, per-tenant/local admission queues, and bounded security/provider calls with fail-closed defaults. Harden trusted proxy IP normalization and body capture cancellation. The existing requestTimeout API now uses the shared deadline implementation.
- 13b02bd: Add canonical owned idempotency reservations, durable recovery, exact-byte signed webhook policies, safe HTTP response and terminal error helpers, request lifecycle instrumentation and route template logging. Existing request logs now use declared route templates instead of raw URL paths; SDK idempotency stores support owned reservation, committed receipt reconciliation and expired completion cleanup. Observability records one HTTP span/metric set per request.
- 13b02bd: Add API version, locale and commercial policy middleware; scoped public JSON caching with ETag and shared RedisCache integration, opt-in compression safety, bounded multipart and streamed quarantine/upload/download, audit intent/outcome, health/readiness, drain admission and bounded policy metrics. Existing single-file upload now verifies content and whole-body bounds; legacy public cache is isolated per factory; explicit stable namespace enables replication. No mandatory runtime dependencies.
- 13b02bd: Roll shared middleware into active consumer boundaries, add opt-in Fetch and SSE adapters and named policy profiles, reuse SDK realtime authority, and provide Node HTTP contract/fault/load fixtures. Close the earlier raw-upload test admission gap and document migration, source provenance and release qualification.

## 0.18.0

### Minor Changes

- 4abba0b: Add shared Redis/Valkey assertion replay protection and fail-closed receiving-service identity middleware.

### Patch Changes

- 4abba0b: Harden resource pagination, event listener lifecycle, cache limits, broker subscriptions and cancelled test requests.

## 0.17.2

### Patch Changes

- 886be53: Publish onboarding guides, API summaries, and examples in each npm package.
  
  Use the single sapling executable for catalog, scan, doctor, and quality commands. Install @saplings/cli and replace sapling-quality with sapling quality. Replace sapling-quality-legacy with sapling quality legacy.

## 0.17.1

### Patch Changes

- cf8fe00: Prepare the reusable Sapling packages for their first release under the `@saplings` npm scope. Include package license notices and publish installable tarballs with resolved internal dependencies.
