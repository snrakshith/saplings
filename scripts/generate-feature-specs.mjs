/** Generates feature dossiers from curated acceptance backlog + actual inventories and TS declarations. */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const root = 'docs/features',
  version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const text = (p) => fs.readFileSync(p, 'utf8');
const table = (p) =>
  Object.fromEntries(
    text(p)
      .trim()
      .split('\n')
      .map((x) => {
        const [id, ...rest] = x.split('|');
        return [id, rest];
      }),
  );
const tasks = table('scripts/spec-data/saas-tasks.txt'),
  scanTasks = table('scripts/spec-data/scanner-tasks.txt'),
  qualityTasks = table('scripts/spec-data/quality-tasks.txt');
const saas = read('docs/technical-specifications/saas-evaluation.json'),
  scans = read('docs/technical-specifications/scanner-evaluation.json'),
  quality = read('docs/quality/suite-parity.json');
const packages = fs.readdirSync('packages').filter((name) => fs.existsSync(`packages/${name}/package.json`)).sort().map((name) => {
  const source = `packages/${name}`;
  const manifest = read(`${source}/package.json`);
  return { package: manifest.name, version: manifest.version, dependencies: manifest.dependencies ?? {}, peerDependencies: manifest.peerDependencies ?? {}, source };
});
const priorManifestPath = `${root}/manifest.json`;
const previous = new Map((fs.existsSync(priorManifestPath) ? read(priorManifestPath).features : []).map((record) => [record.directory, record]));
const pendingWrites = new Map();
const write = (p, s) => {
  if (pendingWrites.has(p)) throw Error('Duplicate generated output ' + p);
  pendingWrites.set(p, s.trimEnd() + '\n');
};
const slug = (s) =>
  s
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
const inventory = [];
const domain = {
  identity: [
    'Account owner / identity administrator',
    'Treat all credential/token input as sensitive; no token or password in logs; verify identity, actor, tenant and least-privilege permissions before action.',
    'Account/session state and credential hashes must be tenant scoped; unique constraints, atomic credential changes and revocation propagation across replicas.',
    'Identity engineer',
    'Authentication success/failure by reason, challenge expiry, lockout and session revocation lag; no email/token in metric labels.',
  ],
  tenancy: [
    'Tenant administrator / resource owner',
    'Verified tenant context and explicit parent/resource permissions; never trust tenant identifiers from arbitrary headers.',
    'Tenant-scoped transaction, RLS and parent/unique constraints; explicit lifecycle/cascade semantics and cache partitioning.',
    'Backend / data engineer',
    'Cross-tenant denials, policy failures, transaction conflicts and tenant provisioning/offboarding age.',
  ],
  billing: [
    'Billing administrator / finance operator',
    'Verified server-calculated prices; billing authorization, currency and captured-payment ownership; no card data or checkout secrets in logs.',
    'Integer minor units, stable business keys, immutable finance ledger/transaction boundaries and provider reconciliation; external effects outside DB transactions.',
    'Billing / finance engineer',
    'Duplicate charges, mismatch, pending operation age, refund reservation, settlement delta and reconciliation failures.',
  ],
  security: [
    'Security administrator / compliance operator',
    'Restrict configuration and evidence to authorized operators; redact secrets/PII; audit changes and keep policy fail closed.',
    'Versioned policy and source-bound evidence; immutable audit where required; bounded retention and legal hold coordination.',
    'Security / governance engineer',
    'Denials, error classifications, coverage/skip rate, stale evidence and alert delivery latency.',
  ],
  notifications: [
    'Application operator / recipient',
    'Validate recipient ownership and purpose consent; redact recipient and message content; enforce channel opt-out.',
    'Durable delivery intent, unique delivery ID, retries/DLQ and provider-specific callback idempotency.',
    'Integration engineer',
    'Delivery/queue latency, bounce, suppression, retry count and provider error rate.',
  ],
  storage: [
    'Document owner / data operator',
    'Object/row ACL and tenant prefixes; validate sizes and types, redact private metadata; no public access by default.',
    'Durable version/checksum, bounded streaming, atomic metadata/state transitions and external storage lifecycle reconciliation.',
    'Storage / database engineer',
    'Storage failures, transfer sizes, restore integrity, rejected uploads and retention lag.',
  ],
  analytics: [
    'Product analyst / authorized viewer',
    'Consent and tenant/subject authorization; pseudonymize or redact PII; enforce report limits.',
    'Versioned event schema, dedup keys, time-window semantics and reproducible query snapshots; bounded indexing and aggregation.',
    'Analytics engineer',
    'Ingestion lag, duplicate/rejected event rate, query duration and aggregation discrepancies.',
  ],
  workflows: [
    'Workflow operator / scoped worker identity',
    'Authorize workflow type and target, least-privileged worker identity; never execute user-supplied code; validate payload.',
    'Durable lease/attempt/checkpoint, atomic state/outbox, stable idempotency keys and explicit compensation for external effects.',
    'Workflow engineer',
    'Queue lag, expired leases, retry/DLQ count, workflow age and duplicate effects.',
  ],
  developer: [
    'API developer / service owner',
    'Authorize each route and action, validate schema, redact errors; enforce tenant and client scope.',
    'Versioned typed contract, bounded request/response handling, idempotency and observability where applicable.',
    'SDK / API engineer',
    'Contract failures, request duration, rate-limit rejection, invalid DTOs and trace correlation.',
  ],
  configuration: [
    'Application / tenant administrator',
    'Restrict config changes and isolate tenant settings; validate allowlists, never expose secret values.',
    'Schema and revision version, atomic updates, audit and rollback; distributed cache invalidation.',
    'Platform engineer',
    'Config validation failures, drift, cache propagation delay and revision conflicts.',
  ],
  operations: [
    'SRE / platform operator',
    'Scoped service accounts, approved environment and explicit authorization for destructive operations; redact secrets.',
    'Bounded deadlines and retries, durable operation state and reconciled external effects; rollback and recovery runbooks.',
    'SRE / platform engineer',
    'Operation duration/errors, dependency readiness, saturation, alert delivery and recovery time.',
  ],
  business: [
    'Resource owner / authorized collaborator',
    'Row and field authorization, verified tenant and actor, input sanitization and least privilege.',
    'Domain constraints, parent references, explicit state machine and immutable audit; stable pagination and concurrency protection.',
    'Application engineer',
    'Authorization denial, validation failure, conflict rate and state-transition latency.',
  ],
};
const relativeSource = (file) => file;
const registry = 'packages/sdk/src/capabilities/registry.ts';
const lines = text(registry).split('\n');
function binding(id) {
  const n = Number(id.slice(-3));
  const re = new RegExp(
    `\\b(?:bind|crud|resource|provider)\\(\\s*${n}\\s*[,)]|\\b(?:bind|provider)\\(\\s*\\[[^\\]]*\\b${n}\\b[^\\]]*\\]\\s*,|\\[${n},\\s*['\"]`,
  );
  const idx = lines.findIndex((l) => re.test(l));
  if (idx < 0)
    return {
      location: registry,
      excerpt:
        'See the registry binding and generated action manifest; operation is assigned by shared registration code.',
    };
  const line = lines[idx];
  const match = re.exec(line);
  return {
    location: `${registry}:${idx + 1}`,
    excerpt:
      line.slice(Math.max(0, match.index - 35), Math.min(line.length, match.index + 1150)).trim() +
      (line.length > match.index + 1150 ? ' …' : ''),
  };
}
const fence = (s, lang = 'typescript') =>
  '```' + lang + '\n' + s.replaceAll('```', '` ` `') + '\n```';
