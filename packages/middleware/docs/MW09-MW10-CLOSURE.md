# MW09–MW10 closure and operations runbook

The MW01–MW08 baseline head aadf9d7 passed all five GitHub workflows. This batch adds ten implementation tasks; fresh combined-head CI is required. The middleware remains framework-neutral except for the optional Express compression and multipart peers. No new dependencies or lockfile changes.

| Item | Implementation and regression evidence |
| --- | --- |
| MW09-01 | Stable route/deployment namespace, full mounted target, trusted authority, selected version/locale and Vary dimensions; identity/cookie/API-key/gateway checks; no-store by default; shared cache HTTP tests. |
| MW09-02 | Existing Adapters RedisCache instantiated twice over one TTL-aware client contract; bounded key/entry/TTL, store budget, miss on malformed entry, public bypass or closed outage, weak ETag and HEAD/304. Live Redis service qualification is separate. |
| MW09-03 | Optional standard compression, declared allow/exclude route templates and explicit disable marker; response-time exclusions for credentials, SSE, attachments, callbacks/mutations, ranges, cookies and private/no-store/no-transform. |
| MW09-04 | Bounded wire capture before Multer, single/multi file policy with content signatures, aggregate and scalar-field bounds; raw streaming with backpressure, byte counter and bounded inspection. |
| MW09-05 | Private random temporary quarantine, scan before host storage, cancellation/cleanup hooks, authorized attachment streaming with exact-size and no-range policy. Real HTTP multipart, raw stream, mismatch, cancellation and download tests. |
| MW10-01 | Immutable verified audit intent before the action, required fail-closed, once-only HTTP outcome, bounded outcome delivery independent of aborted request, safe delivery failure callback. |
| MW10-02 | Existing Observability HTTP route/trace instrumentation and structural meter adapter for allowlisted policy operation and outcome metrics; provider fault and redaction tests. |
| MW10-03 | Liveness independent of provider outages; readiness with bounded concurrent dependency probes, no overlapping timed-out probe per dependency, safe public status and internal diagnostic snapshot. |
| MW10-04 | Per-process one-way drain, new work rejected with 503/Retry-After, active request count, wait deadline and finish/abort cleanup. Host owns listener close. |
| MW10-05 | This runbook; provider outage, uncooperative health probe, scan failure, slow response and interrupted upload exercises in the package tests. |

## Enable public cache safely

Mount trusted ingress, API version and locale negotiation, route declaration, then the terminal cache on an exclusively anonymous GET/HEAD representation. Example (Redis client supplied by host):

```ts
import { RedisCache } from '@saplings/adapters/cache/redis';
import { cachedPublicJson } from '@saplings/middleware/cache';

const catalog = cachedPublicJson(new RedisCache(redis), {
  namespace: 'production.catalog.schema-v1',
  route: 'catalog.list',
  ttlMs: 30_000,
  maxBytes: 65_536,
  visibility: 'public',
  varyHeaders: ['accept'],
  timeoutMs: 300,
  failureMode: 'bypass',
}, async req => publicCatalog.list(req));
```

Only use public visibility when responses are independent of identity, tenant, undeclared headers, session, experiments and geographic personalization. Configure CDN to bypass credentials and respect Vary, Host, query and Cache-Control; public visibility requires trusted ingress. Server-only mode can use a bounded host variant or private-request classifier. Do not cache protected routes even under separate tenant keys. Credential rejection, errors, unshareable responses and store outage remain no-store. Cache TTL is at most one day and bounded by a selected API version sunset for downstream freshness; version/locale selection must run first. Rotate namespace on schema or authority-policy changes; shared stores are not trusted authorization. Use request deadline and admission around expensive origin reads; no automatic retries or request coalescing guarantee. HEAD uses the same representation as GET. The legacy publicJsonCache still accepts positional arguments, but uses an isolated per-factory namespace to prevent accidental collision; use the explicit stable factory for multiple replicas.

## Upload and download

