/** Proposed expansion only: never represents an installable package or accepted runtime. */
export interface ExpansionCandidate {
  readonly id: string;
  readonly priority: 'P0' | 'P1' | 'P2';
  readonly disposition: 'extract' | 'extend' | 'new-module';
  readonly owners: readonly string[];
  readonly featureIds: readonly string[];
  readonly dependencies: readonly string[];
  readonly acceptance: string;
}

export const expansionCandidates: readonly ExpansionCandidate[] = [
  {
    id: 'tenancy',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'kingsman'],
    featureIds: ['SAAS-019', 'SAAS-021', 'SAAS-023', 'SAAS-024', 'SAAS-025', 'SAAS-026', 'SAAS-029', 'SAAS-030', 'SAAS-182'],
    dependencies: [],
    acceptance:
      'Provision, suspend, resume and offboard with resumable state and independent approval',
  },
  {
    id: 'billing',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-034', 'SAAS-035', 'SAAS-036', 'SAAS-041', 'SAAS-042', 'SAAS-047', 'SAAS-048', 'SAAS-050'],
    dependencies: ['tenancy'],
    acceptance:
      'Reconcile subscription and invoice state after duplicate or reordered provider events',
  },
  {
    id: 'metering',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'miner'],
    featureIds: ['SAAS-038', 'SAAS-039', 'SAAS-112'],
    dependencies: ['tenancy'],
    acceptance:
      'Deduplicate usage events, aggregate bounded windows and reconcile totals',
  },
  {
    id: 'entitlements',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk'],
    featureIds: ['SAAS-039', 'SAAS-040', 'SAAS-139'],
    dependencies: ['billing', 'metering'],
    acceptance:
      'Enforce plan, add-on, seat and quota grants server-side with default denial',
  },
  {
    id: 'workflows',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-113', 'SAAS-114', 'SAAS-115', 'SAAS-116', 'SAAS-117', 'SAAS-118', 'SAAS-119', 'SAAS-120'],
    dependencies: ['tenancy'],
    acceptance:
      'Resume durable steps after worker failure and enforce compensation policy',
  },
  {
    id: 'webhooks',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-050', 'SAAS-081', 'SAAS-121', 'SAAS-134', 'SAAS-135'],
    dependencies: ['workflows'],
    acceptance:
      'Verify signatures over raw bytes and retry deliveries with stable IDs',
  },
  {
    id: 'notifications',
    priority: 'P1',
    disposition: 'extract',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-071', 'SAAS-072', 'SAAS-073', 'SAAS-074', 'SAAS-075', 'SAAS-076', 'SAAS-077', 'SAAS-078', 'SAAS-079', 'SAAS-080', 'SAAS-082'],
    dependencies: ['workflows'],
    acceptance:
      'Honor preferences, persist receipts and prevent repeated external delivery',
  },
  {
    id: 'governance',
    priority: 'P1',
    disposition: 'extract',
    owners: ['sdk', 'security', 'miner'],
    featureIds: ['SAAS-061', 'SAAS-062', 'SAAS-063', 'SAAS-064', 'SAAS-070', 'SAAS-098', 'SAAS-099'],
    dependencies: ['tenancy', 'workflows'],
    acceptance:
      'Prove export and erasure across providers while honoring legal holds',
  },
  {
    id: 'authorization',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'kingsman', 'security'],
    featureIds: ['SAAS-015', 'SAAS-016', 'SAAS-017', 'SAAS-032', 'SAAS-033'],
    dependencies: ['tenancy'],
    acceptance:
      'Deny cross-tenant resource access and preserve policy decision evidence',
  },
  {
    id: 'storage',
    priority: 'P1',
    disposition: 'extract',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-083', 'SAAS-084', 'SAAS-085', 'SAAS-086', 'SAAS-087', 'SAAS-094', 'SAAS-095'],
    dependencies: ['tenancy', 'authorization'],
    acceptance:
      'Isolate object keys and reject untrusted uploads or expired signed access',
  },
  {
    id: 'data-exchange',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['documents', 'validations', 'sdk'],
    featureIds: ['SAAS-089', 'SAAS-090', 'SAAS-092', 'SAAS-096'],
    dependencies: ['storage', 'workflows'],
    acceptance:
      'Validate bulk imports, dry-run changes and report row-level errors',
  },
  {
    id: 'branding',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['harbor', 'remote-config', 'ui-core'],
    featureIds: ['SAAS-147', 'SAAS-148', 'SAAS-149', 'SAAS-151', 'SAAS-152'],
    dependencies: ['tenancy'],
    acceptance:
      'Verify domain ownership and prevent cross-tenant theme or certificate reuse',
  },
  {
    id: 'growth',
    priority: 'P2',
    disposition: 'new-module',
    owners: ['miner', 'sdk', 'remote-config'],
    featureIds: ['SAAS-100', 'SAAS-141', 'SAAS-179'],
    dependencies: ['billing', 'notifications'],
    acceptance:
      'Attribute referrals once and test consent-aware activation flows',
  },
  {
    id: 'support',
    priority: 'P2',
    disposition: 'new-module',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-033', 'SAAS-178', 'SAAS-179'],
    dependencies: ['authorization', 'notifications'],
    acceptance:
      'Scope support tickets and time-limited audited access to tenant',
  },
  {
    id: 'reporting',
    priority: 'P2',
    disposition: 'new-module',
    owners: ['miner', 'charts', 'documents'],
    featureIds: ['SAAS-106', 'SAAS-107', 'SAAS-108', 'SAAS-109'],
    dependencies: ['data-exchange', 'workflows'],
    acceptance:
      'Schedule scoped reports and revoke access before export delivery',
  },
  {
    id: 'event-contracts',
    priority: 'P0',
    disposition: 'extend',
    owners: ['catalog', 'sdk'],
    featureIds: ['SAAS-120', 'SAAS-136', 'SAAS-137'],
    dependencies: ['tenancy'],
    acceptance:
      'Reject incompatible event versions and unknown event types',
  },
  {
    id: 'outbox',
    priority: 'P0',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-122', 'SAAS-123', 'SAAS-136'],
    dependencies: ['event-contracts'],
    acceptance:
      'Commit business writes and event records atomically; test crash replay',
  },
  {
    id: 'idempotency',
    priority: 'P0',
    disposition: 'extend',
    owners: ['sdk', 'middleware'],
    featureIds: ['SAAS-122'],
    dependencies: ['tenancy'],
    acceptance:
      'Reject reused keys with changed payload and replay committed response',
  },
  {
    id: 'distributed-locks',
    priority: 'P0',
    disposition: 'extend',
    owners: ['adapters', 'sdk'],
    featureIds: ['SAAS-113', 'SAAS-160'],
    dependencies: ['tenancy'],
    acceptance:
      'Fence stale lease holders and verify atomic compare-and-release',
  },
  {
    id: 'scheduler',
    priority: 'P1',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-113', 'SAAS-114', 'SAAS-115'],
    dependencies: ['workflows'],
    acceptance:
      'Handle missed schedules, duplicate triggers and time zones',
  },
  {
    id: 'job-queue',
    priority: 'P0',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-113', 'SAAS-115', 'SAAS-116'],
    dependencies: ['outbox'],
    acceptance:
      'Recover leased messages with bounded retry and dead-letter redrive',
  },
  {
    id: 'api-management',
    priority: 'P1',
    disposition: 'extend',
    owners: ['harbor', 'client', 'cli'],
    featureIds: ['SAAS-124', 'SAAS-126', 'SAAS-128', 'SAAS-131', 'SAAS-132', 'SAAS-133'],
    dependencies: ['authorization', 'metering'],
    acceptance:
      'Publish versioned contracts and revoke API credentials across replicas',
  },
  {
    id: 'service-accounts',
    priority: 'P0',
    disposition: 'extend',
    owners: ['kingsman', 'harbor'],
    featureIds: ['SAAS-008', 'SAAS-014', 'SAAS-133'],
    dependencies: ['authorization'],
    acceptance:
      'Rotate scoped machine credentials without permitting privilege escalation',
  },
  {
    id: 'enterprise-identity',
    priority: 'P0',
    disposition: 'extend',
    owners: ['kingsman', 'adapters'],
    featureIds: ['SAAS-009', 'SAAS-010', 'SAAS-011', 'SAAS-012', 'SAAS-013', 'SAAS-177'],
    dependencies: ['authorization'],
    acceptance:
      'Validate brokered SSO, passkeys and revocation in deployment',
  },
  {
    id: 'directory-sync',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['kingsman', 'adapters'],
    featureIds: ['SAAS-029', 'SAAS-177'],
    dependencies: ['enterprise-identity'],
    acceptance:
      'Reconcile SCIM users and groups with idempotent deprovisioning',
  },
  {
    id: 'audit',
    priority: 'P0',
    disposition: 'extract',
    owners: ['sdk', 'security'],
    featureIds: ['SAAS-065', 'SAAS-070', 'SAAS-174'],
    dependencies: ['event-contracts'],
    acceptance:
      'Verify append-only audit integrity and scoped export',
  },
  {
    id: 'consent',
    priority: 'P1',
    disposition: 'extend',
    owners: ['sdk', 'miner'],
    featureIds: ['SAAS-063', 'SAAS-080'],
    dependencies: ['governance'],
    acceptance:
      'Enforce purpose-specific consent and withdrawal across collection paths',
  },
  {
    id: 'retention',
    priority: 'P1',
    disposition: 'extend',
    owners: ['sdk', 'miner', 'storage'],
    featureIds: ['SAAS-061', 'SAAS-062', 'SAAS-098'],
    dependencies: ['governance'],
    acceptance:
      'Purge expired records without deleting held records',
  },
  {
    id: 'data-residency',
    priority: 'P1',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-023', 'SAAS-166'],
    dependencies: ['tenancy', 'governance'],
    acceptance:
      'Reject writes outside approved tenant regions including backups',
  },
  {
    id: 'backup-recovery',
    priority: 'P0',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-091', 'SAAS-168'],
    dependencies: ['storage'],
    acceptance:
      'Restore isolated tenant records and verify recovery objectives',
  },
  {
    id: 'migration',
    priority: 'P0',
    disposition: 'extend',
    owners: ['cli', 'adapters'],
    featureIds: ['SAAS-089', 'SAAS-092'],
    dependencies: ['tenancy'],
    acceptance:
      'Resume checkpointed migrations and validate rollback on failure',
  },
  {
    id: 'secrets-lifecycle',
    priority: 'P0',
    disposition: 'extend',
    owners: ['security', 'adapters'],
    featureIds: ['SAAS-053', 'SAAS-054', 'SAAS-055'],
    dependencies: ['authorization'],
    acceptance:
      'Rotate referenced secrets with overlap and no logging of secret values',
  },
  {
    id: 'policy-engine',
    priority: 'P1',
    disposition: 'extend',
    owners: ['security', 'sdk'],
    featureIds: ['SAAS-016', 'SAAS-017', 'SAAS-119', 'SAAS-181'],
    dependencies: ['authorization'],
    acceptance:
      'Version rules, deny on evaluation failure and audit policy changes',
  },
  {
    id: 'integration-marketplace',
    priority: 'P2',
    disposition: 'extend',
    owners: ['plugins', 'adapters'],
    featureIds: ['SAAS-145', 'SAAS-146'],
    dependencies: ['authorization', 'webhooks'],
    acceptance:
      'Validate installation grants and revoke access on uninstall',
  },
  {
    id: 'connector-sync',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['adapters', 'sdk'],
    featureIds: ['SAAS-089', 'SAAS-146'],
    dependencies: ['workflows', 'data-exchange'],
    acceptance:
      'Checkpoint external synchronization and handle revoked credentials',
  },
  {
    id: 'customer-portal',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['murphi-ui', 'react', 'sdk'],
    featureIds: ['SAAS-025', 'SAAS-029', 'SAAS-030', 'SAAS-041', 'SAAS-180'],
    dependencies: ['billing', 'authorization'],
    acceptance:
      'Exercise self-service admin flows with resource-level permission checks',
  },
  {
    id: 'operator-console',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['sdk', 'observability'],
    featureIds: ['SAAS-180', 'SAAS-157', 'SAAS-164'],
    dependencies: ['tenancy', 'audit'],
    acceptance:
      'Separate operator privileges from customer privileges and audit actions',
  },
  {
    id: 'developer-portal',
    priority: 'P1',
    disposition: 'extend',
    owners: ['cli', 'catalog', 'harbor'],
    featureIds: ['SAAS-126', 'SAAS-132', 'SAAS-133'],
    dependencies: ['api-management'],
    acceptance:
      'Expose documented API versions and credential setup without secrets',
  },
  {
    id: 'feature-management',
    priority: 'P1',
    disposition: 'extend',
    owners: ['remote-config', 'miner'],
    featureIds: ['SAAS-139', 'SAAS-140', 'SAAS-141', 'SAAS-144'],
    dependencies: ['authorization'],
    acceptance:
      'Test deterministic allocation, rollout rollback and emergency disable',
  },
  {
    id: 'status-pages',
    priority: 'P1',
    disposition: 'extend',
    owners: ['observability', 'sdk'],
    featureIds: ['SAAS-157', 'SAAS-158', 'SAAS-163', 'SAAS-164'],
    dependencies: ['tenancy'],
    acceptance:
      'Publish sanitized incidents and scoped service status',
  },
  {
    id: 'cost-management',
    priority: 'P1',
    disposition: 'new-module',
    owners: ['miner', 'observability', 'sdk'],
    featureIds: ['SAAS-038', 'SAAS-049', 'SAAS-112'],
    dependencies: ['metering'],
    acceptance:
      'Attribute provider costs to tenants and reconcile estimates',
  },
  {
    id: 'tax-invoicing',
    priority: 'P1',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-041', 'SAAS-044', 'SAAS-047'],
    dependencies: ['billing'],
    acceptance:
      'Use provider-calculated taxes and immutable invoice adjustments',
  },
  {
    id: 'credits-wallet',
    priority: 'P1',
    disposition: 'extend',
    owners: ['sdk', 'adapters'],
    featureIds: ['SAAS-046', 'SAAS-047'],
    dependencies: ['billing', 'metering'],
    acceptance:
      'Verify integer ledger balancing and concurrent redemption',
  },
  {
    id: 'fraud-risk',
    priority: 'P1',
    disposition: 'extend',
    owners: ['security', 'adapters'],
    featureIds: ['SAAS-060', 'SAAS-068'],
    dependencies: ['billing'],
    acceptance:
      'Route risk decisions to reviewed rules with auditable overrides',
  },
  {
    id: 'media-pipeline',
    priority: 'P2',
    disposition: 'extend',
    owners: ['documents', 'adapters'],
    featureIds: ['SAAS-095'],
    dependencies: ['storage', 'workflows'],
    acceptance:
      'Bound file processing and quarantine unsafe input',
  },
  {
    id: 'search-indexing',
    priority: 'P1',
    disposition: 'extend',
    owners: ['search', 'adapters'],
    featureIds: ['SAAS-093'],
    dependencies: ['authorization', 'outbox'],
    acceptance:
      'Propagate ACL and delete events and reject stale unauthorized search hits',
  },
  {
    id: 'custom-fields',
    priority: 'P2',
    disposition: 'extend',
    owners: ['forms', 'sdk', 'validations'],
    featureIds: ['SAAS-096', 'SAAS-130'],
    dependencies: ['authorization'],
    acceptance:
      'Version custom schemas and reject unsafe field changes',
  },
  {
    id: 'content-management',
    priority: 'P2',
    disposition: 'new-module',
    owners: ['documents', 'remote-config'],
    featureIds: ['SAAS-088', 'SAAS-144', 'SAAS-152'],
    dependencies: ['authorization'],
    acceptance:
      'Publish reviewed content versions with rollback and scoped access',
  },
  {
    id: 'ai-gateway',
    priority: 'P1',
    disposition: 'extend',
    owners: ['ai', 'adapters'],
    featureIds: ['SAAS-038', 'SAAS-112'],
    dependencies: ['metering', 'entitlements'],
    acceptance:
      'Reserve usage before invocation and reconcile actual tokens',
  },
  {
    id: 'customer-success',
    priority: 'P2',
    disposition: 'new-module',
    owners: ['miner', 'sdk'],
    featureIds: ['SAAS-102', 'SAAS-104', 'SAAS-176', 'SAAS-179'],
    dependencies: ['growth', 'support', 'reporting'],
    acceptance:
      'Expose consented health signals and scoped lifecycle automation',
  },
];