function dossier(d) {
  const dir = `${root}/${d.group}/${d.id}`;
  if (inventory.some((x) => x.directory === dir)) throw Error('Duplicate dossier ' + dir);
  const previousAcceptance = previous.get(dir)?.acceptance;
  if (previousAcceptance && previousAcceptance !== d.acceptance) {
    d.acceptance = previousAcceptance.includes(d.acceptance) ? previousAcceptance : `${d.acceptance} Prior acceptance retained: ${previousAcceptance}`;
  }
  for (const source of d.sources) {
    if (!fs.existsSync(source.replace(/:\d+$/, ''))) throw Error('Missing source ' + source);
  }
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
}
for (const f of saas) {
  const task = tasks[f.id.slice(-3)];
  if (!task) throw Error('Missing SaaS task ' + f.id);
  const [requirement, acceptance] = task;
  const [actor, security, flow, owner, metrics] = domain[f.module];
  const b = binding(f.id);
  const actions = f.registeredActions.join(', ');
  const payments = ['SAAS-042', 'SAAS-047', 'SAAS-050'].includes(f.id);
  const refs = [b.location, ...new Set(f.relatedSources ?? [])];
  if (payments)
    refs.push(
      'packages/sdk/src/payments/cashfree.ts',
      'packages/sdk/src/integrations/integrations.ts',
    );
  dossier({
    group: 'saas',
    id: f.id,
    name: f.name,
    actor,
    purpose: `Provide ${f.name.toLowerCase()} as a reusable ${f.category.toLowerCase()} capability for SaaS applications.`,
    behavior: `Registered actions: **${actions}**. ${f.limitations}. The target product contract requires the feature-specific acceptance tests below.`,
    requirement,
    acceptance,
    limit: f.limitations,
    status: `${f.kind} reference mapping; per-feature production proof not established`,
    sources: refs,
    contract: `Typed registry call: \`sapling.invokeCapability(ctx, '${f.id}', '${f.registeredActions[0]}', input)\`. All registered actions: ${actions}. Context: \`ActorContext\`; generic payload: \`JsonRecord\`; result currently \`unknown\` through the generic registry. Require \`capabilities:${f.id}:<action>\` permission plus service/domain checks.\n\nCurrent binding excerpt (may include adjacent registrations):\n${fence(b.excerpt)}${payments ? '\n\nSee direct typed `sapling.payments` APIs and `CASHFREE_PAYMENTS.md` for exact payment contracts.' : ''}`,
    deps: `${f.providerPath || 'SDK reference path'}; ${f.kind === 'local' ? 'transactional/persistent infrastructure where state is written' : f.kind === 'hybrid' ? 'configure provider, worker or application policy as applicable' : 'must configure a real capability adapter; provider registration is not execution'}.`,
    flow,
    security,
    metrics,
    owner,
  });
}
const scSource = 'packages/security/src/scanner.ts',
  scLines = text(scSource).split('\n');
