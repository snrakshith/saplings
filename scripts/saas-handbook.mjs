// Consolidated SaaS handbook: deterministic rendering from canonical inventories.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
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
const deltaGroups = {
  identityPlatform: [
    'SAAS-005',
    'SAAS-006',
    'SAAS-007',
    'SAAS-009',
    'SAAS-011',
    'SAAS-013',
    'SAAS-014',
    'SAAS-015',
    'SAAS-018',
  ],
  gateway: [
    'SAAS-052',
    'SAAS-055',
    'SAAS-059',
    'SAAS-060',
    'SAAS-066',
    'SAAS-067',
    'SAAS-131',
    'SAAS-133',
  ],
  export: ['SAAS-061', 'SAAS-064', 'SAAS-089', 'SAAS-090', 'SAAS-099', 'SAAS-129', 'SAAS-130'],
};
const deltaNotes = {
  identityPlatform:
    'The SDK module `@saplings/sdk/kingsman` now has confidential client introspection/revocation, refresh replay session invalidation, constrained client-credentials scopes, MFA replay fencing and remember-me expiry fixes. This does **not** automatically upgrade the old SaaS identity route or complete federation/WebAuthn; integrate and test the realm explicitly (`tests/v015.test.mjs`).',
  gateway:
    'The SDK module `@saplings/sdk/harbor` now has distributed transactional rate/ban store adapters, API-key authentication, optional bot challenge driver and actual verified TLS-proxy ingress checks. This does **not** automatically protect application routes: configure the gateway/plugins, durable storage, upstream scopes and driver integrations (`tests/v015.test.mjs`).',
  export:
    'The direct SDK `exportTenantData` now uses scoped domain policies, explicit collection allowlists, cursor pagination, field projection and a 5,000-row bounded synchronous limit. Production fails closed without policies and a paged store. Other exports and imported resource routes still need their own acceptance tests (`tests/v015.test.mjs`).',
};
const historical = '061b7c0635effd35a70b497969406a517d4423f8';
export const saasDocument = 'docs/features/saas/README.md';
export function featureDocumentCount(total, saasCount) {
  return (total - saasCount) * 3 + 1;
}
export function renderSaas({
  manifest,
  evaluation,
  ownership,
  audit,
  tasks,
  domain,
  deltaGroups,
  deltaNotes,
  historical,
}) {
  const records = manifest.features.filter((x) => x.group === 'saas');
  const by = (rows) => new Map(rows.map((x) => [x.id, x]));
  const fMap = by(evaluation),
    oMap = by(ownership.features),
    aMap = by(audit.results);
  const taskMap = new Map(
    tasks
      .trim()
      .split('\n')
      .map((line) => {
        const [id, requirement, acceptance] = line.split('|');
        return ['SAAS-' + id, [requirement, acceptance]];
      }),
  );
  if (
    records.length !== 182 ||
    new Set(records.map((x) => x.id)).size !== 182 ||
    [fMap, oMap, aMap, taskMap].some((x) => x.size !== 182)
  )
    throw Error('SaaS inventory mismatch');
  const lines = [
    '# SaaS feature handbook',
    '',
    'Release: ' +
      manifest.version +
      ' · 182 stable feature IDs · product, technical design and engineering backlog',
    '',
    'This is the consolidated human-readable feature specification. Inventory, local reference mappings and source audit are not production certification. All open P0/P1/P2 requirements remain applicable; no feature is approved solely because it is cataloged.',
    '',
    '## Contents',
    '',
  ];
  for (const [key] of Object.entries(domain))
    lines.push('- [' + key[0].toUpperCase() + key.slice(1) + '](#' + key + ')');
  lines.push(
    '- [Shared acceptance and release controls](#shared-acceptance-and-release-controls)',
    '- [Historical records](#historical-records)',
    '',
    '## Shared acceptance and release controls',
    '',
    'The following requirements apply separately to every feature; document exceptions explicitly, with owner approval and source-bound evidence.',
    '',
    '### Product and public API',
    '',
    '- Expose documented operations only; fail explicitly when unavailable; preserve existing public API compatibility unless a migration is documented.',
    '- Configure prerequisites, invoke documented operation, validate scope and inputs before side effects, return success or explicit error, reconcile durable/external effects, and review recovery evidence.',
    '- Registry: `sapling.invokeCapability(ctx, featureId, action, input)`; `ActorContext`, `JsonRecord`, generic result `unknown`; require `capabilities:<featureId>:<action>` and domain authorization. For payment collection, refunds and billing webhooks also consult [Cashfree contracts](../../technical-specifications/CASHFREE_PAYMENTS.md).',
    '',
    '### Common P0 / P1 / P2 backlog',
    '',
    '- [ ] P0: Implement the feature-specific requirement below, apply its domain security controls, exercise invalid-input, permission/scope and failure branches, and remove unguarded side effects.',
    '- [ ] P1: Apply domain execution and observability controls; implement explicit failure classification, bounded execution and safe recovery. Preserve operation identity and reconcile ambiguous external effects before retrying.',
    '- [ ] P1: Execute exact feature acceptance, feature-specific unit and integration fixtures including restart, concurrency, outage and rollback where applicable; record expected vs actual outputs and state. Execute representative staging checks with redacted source-bound evidence for real browsers, databases, brokers and providers.',
    '- [ ] P2: Document configuration, permissions, dependencies, recovery, upgrades and rollback; agree SLOs, limits and alert owners, verify ceilings and error rates; obtain code-owner and independent security/operations review.',
    '- [ ] Exit: every applicable task accepted, explicit risk exceptions approved, source-bound evidence attached, required release gates passed. Separate engineering completion from live validation.',
    '',
    'Shared acceptance: disabled features, unauthorized actors, unknown operations and frozen tenants must fail without side effects; configured domain policy must prevent disclosure of unauthorized rows/fields. Schema and policy hooks do not replace application-specific authorization.',
    '',
    'Historical v0.15 hardening: SDK root refactor did not certify any feature. See [readiness assessment](../../technical-specifications/PRODUCTION_READINESS_015.md); feature-specific integrations still need proof.',
    '',
  );
  for (const [key, note] of Object.entries(deltaNotes))
    lines.push('- **' + key + '** (' + deltaGroups[key].join(', ') + '): ' + note);
  lines.push(
    '',
    'Source audit: [machine-readable findings](../../technical-specifications/saas-gap-audit.json) and [audit matrix](../../technical-specifications/SAAS_182_GAP_AUDIT.md). Ownership mapping: [package ownership](../../architecture/FEATURE_OWNERSHIP_V017.md).',
    '',
  );
  for (const [key, d] of Object.entries(domain)) {
    const group = records.filter((x) => fMap.get(x.id)?.module === key);
    lines.push(
      '## ' + key,
      '',
      '**Primary consumer:** ' + d[0] + '.',
      '',
      '**Domain security (P0):** ' + d[1],
      '',
      '**Execution and consistency (P1):** ' + d[2],
      '',
      '**Engineering owner:** ' + d[3] + '.',
      '',
      '**Observability (P1):** ' + d[4],
      '',
      '### Feature index',
      '',
      '| ID | Feature | Implementation owner | State |',
      '|---|---|---|---|',
    );
    for (const x of group) {
      const f = fMap.get(x.id),
        own = oMap.get(x.id);
      lines.push(
        '| [' +
          x.id +
          '](#' +
          x.id.toLowerCase() +
          ') | ' +
          f.name.replaceAll('|', '\\|') +
          ' | ' +
          own.owner +
          ' | ' +
          own.completeness +
          ' |',
      );
    }
    lines.push('');
    for (const x of group) {
      const f = fMap.get(x.id),
        own = oMap.get(x.id),
        au = aMap.get(x.id),
        task = taskMap.get(x.id);
      if (!f || !own || !au || !task || !task[0] || !task[1] || !x.acceptance)
        throw Error('Incomplete feature ' + x.id);
      const deps =
        (f.providerPath || 'SDK reference path') +
        '; ' +
        (f.kind === 'local'
          ? 'transactional/persistent infrastructure where state is written'
          : f.kind === 'hybrid'
            ? 'configure provider, worker or application policy as applicable'
            : 'must configure a real capability adapter; provider registration is not execution');
      lines.push(
        '### ' + x.id,
        '',
        '**' + f.name + '** — ' + f.category,
        '',
        '- **Product:** ' +
          f.limitations +
          ' Registered actions: `' +
          f.registeredActions.join('`, `') +
          '`.',
        '- **P0 requirement:** ' + task[0],
        '- **Acceptance (P1):** ' + x.acceptance,
        ...(x.acceptance.includes(task[1]) ? [] : ['- **Curated acceptance:** ' + task[1]]),
        '- **Implementation:** ' +
          own.owner +
          ' — ' +
          own.implementation +
          '. ' +
          own.completeness +
          '. ' +
          own.notes,
        '- **Configuration:** ' + deps + '.',
        '- **Engineering audit:** ' +
          au.engineeringState +
          '; ' +
          (au.domains.length ? au.domains.join(', ') : 'shared controls only') +
          '; ' +
          au.openChecklistItems +
          ' historical open checklist items; production-ready: no.',
        '- **Sources:** ' +
          [...new Set([...x.source, ...au.sources])].map((p) => '`' + p + '`').join(', ') +
          '.',
        '- **Verification:** `' + au.testEvidence + '`; ' + au.nextStep,
        '',
      );
    }
  }
  lines.push(
    '## Historical records',
    '',
    'The original 546 product, technical and gap documents are preserved at the [pinned pre-consolidation Git revision](https://github.com/snrakshith/saplings/tree/' +
      historical +
      '/docs/features/saas). Consult that revision for exact historical binding excerpts, release annotations and individual checklist wording. The handbook preserves stable IDs, curated requirements, acceptance, source references, ownership, limitations and shared controls without treating archived snapshots as current verification.',
    '',
  );
  const ids = [...lines.join('\n').matchAll(/^### (SAAS-\d{3})$/gm)].map((x) => x[1]);
  if (ids.length !== 182 || new Set(ids).size !== 182) throw Error('Handbook lost feature IDs');
  return lines.join('\n');
}
export function buildSaasHandbook(manifest) {
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  return renderSaas({
    manifest: manifest ?? read('docs/features/manifest.json'),
    evaluation: read('docs/technical-specifications/saas-evaluation.json'),
    ownership: read('docs/architecture/FEATURE_OWNERSHIP_V017.json'),
    audit: read('docs/technical-specifications/saas-gap-audit.json'),
    tasks: fs.readFileSync('scripts/spec-data/saas-tasks.txt', 'utf8'),
    domain,
    deltaGroups,
    deltaNotes,
    historical,
  });
}
export function writeSaasHandbook() {
  fs.mkdirSync('docs/features/saas', { recursive: true });
  fs.writeFileSync(saasDocument, buildSaasHandbook());
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeSaasHandbook();