export const packageExpansions = [
  { owner: 'kingsman', priority: 'P0', scope: 'Enterprise broker and protocol conformance' },
  { owner: 'harbor', priority: 'P0', scope: 'Signed assertions and distributed API limits' },
  { owner: 'sdk', priority: 'P0', scope: 'Composable services and transaction ownership' },
  { owner: 'security', priority: 'P0', scope: 'Tenant policy and threat controls' },
  { owner: 'middleware', priority: 'P0', scope: 'Trusted context and idempotency' },
  { owner: 'adapters', priority: 'P0', scope: 'Provider conformance and failure handling' },
  { owner: 'observability', priority: 'P1', scope: 'Tenant SLOs and cost attribution' },
  { owner: 'miner', priority: 'P1', scope: 'Consent-aware surveys and statistical testing' },
  { owner: 'remote-config', priority: 'P1', scope: 'Promotion and rollback' },
  { owner: 'realtime', priority: 'P1', scope: 'Distributed fan-out and reconnect' },
  { owner: 'search', priority: 'P1', scope: 'ACL-aware hybrid indexing' },
  { owner: 'documents', priority: 'P1', scope: 'Versioned templates and signature adapters' },
  { owner: 'ai', priority: 'P1', scope: 'Budget, evaluation and model routing' },
  { owner: 'collaboration', priority: 'P2', scope: 'Conflict history and mentions' },
  { owner: 'offline', priority: 'P2', scope: 'Mutation recovery and conflict policy' },
  { owner: 'plugins', priority: 'P2', scope: 'Compatibility and installation isolation' },
  { owner: 'murphi-ui', priority: 'P1', scope: 'Accessible customer administration patterns' },
  { owner: 'murph-appui', priority: 'P1', scope: 'Native sessions and deep links' },
  { owner: 'testing', priority: 'P0', scope: 'Isolation and provider failure suites' },
  { owner: 'cli', priority: 'P1', scope: 'Upgrade and migration planning' },
  { owner: 'mcp', priority: 'P1', scope: 'Capability-aware planning and generation' },
  { owner: 'catalog', priority: 'P0', scope: 'Ownership and dependency metadata' },
] as const;