for (const f of scans) {
  const [subject, requirement] = scanTasks[f.id.slice(-2)];
  const checks = scLines.flatMap((line, i) =>
    line.includes(`scannerId:'${f.id}'`) ? [{ i: i + 1, line: line.trim() }] : [],
  );
  dossier({
    group: 'scanner',
    id: f.id,
    name: f.name,
    actor: 'Security engineer / authorized application owner',
    purpose: `Detect and review ${subject} risk or quality indicators on approved application assets.`,
    behavior: `Current execution classification: ${f.execution}. Report findings with check ID, severity, evidence and remediation, and keep failed/skipped categories distinct.`,
    requirement,
    acceptance: `Seed one vulnerable/misconfigured ${subject} fixture and one compliant negative control; verify rule/report accuracy, severity, safe bounded execution, explicit unavailable/failed state, source hash and reviewed triage. Run configured engine against authorized fixture; assess misses and false positives.`,
    limit: `${f.limitations} ${f.execution.includes('static') ? 'Static pattern hits are review candidates, not exploit proof.' : ''} ${f.execution.includes('configured') ? 'Requires configured external data/target.' : ''}`,
    status: `${f.status}; ${f.execution}; independent efficacy pending`,
    sources: [
      ...checks.map((c) => `${scSource}:${c.i}`),
      scSource,
      'packages/security/src/report-adapters.ts',
      'packages/security/src/evidence-adapters.ts',
      'packages/security/src/triage.ts',
    ],
    contract: `\`runScan({ enabledScannerIds: ['${f.id}'], root, ...approvedOptions })\`; collect executed, skipped and failed scanner IDs and findings.\n\nCurrent source rules (${checks.length} matching declarations):\n${checks.length ? fence(checks.map((c) => c.line).join('\n')) : 'No matching static rule declaration; inspect passive/DNS/IOC/report path in source.'}`,
    deps: `Scan root, approved host allowlist, configured DNS/IOC feed or external report engine as applicable; current mode: ${f.execution}.`,
    flow: 'Bound file count/size, elapsed time, output and external host scope; preserve original source-bound findings and expiring review decisions. Do not treat import or skipped coverage as a pass.',
    security:
      'Read-only approved scope, no exploitation of third-party assets, redacted evidence, verified report digest and strict path/host validation.',
    metrics:
      'Executed/failed/skipped count, rule fixture recall/precision, severity distribution, scan duration and triage age.',
    owner: 'Security engineer',
  });
}
for (const q of quality) {
  const [scope, name] = q.suite.split(':');
  const requirement = qualityTasks[q.suite][0];
  const b = scope === 'backend';
  const source = b
    ? ['performance'].includes(name)
      ? 'benchmark.ts'
      : ['load', 'stress', 'spike', 'soak'].includes(name)
        ? 'k6.ts'
        : ['resilience'].includes(name)
          ? 'toxiproxy.ts'
          : [
                'scalability',
                'recovery',
                'chaos',
                'disaster-recovery',
                'kubernetes',
                'profiling',
              ].includes(name)
            ? 'kubernetes.ts'
            : 'http-suites.ts'
    : name === 'bundle'
      ? 'bundle.ts'
      : 'browser.ts';
  dossier({
    group: 'quality',
    id: q.suite.replace(':', '-'),
    name: `${scope} ${name}`,
    actor: 'Quality engineer / application owner',
    purpose: `Measure ${name} behavior of the ${scope} application against approved acceptance thresholds.`,
    behavior: `Engine: ${q.source}; run this suite independently or through a configured full-stack quality profile; record explicit pass/fail/skipped.`,
    requirement,
    acceptance:
      requirement +
      ' Capture raw engine artifact, thresholds, environment and source revision; fail on missing evidence, unexpected skip or threshold violation.',
    limit: `Original source ${q.sourceParity}; live validation ${q.liveValidation}. See original IMPLEMENTATION_MATRIX.md for current assertion coverage.`,
    status: 'Suite registered; engine-specific production validation incomplete',
    sources: [
      `packages/${scope}-quality/src/${b ? 'index.ts' : 'register.ts'}`,
      `packages/${scope}-quality/src/${source}`,
      'packages/quality-core/src',
      'docs/quality/IMPLEMENTATION_MATRIX.md',
    ],
    contract: `\`pnpm run quality -- run --scope ${scope}\` with a profile selecting \`${q.suite}\`. Inspect the suite runner and QualityConfig contracts for targets and thresholds.`,
    deps: `${q.source}; reviewed quality profile, approved target, fixture data, engine version and test account where needed.`,
    flow: 'Execute a bounded run, collect structured results and artifacts, compare to approved thresholds; always clean up browser/process/toxic/chaos resources; report skipped or failed runs explicitly.',
    security:
      'Allowlisted isolated targets, no destructive tests without explicit non-production approval, least-privilege fixture credentials, redact traces/screenshots.',
    metrics:
      'Suite duration, pass/fail/skip, engine-specific measurements and threshold/baseline drift.',
    owner: 'Quality engineer / SRE',
  });
}
// Defender inventory covers each built-in signal and each cross-cutting control, not only SAAS-052.
const defender = 'packages/security/src/defender.ts',
  policy = 'packages/security/src/policy.ts';
