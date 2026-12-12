// Shared deterministic rendering for feature dossiers. No file-system effects.
export const detail = {
  utilities: {
    actor: 'Frontend or backend TypeScript developer',
    security:
      'Preserve runtime separation: browser-safe root, Node-only server subpath. Reject unsafe keys and unbounded inputs; never use generic helpers as an authorization or crypto policy.',
    flow: 'Pure helpers should not mutate inputs unless explicitly documented; stateful/async utilities must bound resources, cancel/clean up, and preserve documented errors.',
    metrics:
      'Boundary/property-test coverage, allocation/time complexity for large inputs, dependency and bundle-size regression.',
    requirement:
      'Define exact behavior at empty/invalid inputs, null/undefined, mutation, overflow, Unicode and large input boundaries as relevant; test TypeScript inference and JS runtime behavior.',
  },
  'react-hooks': {
    actor: 'React frontend developer',
    security:
      'Do not persist credentials in local/session storage; avoid server rendering access to browser globals and clean up subscriptions.',
    flow: 'Verify React Rules of Hooks, dependency freshness, StrictMode mount/unmount, SSR/hydration and cleanup of timers/listeners/requests.',
    metrics:
      'Render count, memory/listener cleanup, stale update/cancellation and React 18/19 compatibility.',
    requirement:
      'Exercise React 18 and 19 real renderer with state changes, unmount, dependency changes and server rendering; assert no stale update or resource leak.',
  },
  'validation-native': {
    actor: 'TypeScript API developer',
    security:
      'Treat untrusted input as bounded; reject unsafe object keys and never confuse validation with authorization; redact sensitive error data.',
    flow: 'Preserve input/output types, parse/safeParse/async semantics and nested issue path; complexity and issue limits; conformance to native contract, not claimed Zod parity.',
    metrics:
      'Validation throughput, error accuracy, type inference and recursion/complexity bounds.',
    requirement:
      'Cover valid, invalid, edge and nested input, error path and transformations; compare native behavior only to its documented contract.',
  },
  realtime: {
    actor: 'Realtime application developer / platform engineer',
    security:
      'Authenticate and authorize channels with server-resolved tenant/user identity; validate replay cursor and enforce quotas; never trust client identity.',
    flow: 'Bound connection state, payload, backlog, ACK window and leases; durable journal/replay, shared fan-out and session revocation; define reconnect and slow-consumer semantics.',
    metrics:
      'Connections, publish/receive lag, replay gaps, ACK backlog, dropped consumers and distributed admission failure.',
    requirement:
      'Test multi-replica delivery and reconnect with real Redis/Valkey and transport, shared quotas, session revocation, slow subscriber and failover.',
  },
  middleware: {
    actor: 'Node/Express developer',
    security:
      'Require verified context for protected routes; enforce correct middleware ordering, bounded parsing and redacted errors; no public cache for authenticated requests.',
    flow: 'Validate input before mutation, forward errors exactly once, handle timeout/cancellation and avoid duplicate responses; distributed idempotency needs durable store.',
    metrics: 'Request latency, rejected input, deadline, error forwarding, memory and concurrency.',
    requirement:
      'Exercise actual Express request lifecycle with valid/invalid requests, malformed input, auth bypass, concurrent execution and cleanup; verify status/headers and next() behavior.',
  },
  instrumentation: {
    actor: 'Observability / quality engineer',
    security:
      'Collect only approved redacted diagnostics; no personal data, tokens, or sensitive heap dumps in public artifacts.',
    flow: 'Bound sampling and resource usage, stop collectors and clear timers; correlate with source and workload.',
    metrics: 'Collector overhead, dropped samples, memory/CPU, trace completeness.',
    requirement:
      'Test real instrumented runtime on representative workload, verify start/stop and expected samples; compare overhead and redaction.',
  },
  providers: {
    actor: 'Integration / platform engineer',
    security:
      'Use least-privilege scoped credentials, trusted tenant mapping and fixed approved endpoints; never log secrets or perform destructive action without approval.',
    flow: 'Use bounded provider I/O, durable operation identity, reconcile ambiguous outcomes, atomic local state and explicit rollback where supported.',
    metrics:
      'Provider latency/error, pending reconciliation age, rate limits, timeout and external-vs-local mismatch.',
    requirement:
      'Execute against approved sandbox/read-only fixture, validate ownership, success/error/timeout, idempotency, response contract and recovery; keep mock evidence separate.',
  },
};
detail.harbor = {
  actor: 'Gateway / infrastructure engineer',
  security:
    'Trust only configured upstreams and verified principals, require TLS and distributed security policy in production; never forward untrusted identity headers.',
  flow: 'Route matching then ordered plugin policy, bounded buffering, stable target choice, safe retries, health/circuit recovery and explicit shutdown.',
  metrics:
    'Route latency/status, upstream error and health, ACL/rate denials, per-tenant connection quota and bypass/false-positive review.',
  requirement:
    'Test declared gateway operation with full and YAML fixtures, prefix/method/host, invalid request/auth, upstream failure and production TLS behavior; run live ingress/Redis fixture.',
};
detail['kingsman'] = {
  actor: 'Realm / identity security engineer',
  security:
    'Verify PKCE, issuer/audience/RS256, anti-replay and least-privileged client grants; never accept untrusted realm/tenant or persist plaintext credentials.',
  flow: 'Realm-scoped atomic credential/session/action/token transactions, stable production RSA and Argon2id provider, rotating refresh and bounded crypto/HTTP execution.',
  metrics:
    'Login errors, MFA required, token/replay/refresh rejection, breached-password checks, session revocation lag and credential events.',
  requirement:
    'Test identity API using full RealmConfig, real Argon2id and stable RS256 signer, token/client/realm isolation, OTP, PKCE and refresh replay; run independent OIDC conformance.',
};