export const crossCuttingExpansions = [
  { id: 'transactional-outbox', priority: 'P0', candidate: 'outbox' },
  { id: 'event-schema-registry', priority: 'P0', candidate: 'event-contracts' },
  { id: 'distributed-locking', priority: 'P0', candidate: 'distributed-locks' },
  { id: 'request-idempotency', priority: 'P0', candidate: 'idempotency' },
  { id: 'database-migrations', priority: 'P0', candidate: 'migration' },
  { id: 'backup-and-restore', priority: 'P0', candidate: 'backup-recovery' },
  { id: 'tenant-isolation', priority: 'P0', candidate: 'tenancy' },
  { id: 'audit-integrity', priority: 'P0', candidate: 'audit' },
  { id: 'machine-identities', priority: 'P0', candidate: 'service-accounts' },
  { id: 'api-contract-generation', priority: 'P1', candidate: 'api-management' },
  { id: 'customer-administration', priority: 'P1', candidate: 'customer-portal' },
  { id: 'cookie-consent', priority: 'P1', candidate: 'consent' },
  { id: 'billing-portal', priority: 'P1', candidate: 'customer-portal' },
  { id: 'public-status', priority: 'P1', candidate: 'status-pages' },
  { id: 'cost-attribution', priority: 'P1', candidate: 'cost-management' },
  { id: 'secret-rotation', priority: 'P0', candidate: 'secrets-lifecycle' },
  { id: 'custom-domains', priority: 'P1', candidate: 'branding' },
  { id: 'tax-invoices', priority: 'P1', candidate: 'tax-invoicing' },
  { id: 'integration-marketplace', priority: 'P2', candidate: 'integration-marketplace' },
  { id: 'regional-placement', priority: 'P2', candidate: 'data-residency' },
  { id: 'business-rules', priority: 'P2', candidate: 'policy-engine' },
  { id: 'dynamic-fields', priority: 'P2', candidate: 'custom-fields' },
  { id: 'headless-cms', priority: 'P2', candidate: 'content-management' },
  { id: 'accessibility-localization', priority: 'P1', candidate: 'branding' },
  { id: 'ai-scaffolding', priority: 'P2', candidate: 'ai-gateway' },
] as const;