Mount request context, ingress, admission, deadline and verified authorization before uploading. Small multipart captures bounded wire bytes (including boundaries) and parses once from that buffer using Multer; it is not zero-copy. Budget memory for concurrent requests and use a smaller cap than the hard ceiling. Fields must be flat scalar names; duplicates and nested bracket fields rejected. MIME detection validates signatures or conservative UTF-8, not full format correctness; the injected scanner must check actual content, archives/decompression limits and malware as appropriate. Supply custom sniffing for additional formats. Do not allow SVG/HTML inline delivery. Never derive storage paths from multipart filenames.

```ts
import { uploadMultiple, getUploads, streamUpload } from '@saplings/middleware/upload';

const attachments = await uploadMultiple('files', {
  allowedMimeTypes: ['application/pdf', 'image/png'],
  maxFiles: 4,
  maxBytes: 2 * 1024 * 1024,
  maxTotalBytes: 6 * 1024 * 1024,
  allowedFields: ['label'],
  scan: (file, signal) => scanner.approveBytes(file.buffer, signal),
});
// After attachments succeeds, host persists getUploads(req) inside its authorized domain workflow.

const rawAttachment = streamUpload({
  maxBytes: 64 * 1024 * 1024,
  allowedMimeTypes: ['application/pdf'],
  quarantineDirectory: '/var/lib/application/quarantine',
  bodyTimeoutMs: 60_000,
  scan: (file, signal) => scanner.approveStream(file.open(), signal),
  onCleanupFailure: () => metrics.quarantineCleanupFailed.add(1),
}, (file, req, signal) => storage.storeAuthorized(req, file.open(), signal));
```

Raw upload accepts a single uncompressed body with exact allowed media type; it is not a streaming multipart parser. The temporary directory is private, with randomized names and exclusive file creation. Provision a dedicated quota-limited non-public volume and restrict access to the service account. Scan precedes storage. Do not retain quarantine handles after callbacks; callbacks must respect cancellation; storage must own durable commit/idempotency/compensation. On disconnect, size violation during chunked upload or stream failure, connection may close rather than deliver a JSON error. Declared oversize is rejected before consumption. Local files are removed in finally; process crash or filesystem cleanup failure requires a host-owned stale-file sweeper and alarm. Use a TTL and ownership check before sweeping; never delete another active upload. No claim of atomic external storage and DB transactions.

Download uses an authorized metadata resolver and a stream factory, private no-store/no-transform, attachment filename allowlist, octet-stream/nosniff, exact lengths, deadline and no ranges. After headers, failures close the connection. Host must authorize every request, including HEAD, before opening storage; no redirects to untrusted URLs or user-supplied filesystem paths.

## Audit, health and shutdown

```ts
import { auditMutation, createHealthChecks, createDrainController, createPolicyTelemetry } from '@saplings/middleware/operations';
import { getRequestRoute, instrumentRequest } from '@saplings/middleware';
import { createHttpInstrumentation } from '@saplings/observability';

const drain = createDrainController({ retryAfterSeconds: 5 });
const observe = createPolicyTelemetry(telemetry.meter, [
  'audit.intent', 'audit.outcome', 'cache.read', 'cache.write', 'health.probe',
  'upload.scan', 'upload.store', 'download.resolve',
]);
const health = createHealthChecks({
  isReady: drain.isReady,
  timeoutMs: 500,
  probes: [{ name: 'database', check: signal => db.ping(signal) }],
  onPolicyEvent: observe,
});
app.get('/live', health.liveness);
app.get('/ready', health.readiness);
app.use(drain.admission);
app.use(instrumentRequest(createHttpInstrumentation({ telemetry, route: getRequestRoute })));
const audit = auditMutation(domainAudit, {
  operation: 'attachments.create',
  timeoutMs: 1_000,
  onPolicyEvent: observe,
  onDeliveryFailure: ({ phase }) => auditDeliveryFailures.add(1, {phase}),
});
// mount audit after auth/resource authorization, before storage/mutation
```