export const fence = (s, lang = 'typescript') =>
  '```' + lang + '\n' + s.replaceAll('```', '` ` `') + '\n```';

export function renderDossier(d, version) {
  const dir = `docs/features/${d.group}/${d.id}`;
  const docs = [];
  const inventory = [];
  const write = (path, content) => docs.push({ path, content: content.trimEnd() + '\n' });
  const head = `# ${d.id} — ${d.name}`;
  const deps =
    d.deps ??
    'No additional provider inferred; verify the application wiring and installed dependencies.';
  write(
    `${dir}/PRODUCT_SPECIFICATION.md`,
    `${head}\n\nRelease: ${version} · Product specification\n\n## Purpose and users\n${d.purpose}\n\n**Primary consumer:** ${d.actor}.\n\n## Functional contract\n${d.behavior}\n\n## Product requirements\n- Expose documented operations only; return an explicit failure rather than silently reporting success when unavailable.\n- ${d.requirement}\n- Preserve existing public API compatibility unless a documented migration is required.\n\n## User journey and outcomes\n1. Consumer configures the feature and prerequisites in the appropriate application/workspace.\n2. Consumer invokes the documented API, suite or control; implementation validates its input and scope.\n3. Success or explicit error is returned; durable or external effects are reconciled where applicable.\n4. Owner reviews evidence and uses the documented recovery path when a prerequisite or operation fails.\n\n## Acceptance\n${d.acceptance}\n\n## Scope and non-goals\n${d.limit}\n\n## Status\n${d.status}. This is a specification for the current and target behavior, not a production certification.\n\n[Technical specification](TECHNICAL_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)`,
  );
  write(
    `${dir}/TECHNICAL_SPECIFICATION.md`,
    `${head}\n\nRelease: ${version} · Technical specification\n\n## Implementation status\n${d.status}. ${d.limit}\n\n## Source of truth\n${d.sources.map((s) => '- `' + s + '`').join('\n')}\n\n## Public contract / current implementation\n${d.contract}\n\n## Configuration and dependencies\n${deps}\n\n## Execution, persistence and consistency\n${d.flow}\n\n## Security boundary\n${d.security}\n\n## Failure and recovery\nValidate before side effects; reject invalid or unauthorized input. ${d.recovery ?? 'Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.'}\n\n## Observability and capacity\n${d.metrics}\n\n## Verification design\n${d.acceptance}\n\n## Deployment and compatibility\nUse pnpm workspace builds and the matching ${version} package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.\n\n[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)`,
  );
  write(
    `${dir}/GAPS_AND_IMPROVEMENTS.md`,
    `${head}\n\nRelease: ${version} · Engineering backlog · **OPEN until evidence proves closure**\n\n## Current limitations\n${d.limit}\n\n## P0 — correctness and security (implementation + verification)\n- [ ] ${d.requirement}\n- [ ] ${d.security}\n- [ ] Exercise the invalid-input, permission/scope and failure branches of the exact public contract; remove any unguarded side-effect path.\n\n## P1 — reliability, data and operational design\n- [ ] ${d.flow}\n- [ ] ${d.recovery ?? 'Implement explicit failure classification, bounded execution and documented safe recovery. For external effects retain the operation identity and reconcile before retrying.'}\n- [ ] ${d.metrics}\n\n## P1 — acceptance tests (do not close with inventory or mock evidence alone)\n- [ ] ${d.acceptance}\n- [ ] Add feature-specific unit and integration fixtures; where applicable include restart, concurrent requests, dependency outage and rollback scenarios. Record expected versus actual outputs and persistent state.\n- [ ] Run against a representative staging environment when browser, DB, broker, external provider or engine behavior is required; retain redacted evidence and reviewed source hash.\n\n## P2 — operability and release\n- [ ] Document exact configuration, permissions, dependencies, recovery and upgrade/rollback steps. ${deps}\n- [ ] Define and approve relevant SLO/limits and alert owner with a representative workload; verify resource ceilings, error rates and recovery before production.\n- [ ] Obtain code owner review and required independent security/operations approval. No feature is approved merely because its ID exists.\n\n**Suggested owner:** ${d.owner}.\n**Exit criteria:** every applicable task accepted, risk exceptions explicitly approved, source-bound evidence attached, and required release gates passed. Distinguish engineering completion from external validation.\n\n[Product specification](PRODUCT_SPECIFICATION.md) · [Technical specification](TECHNICAL_SPECIFICATION.md)`,
  );
  inventory.push({
    group: d.group,
    id: d.id,
    name: d.name,
    directory: dir,
    status: d.status,
    source: d.sources,
    owner: d.owner,
    priority: 'P0/P1',
    acceptance: d.acceptance,
  });
  return { docs, record: inventory[0] };
}