export const expansionProfiles = [
  {
    id: 'b2b-saas',
    candidates: ['tenancy', 'authorization', 'billing', 'entitlements', 'enterprise-identity', 'audit', 'customer-portal'],
  },
  {
    id: 'b2c-saas',
    candidates: ['billing', 'entitlements', 'growth', 'notifications', 'customer-portal'],
  },
  {
    id: 'ai-saas',
    candidates: ['ai-gateway', 'metering', 'entitlements', 'billing'],
  },
  {
    id: 'project-management',
    candidates: ['tenancy', 'authorization', 'workflows', 'notifications', 'storage', 'search-indexing'],
  },
  {
    id: 'api-as-a-service',
    candidates: ['api-management', 'service-accounts', 'metering', 'billing', 'webhooks', 'developer-portal'],
  },
  {
    id: 'enterprise-saas',
    candidates: ['enterprise-identity', 'directory-sync', 'governance', 'audit', 'data-residency', 'operator-console'],
  },
  {
    id: 'white-label-saas',
    candidates: ['branding', 'tenancy', 'billing', 'customer-portal'],
  },
  {
    id: 'mobile-saas',
    candidates: ['tenancy', 'authorization', 'notifications', 'billing', 'entitlements'],
  },
  {
    id: 'data-analytics-saas',
    candidates: ['data-exchange', 'reporting', 'search-indexing', 'governance'],
  },
  {
    id: 'internal-enterprise-tools',
    candidates: ['authorization', 'workflows', 'audit', 'custom-fields', 'directory-sync'],
  },
] as const;