const controlTasks = {
  'nosql-probe':
    'Validate query DTO operators and prevent operator injection at data layer; test safe filters and malicious operator fixtures.',
  'metadata-probe':
    'Enforce outbound allowlist and private/metadata address rejection on URL fetchers; detect redirect/DNS rebinding in isolated fixtures.',
  'prototype-pollution':
    'Reject unsafe recursive object keys at parsing/merge boundaries; test nested keys, arrays and normal object input.',
  'path-traversal':
    'Canonicalize paths before authorization and reject escape from allowed roots; test encoded traversal and safe relative paths.',
  'sensitive-path-probe':
    'Exclude secrets/debug routes from exposed deployment and verify intentional admin routes require authorization.',
  'sql-probe':
    'Use bound parameters, validate DTO and tune signal thresholds; test legitimate search text and injection indicator.',
  'script-probe':
    'Encode untrusted content, enforce CSP and sanitize approved rich text; test benign HTML and script indicators.',
  'prompt-probe':
    'Apply only to configured AI routes, isolate tools/data and validate output; heuristic is not prompt-injection prevention.',
  'scanner-agent':
    'Combine signals rather than treating user-agent as identity; test spoofed and legitimate automated clients.',
  'rate-exceeded':
    'Use trusted IP and authenticated actor/tenant distributed budgets; test concurrent replicas, reset and outage.',
  'custom-rule-error':
    'Version custom rules, validate result/weight, set fail-closed policy for mandatory checks and emit redacted errors.',
  'ip-denied':
    'Use trusted proxy resolution and CIDR/IPv6 policy; test precedence and spoofed forwarding headers.',
  'ip-not-allowed':
    'Define scoped allowlists, trusted proxy and break-glass access; test IPv4/IPv6 and denied identities.',
  'tls-required':
    'Verify real TLS termination and trusted proxy, HSTS and upstream TLS; reject spoofed scheme.',
  'body-length':
    'Enforce actual streamed and decompressed body limits before parsing, not only Content-Length.',
  'duplicate-header':
    'Reject ambiguous singleton headers at edge and app; test Node/proxy normalization and repeated headers.',
  'ambiguous-framing':
    'Enforce edge and app HTTP framing policy; test conflicting length/transfer headers in isolated harness.',
  'cors-origin':
    'Validate exact origins, preflight and credentials, including Vary; test denied and allowed origin.',
  csrf: 'Use per-session token verifier and trusted origin for unsafe cookie requests; test replay, session rotation and bearer-only route.',
  headers:
    'Set CSP/HSTS and appropriate header policies; prevent unsafe overrides, test actual error and redirect responses.',
  preflight:
    'Apply pre-auth controls before body parsing; ensure header and IP checks cannot be bypassed by malformed payload.',
  'risk-scoring':
    'Tune weights per route and define false-positive/negative budgets; test threshold boundaries and combined signals.',
  'threat-events':
    'Persist structured redacted events and source/tenant context; monitor failure and bounded retention.',
  'incident-alerts':
    'Use distributed alert cooldown, durable routing, escalation and acknowledgement; test sink outage and duplicate alert.',
  'rate-state':
    'Use persistent Valkey/Postgres rate state with atomic windows and expiry; verify fail-closed and multi-replica behavior.',
  'edge-protection':
    'Integrate approved WAF/DDoS gateway and trust forwarded identity only through controlled proxy; validate staging load and edge rules.',
  'session-context':
    'Resolve verified actor/tenant context before authorization; enforce session revocation and prevent header spoofing.',
};
for (const [id, requirement] of Object.entries(controlTasks)) {
  const line = [...text(defender).split('\n'), ...text(policy).split('\n')].find((l) =>
    l.includes(`'${id}'`),
  );
  const evidence = line?.trim().slice(0, 1200);
  dossier({
    group: 'defender',
    id: `DEF-${id}`,
    name: id.replaceAll('-', ' '),
    actor: 'Security / platform operator',
    purpose: `Provide runtime control for ${id.replaceAll('-', ' ')} in authorized SaaS HTTP traffic.`,
    behavior: `Use configured defender signal or policy path; score/decision and event/alert behavior depend on configuration. ${evidence ? 'The current implementation contains the matching signal/control.' : 'This is a cross-cutting control or integration target, not a standalone signal.'}`,
    requirement,
    acceptance:
      requirement +
      ' Verify allow/monitor/block or configured outcome, redacted event, correct tenant and response status; test safe normal traffic and dependency failures.',
    limit:
      'Bounded runtime heuristics and policy checks do not replace secure application code or edge protection. External WAF/DDoS, route-specific policy and independent validation remain required.',
    status: evidence
      ? 'Current control path present; effectiveness not certified'
      : 'Cross-cutting integration / policy; production closure pending',
    sources: [
      defender,
      policy,
      'packages/sdk/src/index.ts',
      'packages/sdk/src/security/security-state.ts',
    ],
    contract: `\`security.defender\` in sapling.config.ts; \`Defender.assess\`, \`Defender.preflight\`, and middleware. ${evidence ? fence(evidence) : 'Inspect source and runtime security specification for exact configuration.'}`,
    deps: 'Verified request context, trusted proxy policy, shared rate-state and configured alert sink where applicable.',
    flow: 'Preflight -> verified tenant context -> bounded assessment -> configured decision -> durable/redacted evidence and response; enforce failure policy and avoid unbounded per-client state.',
    security:
      'Default deny where authorization is required, no untrusted tenant/IP claims, no sensitive request body in logs, independent review of false-positive and bypass risk.',
    metrics:
      'Blocked/monitored/allowed counts, decision latency, signal precision, rate-state errors and incident delivery.',
    owner: 'Security / platform engineer',
  });
}
// Public declaration dossiers for foundations and adapter packages. AST-based extraction gives actual source and type signatures.
// Historical aliases remain stable dossier IDs, not standalone package names.
const groups = [
  { alias: 'utils', group: 'utilities', package: 'uikit', directory: 'packages/uikit/src/utils', exclude: ['image.ts', 'graphql.ts'] },
  { alias: 'hooks', group: 'react-hooks', package: 'uikit', directory: 'packages/uikit/src/hooks' },
  { alias: 'validations', group: 'validation-native', package: 'uikit', directory: 'packages/uikit/src/validation', files: ['native.ts'], legacyFile: 'index' },
  { alias: 'realtime', group: 'realtime', package: 'sdk', directory: 'packages/sdk/src/realtime' },
  { alias: 'adapter-app', group: 'providers', package: 'uikit', directory: 'packages/uikit/src/utils', files: ['image.ts', 'graphql.ts'], legacyFile: 'index', symbols: ['SharpTransformer', 'graphqlExecutor'] },
  ...Object.entries({ middleware: 'middleware', 'quality-browser-runtime': 'instrumentation', 'quality-node-diagnostics': 'instrumentation', adapters: 'providers', harbor: 'harbor', kingsman: 'kingsman' }).map(([pkg, group]) => ({ alias: pkg, group, package: pkg, directory: `packages/${pkg}/src` })),
];
const detail = {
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
function declaration(node, sf) {
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node)
  ) {
    if (!node.name) return [];
    const body = ts.isFunctionDeclaration(node) ? node.body : undefined;
    const start = node.getStart(sf);
    let sig = body ? sf.text.slice(start, body.getStart(sf)).trim() : node.getText(sf);
    if (ts.isClassDeclaration(node)) {
      const header = sig.split('{')[0];
      const members = node.members
        .filter((m) => !(m.modifiers ?? []).some((x) => x.kind === ts.SyntaxKind.PrivateKeyword))
        .map((m) => {
          const b = m.body;
          return b ? sf.text.slice(m.getStart(sf), b.getStart(sf)).trim() : m.getText(sf);
        });
      sig = header + '{\n' + members.join('\n') + '\n}';
    }
    return [
      {
        name: node.name.getText(sf),
        signature: sig.slice(0, 3500),
        kind: ts.SyntaxKind[node.kind],
      },
    ];
  }
  if (ts.isVariableStatement(node))
    return node.declarationList.declarations
      .filter((x) => ts.isIdentifier(x.name))
      .map((x) => ({
        name: x.name.getText(sf),
        signature: x.getText(sf).slice(0, 1600),
        kind: 'VariableDeclaration',
      }));
  return [];
}
for (const spec of groups) {
  const { alias: pkg, group, directory, package: ownerPackage } = spec;
  const files = (spec.files ?? fs.readdirSync(directory)).filter((f) => f.endsWith('.ts') && !spec.exclude?.includes(f)).sort();
  for (const file of files) {
    const source = `${directory}/${file}`;
    const sf = ts.createSourceFile(source, text(source), ts.ScriptTarget.Latest, true);
    for (const node of sf.statements) {
      if (!(node.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      for (const d of declaration(node, sf)) {
        const name = d.name;
        if (spec.symbols && !spec.symbols.includes(name)) continue;
        const id = slug(`${pkg}-${spec.legacyFile ?? file.replace(/\.ts$/, '')}-${name}`);
        if (inventory.some((x) => x.directory === `${root}/${group}/${id}`)) continue;
        const signature = sf.statements
          .filter((n) => (n.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
          .flatMap((n) => declaration(n, sf))
          .filter((v) => v.name === name)
          .map((v) => v.signature)
          .join('\n');
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        const c = detail[group];
        const type = ['TypeAliasDeclaration', 'InterfaceDeclaration'].includes(d.kind);
        const req = type
          ? `Validate ${name} contract by compile-time positive and negative type fixtures, compatibility with consumers and declaration emit; ensure it accurately describes runtime constraints.`
          : `${c.requirement} For ${name}, explicitly cover its documented arguments, output, error behavior and boundaries in the source declaration below.`;
        dossier({
          group,
          id,
          name: `${name} (${source.replace(/^packages\//, '').replace(/\.ts$/, '')})`,
          actor: c.actor,
          purpose: `Reusable ${type ? 'type-level contract' : 'public implementation'} declared in ${source}.`,
          behavior: `Use ${name} through its public package entry point. The declaration in the technical specification is the current contract.`,
          requirement: req,
          acceptance: type
            ? `Typecheck valid and invalid uses of ${name}; verify declaration resolution and assignability in an actual consuming package.`
            : `Add a focused fixture for ${name} using its actual declaration, then assert success, edge/error cases and the applicable ${group} acceptance requirements. ${c.requirement}`,
          limit: `Source declaration retained; individual exhaustive production/conformance verification not established. ${group === 'validation-native' ? 'Independent native parser, not upstream Zod API parity.' : ''}`,
          status: type
            ? 'Exported type contract'
            : 'Source implementation exists; dedicated parity proof pending',
          sources: [`${source}:${line}`, `packages/${ownerPackage}/package.json`],
          contract: fence(signature),
          deps: `Use the matching @saplings/${ownerPackage} export/subpath and required peer/optional runtime dependencies from package.json. ${pkg === 'validations' ? 'Native export: @saplings/uikit/validations/native.' : ''}`,
          flow: type
            ? 'Type-only contract: no runtime side effect by itself; verify implementing code observes the declared shape.'
            : c.flow,
          security: c.security,
          metrics: c.metrics,
          owner: c.actor,
        });
      }
    }
  }
}
for (const p of packages) {
  const manifest = read(`${p.source}/package.json`),
    name = p.package;
  const privateWorkspace = manifest.private === true;
  const dep = Object.keys(manifest.dependencies ?? {}).join(', ') || 'none';
  const peer = Object.keys(manifest.peerDependencies ?? {}).join(', ') || 'none';
  dossier({
    group: 'packages',
    id: slug(name),
    name,
    actor: 'SDK/platform maintainer',
    purpose: `Maintain ${name} as ${privateWorkspace ? 'a private workspace' : 'an independently consumable workspace package'} in the unified platform.`,
    behavior: `${privateWorkspace ? 'Private workspace entry points' : 'Package entry points'}: ${Object.keys(manifest.exports ?? { '.': manifest.main }).join(', ')}.${privateWorkspace ? ' This is not a published npm package.' : ''}`,
    requirement:
      'Validate package exports, type declarations, dependency and peer boundaries, runtime/dev separation, clean install and actual consumer example.',
    acceptance: privateWorkspace ? `Build and typecheck ${name} from a clean frozen pnpm install; verify its workspace entry points and consumer integration where applicable. Do not publish this private workspace.` : `Build and pack ${name} from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.`,
    limit:
      'Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.',
    status: privateWorkspace ? 'Private workspace; local build and integration acceptance open' : 'Workspace package retained; full installed-workspace release gate open',
    sources: [`${p.source}/package.json`, `${p.source}/src`],
    contract: fence(
      JSON.stringify(
        {
          name,
          version: manifest.version,
          private: privateWorkspace || undefined,
          exports: manifest.exports,
          dependencies: manifest.dependencies,
          peerDependencies: manifest.peerDependencies,
        },
        null,
        2,
      ).slice(0, 5000),
      'json',
    ),
    deps: `Dependencies: ${dep}. Peer dependencies: ${peer}.`,
    flow: 'Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.',
    security:
      'Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.',
    metrics:
      'Build/typecheck results, package/bundle size, dependency audit, consumer test results.',
    owner: 'Package maintainer',
  });
}
// Additional provider and compatibility surfaces not described by the original catalog alone.
const extras = [
  [
    'providers',
    'cashfree-payment-gateway',
    'Cashfree payment gateway',
    'packages/sdk/src/payments/cashfree.ts',
    'Order creation, checkout session, signed capture and refund polling; INR only.',
    'Complete sandbox checkout and refund state matrix, reconciliation worker and merchant-account binding; add Cashfree subscriptions separately.',
  ],
  [
    'providers',
    'razorpay-payment-gateway',
    'Razorpay payment gateway',
    'packages/sdk/src/integrations/integrations.ts',
    'Existing order/refund adapter and optional signed webhook in root razorpay-webhook.ts.',
    'Verify merchant credentials, signed capture/refund, stable idempotency, ambiguous order/refund recovery and provider-switch migration.',
  ],
  [
    'providers',
    'stripe-payment-gateway',
    'Stripe one-time payment gateway',
    'packages/sdk/src/payments/stripe-payment.ts',
    'PaymentIntent checkout, read-based capture and refund creation; recurring and tokenized methods separate.',
    'Add one-time webhook, refund polling and ambiguous intent/refund recovery; validate Stripe sandbox and account mapping.',
  ],
  [
    'providers',
    'stripe-recurring-gateway',
    'Stripe recurring gateway',
    'packages/sdk/src/billing/stripe-recurring.ts',
    'Mandate lookup, recurring intent recovery and webhook wake-up.',
    'Validate real mandate consent, off-session charge, requires-action recovery and settlement; avoid duplicate invoice payment.',
  ],
  [
    'validation-compat',
    'zod-compat',
    'Upstream Zod compatibility',
    'packages/uikit/package.json',
    'Pinned upstream entry points (v3/v4/Mini/Core/locales); native parser preserved.',
    'Install pinned dependency and verify every exported entry point, runtime identity, TS inference and locale imports with conformance suite.',
  ],
  [
    'realtime',
    'sse-transport',
    'SSE connection lifecycle',
    'packages/sdk/src/realtime/index.ts',
    'Native server-sent events, reconnect cursor and bounded connection admission.',
    'Test proxy buffering, reconnect, authorization/revocation, expired cursor and multireplica durability.',
  ],
];
for (const [group, id, name, source, behavior, requirement] of extras) {
  const c = detail[group] ?? detail['validation-native'];
  dossier({
    group,
    id,
    name,
    actor: c.actor,
    purpose: name,
    behavior,
    requirement,
    acceptance:
      requirement + ' Record real provider or runtime evidence and failure/recovery behavior.',
    limit:
      'Implemented integration path; live verification and remaining feature-specific engineering open.',
    status: 'Reference code present; not production validated',
    sources: [source],
    contract: `See ${source} and package exports. ${behavior}`,
    deps: 'Configure provider credentials or relevant installed dependency/approved test environment.',
    flow: c.flow,
    security: c.security,
    metrics: c.metrics,
    owner: c.actor,
  });
}
const counts = inventory.reduce((a, r) => ((a[r.group] = (a[r.group] ?? 0) + 1), a), {});
if (counts.saas !== 182 || counts.scanner !== 41 || counts.quality !== 32 || counts.packages !== packages.length)
  throw Error('Required inventory mismatch');
const currentDirectories = new Set(inventory.map((record) => record.directory));
const missingPrior = [...previous.keys()].filter((directory) => !currentDirectories.has(directory));
if (missingPrior.length) throw Error('Existing dossier IDs require explicit reconciliation before regeneration:\n' + missingPrior.join('\n'));
write('docs/technical-specifications/package-inventory.json', JSON.stringify(packages, null, 2));
write(
  `${root}/manifest.json`,
  JSON.stringify(
    {
      version,
      counts,
      total: inventory.length,
      documents: inventory.length * 3,
      features: inventory,
    },
    null,
    2,
  ),
);
let index = `# Feature specifications and engineering backlog — ${version}\n\nEach dossier has three files: product specification, technical specification and detailed gaps/improvements. Scope: all catalog IDs, all scanner categories, quality suites, defender signals/controls, package-level contracts and public foundation/adapter declarations. A generated dossier is not implementation completion. Review owner, acceptance and source references before closing a task.\n\n**${inventory.length} dossiers / ${inventory.length * 3} feature documents.**\n\n[Retired standalone package dossiers](../evidence/retired-package-dossiers/README.md) preserve original package-level requirements and historical records.\n\n`;
for (const [group, count] of Object.entries(counts)) {
  index += `## ${group} (${count})\n\n| ID / name | Product | Technical | Gaps |\n|---|---|---|---|\n`;
  for (const d of inventory.filter((x) => x.group === group)) {
    const r = d.directory.replace(root + '/', '');
    index += `| ${d.id} — ${d.name.replaceAll('|', '\\|')} | [Product](${r}/PRODUCT_SPECIFICATION.md) | [Technical](${r}/TECHNICAL_SPECIFICATION.md) | [Gaps](${r}/GAPS_AND_IMPROVEMENTS.md) |\n`;
  }
  index += '\n';
}
write(`${root}/README.md`, index);
// Complete source and stable-ID preflight before changing any generated files.
for (const [file, content] of pendingWrites) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
console.log(
  JSON.stringify(
    { version, total: inventory.length, documents: inventory.length * 3, counts },
    null,
    2,
  ),
);

if (version === '0.13.0' || version === '0.12.0') await import('./release/saas-gap-audit.mjs');