Audit intent has a generated event ID, request ID, fixed operation, verified tenant/actor and optional impersonator. Persist intent before resolving. Transport outcome is not proof of business mutation; preserve the domain audit event in the authoritative transaction/outbox. Store outcome idempotently by event ID; reconcile missing outcomes from pending intents after crashes or ambiguous provider timeouts. No retries on ambiguous writes. Missing required intent rejects before dispatch; optional mode must be explicitly permitted by the domain. Outcome delivery failures cannot retroactively undo a committed write; alert and reconcile. Never send audit records with actor/tenant identifiers to metric labels.

Health endpoints should be rate-limited at ingress and bypass ordinary drain admission so liveness remains available and readiness returns 503 during drain. Probes run concurrently with bounded deadlines, optional dependencies appear only in internal diagnostics, and an uncooperative timed-out probe cannot spawn another pending call per instance. A concurrent readiness check during an existing probe fails conservatively for required dependencies. Do not expose diagnostics, stack traces, connection strings or dependency names publicly. Configure orchestrator probe thresholds and timeouts above measured healthy p99 and below its termination grace.

Shutdown ordering: mark drain; stop accepting connections (host server close); wait for in-flight HTTP responses using waitForIdle within the grace budget; cancel/close remaining transports if the grace expires; then close DB/Redis/telemetry after workers and domain-owned background work stop. Drain tracks HTTP lifetime, not arbitrary detached tasks. Admission is local per process, not a distributed gate. Keep readiness false once draining starts.

## Fault drills and alert guidance

| Drill | Expected response / operator action |
| --- | --- |
| Redis read/write outage or slow provider | Explicit public bypass returns origin with no-store, or 503 closed mode; no hidden retries. Alert on cache.read/write error/timeout ratio; monitor origin saturation before allowing bypass. |
| Corrupted cache record / changed schema | Treat as miss; rotate namespace and expire old keys. Never inspect raw cache payloads in logs. |
| Upload MIME mismatch / rejected scan | 415/422, no durable write. Scan provider fault -> 503. Inspect policy counts, not payloads, and verify quarantine empties. |
| Upload stall / disconnected client | Abort bounded stream, release temp resources; trigger cleanup alarm on filesystem failure. Sweep crash leftovers with a TTL and ownership guard. |
| Required audit sink unavailable | 503 prior to business action. Alert on intent/outcome delivery failure and reconcile pending event IDs using domain records. |
| Dependency probe hangs | Readiness 503, liveness 200. One outstanding probe per dependency, no accumulation; recover or restart the provider/instance through host operations. |
| Slow consumer during shutdown | New requests 503/Retry-After, existing HTTP request remains counted until finish/abort; bounded drain wait; host closes residual sockets and waits for domain workers. |

Use existing HTTP route metrics/spans and fixed-label policy counters/histograms. Alert windows and thresholds must be selected against measured traffic and SLOs: cache outage/error rate, provider deadline ratio, scan failure, cleanup failures (any requires investigation), required audit delivery failure, prolonged not-ready, drain grace expiry and active requests relative to capacity. Report only aggregated counts, route templates, configured policy operations, outcome categories and safe IDs in authorized logs; never raw URLs, query parameters, authorization values, uploaded content or provider exception strings. Export diagnostics only inside an authenticated operator surface with its own access rules.

## Qualification

Run package build, declaration tests, focused Vitest suites and offline npm pack; run workspace CI, code scanning, lockfile and generated consumer qualification. The tests use the actual RedisCache adapter with an isolated client double (not a running Redis cluster), actual Observability HTTP implementation with test instruments, Express HTTP/multipart, native streaming and aborts. Real Redis/Valkey, scanner/storage services, deployment load and rollout fault drills remain environment-specific production qualification, not claimed by local tests.

Local evidence for this implementation: 65/65 package tests in 10 suites, including all prior regressions, new real HTTP fault exercises, offline clean-consumer imports/missing-peer checks and actual build/declaration checks. Focused formatting and lint passed. Fresh repository-wide GitHub workflows remain the qualification gate.