/** Resolves an ordered dependency closure. All returned work remains unqualified. */
export function resolveExpansion(
  requested: readonly string[],
  candidates: readonly ExpansionCandidate[] = expansionCandidates,
) {
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  if (byId.size !== candidates.length) throw new Error('Duplicate expansion candidate');
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: ExpansionCandidate[] = [];
  function visit(id: string) {
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new Error('Expansion dependency cycle: ' + id);
    const candidate = byId.get(id);
    if (!candidate) throw new Error('Unknown expansion candidate: ' + id);
    visiting.add(id);
    for (const dependency of candidate.dependencies) visit(dependency);
    visiting.delete(id);
    visited.add(id);
    ordered.push({
      ...candidate,
      owners: [...candidate.owners],
      featureIds: [...candidate.featureIds],
      dependencies: [...candidate.dependencies],
    });
  }
  for (const id of requested) visit(id);
  return {
    previewOnly: true as const,
    qualified: false as const,
    candidates: ordered,
    notes: [
      'Proposed scope, not a package installation or production-readiness claim.',
      'Reconcile existing implementations and release gates before extracting or adding packages.',
    ],
  };
}

export function planExpansionProfile(id: string) {
  const profile = expansionProfiles.find((item) => item.id === id);
  if (!profile) throw new Error('Unknown expansion profile: ' + id);
  return { profile: id, ...resolveExpansion(profile.candidates) };
}
