import {createFixtureOtaRollout} from './flow/ota-fixture-rollout.js';
import { RuntimeOperationStore } from './delivery/runtime-store.js';
import { WebsiteStore } from './flow/website-store.js';
import { ProjectProvisioningStore } from './projects/provisioning/store.js';
import { batch9Registry } from './routes/batch-9.js';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import type {
  ConfigPair,
  ConsoleAuditEvent,
  EnvironmentPlatformDraft,
  Project,
  ProjectSummary,
  Tenant,
  TenantSummary,
} from '../contracts.js';
import type { Environment } from '../environments.js';
import type { DomainId, SetupDraft, SetupValues, TenantSetup } from '../onboarding.js';
import type { StarterManifest } from './discovery/manifest.js';
import { reconcileStarter } from './discovery/reconcile.js';
import { InputError } from './input.js';
import { consoleSchema } from './schema.js';
import { sqliteBrowserState } from './browser-state.js';
import { sqlitePersonalSettings } from './settings/personal-settings.js';
import type { Keyring } from './browser-keyring.js';
import { migrateSQLite, rateMigration } from './storage-migrations.js';
import { sqliteRateLimit } from './shared-rate-limit.js';
import { SoftwareReleaseStore } from './software-releases.js';
import { installReleaseSafety } from './release-archive-safety.js';
import { CatalogComponentStore } from './catalog/catalog-components.js';
import { DeveloperTeams } from './teams/developer-teams.js';
import { HarborRuntimeFixture } from './harbor-runtime.js';
import { ApplicationLifecycle } from './applications/application-lifecycle.js';
import { Batch11 } from './applications/batch-11.js';
import { SecurityEvidence } from './security-evidence.js';
import { Scorecards } from './scorecards.js';
import { IntegrationTools } from './integration-tools.js';
import { AdapterGovernance, type AdapterProbe } from './adapters/adapter-governance.js';
import { installedAdapterCatalog } from './adapter-catalog.js';
import { CustomerService } from './customers/customer-service.js';
import { sharedIngress } from './shared-ingress.js';
import { guideFeedback } from './catalog/guide-feedback.js';
import { ManagedGrants } from './governance/managed-grants.js';
import { InfrastructureGovernanceStore } from './infrastructure/infrastructure-governance.js';
import { consoleDriftStore, consoleInfrastructureStore } from './infrastructure/infrastructure-store.js';

type TenantRow = TenantSummary & { revision: number; config: string };

export class ConsoleStore {
  private readonly db: DatabaseSync;
  readonly websites: WebsiteStore;
  readonly runtimeOperations: RuntimeOperationStore;
  readonly customer: CustomerService;
  readonly personalSettings: ReturnType<typeof sqlitePersonalSettings>;
  readonly ingress: ReturnType<typeof sharedIngress>;
  readonly guideFeedback: ReturnType<typeof guideFeedback>;
  readonly softwareReleases: SoftwareReleaseStore;
  readonly catalogComponents: CatalogComponentStore;
  readonly developerTeams: DeveloperTeams;
  readonly applications: ApplicationLifecycle;
  readonly harborRuntime: HarborRuntimeFixture;
  readonly batch11: Batch11;
  readonly projectProvisioning: ProjectProvisioningStore;
  readonly batch9Templates: ReturnType<typeof batch9Registry>;
  readonly scorecards: Scorecards;
  readonly securityEvidence: SecurityEvidence;
  readonly adapters: AdapterGovernance;
  readonly integrationTools: IntegrationTools;
  readonly managedGrants: ManagedGrants;
  readonly infrastructureGovernance: InfrastructureGovernanceStore;
  readonly infrastructure: ReturnType<typeof consoleInfrastructureStore>;
  readonly drift: ReturnType<typeof consoleDriftStore>;

  constructor(
    file: string,
    evidenceKeys?: ConstructorParameters<typeof Scorecards>[1],
    adapterHost?: AdapterProbe,
  ) {
    this.db = new DatabaseSync(file);
    this.db.exec(consoleSchema);
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS onboarding_bindings (project TEXT NOT NULL, tenant TEXT NOT NULL, environment TEXT NOT NULL, domain TEXT NOT NULL, draftRevision INTEGER NOT NULL, adapter TEXT NOT NULL, adapterRevision INTEGER NOT NULL, PRIMARY KEY(project,tenant,environment,domain)) STRICT',
    );
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS onboarding_reviews (project TEXT NOT NULL, tenant TEXT NOT NULL, environment TEXT NOT NULL, digest TEXT NOT NULL, requestedBy TEXT NOT NULL, requestedAt TEXT NOT NULL, status TEXT NOT NULL, decidedBy TEXT, decidedAt TEXT, PRIMARY KEY(project,tenant,environment,digest)) STRICT',
    );
    this.ingress = sharedIngress(this.db);
    this.guideFeedback = guideFeedback(this.db);
    migrateSQLite(this.db, [
      { version: 1, sql: rateMigration },
      {
        version: 2,
        sql: 'ALTER TABLE console_operator_grants ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0)',
      },
    ]);
    this.websites = new WebsiteStore(this.db);
    this.runtimeOperations = new RuntimeOperationStore(this.db);
    this.customer = new CustomerService(this.db);
    this.personalSettings = sqlitePersonalSettings(this.db);
    this.softwareReleases = new SoftwareReleaseStore(this.db);
    this.catalogComponents = new CatalogComponentStore(this.db);
    this.developerTeams = new DeveloperTeams(this.db);
    this.applications = new ApplicationLifecycle(this.db);
    this.harborRuntime = new HarborRuntimeFixture(this.db);
    this.scorecards = new Scorecards(this.db, evidenceKeys);
    this.securityEvidence = new SecurityEvidence(this.db, Date.now, evidenceKeys);
    const { catalog, version } = installedAdapterCatalog();
    this.adapters = new AdapterGovernance(this.db, catalog, version, adapterHost);
    this.integrationTools = new IntegrationTools(this.db, this.adapters);
    this.managedGrants = new ManagedGrants(this.db);
    this.infrastructureGovernance = new InfrastructureGovernanceStore(this.db);
    this.infrastructure = consoleInfrastructureStore(this.db);
    this.drift = consoleDriftStore(this.db);
    this.batch11 = new Batch11(this.db);
    this.batch9Templates = batch9Registry(this.db);
    this.projectProvisioning = new ProjectProvisioningStore(this.db, undefined, undefined, {
      catalog: this.catalogComponents,
      teams: this.developerTeams,
    });
    installReleaseSafety(this.db);
  }

  rateLimit(scope: string) {
    return sqliteRateLimit(this.db, scope);
  }

  browserState(key: Uint8Array | Keyring, scope: string, previousKeys: readonly Uint8Array[] = []) {
    return sqliteBrowserState(this.db, key, scope, previousKeys);
  }

  ready() {
    try {
      return Boolean(
        this.db.prepare('SELECT 1 AS ok FROM projects LIMIT 1').get() ??
        this.db.prepare('SELECT 1 AS ok').get(),
      );
    } catch {
      return false;
    }
  }

  projects(): ProjectSummary[] {
    const projects = this.db
      .prepare('SELECT id, name FROM projects ORDER BY name, id')
      .all() as unknown as Project[];
    const tenants = this.db
      .prepare('SELECT project_id, id, name FROM tenants ORDER BY name, id')
      .all() as unknown as (TenantSummary & { project_id: string })[];
    const grouped = new Map<string, TenantSummary[]>();
    for (const { project_id, id, name } of tenants) {
      const group = grouped.get(project_id) ?? [];
      group.push({ id, name });
      grouped.set(project_id, group);
    }
    return projects.map((project) => ({ ...project, tenants: grouped.get(project.id) ?? [] }));
  }

  project(id: string): Project {
    const row = this.db.prepare('SELECT id, name FROM projects WHERE id = ?').get(id);
    if (!row) throw new InputError('Project not found.', 404);
    return row as unknown as Project;
  }

  addProject(project: Project) {
    if (this.projectProvisioning.live.reserved(project.id))
      throw new InputError('That project key is reserved by self-service provisioning.', 409);
    const result = this.db
      .prepare('INSERT INTO projects (id, name) VALUES (?, ?) ON CONFLICT(id) DO NOTHING')
      .run(project.id, project.name);
    if (!result.changes) throw new InputError('That project key is already in use.', 409);
    return project;
  }

  renameProject(id: string, expectedName: string, name: string): Project {
    this.project(id);
    const result = this.db
      .prepare(
        'UPDATE projects SET name = ? WHERE id = ? AND name = ? AND NOT EXISTS (SELECT 1 FROM sample_imports WHERE project_id = ?)',
      )
      .run(name, id, expectedName, id);
    if (!result.changes)
      throw new InputError('Project changed or is managed by Starter discovery. Reload it.', 409);
    return { id, name };
  }

  renameTenant(projectId: string, tenantId: string, revision: number, name: string): Tenant {
    this.tenant(projectId, tenantId);
    const result = this.db
      .prepare(
        'UPDATE tenants SET name = ?, revision = revision + 1 WHERE project_id = ? AND id = ? AND revision = ? AND NOT EXISTS (SELECT 1 FROM sample_imports WHERE project_id = ? AND tenant_id = ?)',
      )
      .run(name, projectId, tenantId, revision, projectId, tenantId);
    if (!result.changes)
      throw new InputError('Tenant changed or is managed by Starter discovery. Reload it.', 409);
    return this.tenant(projectId, tenantId);
  }

  tenant(projectId: string, tenantId: string): Tenant {
    const row = this.db
      .prepare('SELECT id, name, config, revision FROM tenants WHERE project_id = ? AND id = ?')
      .get(projectId, tenantId) as TenantRow | undefined;
    if (!row) throw new InputError('Tenant not found in this project.', 404);
    const { config, ...tenant } = row;
    return { ...(JSON.parse(config) as ConfigPair), ...tenant };
  }

  addTenant(projectId: string, tenant: TenantSummary, pair: ConfigPair): Tenant {
    const result = this.db
      .prepare(
        `
      INSERT INTO tenants (project_id, id, name, config) VALUES (?, ?, ?, ?)
      ON CONFLICT(project_id, id) DO NOTHING
    `,
      )
      .run(projectId, tenant.id, tenant.name, JSON.stringify(pair));
    if (!result.changes)
      throw new InputError('That tenant key is already in use in this project.', 409);
    return { ...tenant, ...pair, revision: 1 };
  }

  saveTenant(projectId: string, tenantId: string, revision: number, pair: ConfigPair): Tenant {
    const tenant = this.tenant(projectId, tenantId);
    const result = this.db
      .prepare(
        `
      UPDATE tenants SET config = ?, revision = revision + 1
      WHERE project_id = ? AND id = ? AND revision = ?
    `,
      )
      .run(JSON.stringify(pair), projectId, tenantId, revision);
    if (!result.changes)
      throw new InputError('This draft changed elsewhere. Reload it before editing.', 409);
    return { id: tenant.id, name: tenant.name, ...pair, revision: revision + 1 };
  }

  setup(projectId: string, tenantId: string): TenantSetup {
    this.tenant(projectId, tenantId);
    const rows = this.db
      .prepare(
        'SELECT domain, revision, settings FROM tenant_setup WHERE project_id = ? AND tenant_id = ?',
      )
      .all(projectId, tenantId) as { domain: DomainId; revision: number; settings: string }[];
    return Object.fromEntries(
      rows.map(({ domain, revision, settings }) => [
        domain,
        { revision, values: JSON.parse(settings) as SetupValues },
      ]),
    );
  }

  saveSetup(
    projectId: string,
    tenantId: string,
    domain: DomainId,
    revision: number,
    values: SetupValues,
  ): SetupDraft {
    this.tenant(projectId, tenantId);
    const settings = JSON.stringify(values);
    const result =
      revision === 0
        ? this.db
            .prepare(
              `
        INSERT INTO tenant_setup (project_id, tenant_id, domain, revision, settings)
        VALUES (?, ?, ?, 1, ?) ON CONFLICT(project_id, tenant_id, domain) DO NOTHING
      `,
            )
            .run(projectId, tenantId, domain, settings)
        : this.db
            .prepare(
              `
        UPDATE tenant_setup SET settings = ?, revision = revision + 1
        WHERE project_id = ? AND tenant_id = ? AND domain = ? AND revision = ?
      `,
            )
            .run(settings, projectId, tenantId, domain, revision);
    if (!result.changes)
      throw new InputError('This setup changed elsewhere. Reload it before editing.', 409);
    return { revision: revision + 1, values };
  }

  platformReview(projectId: string, tenantId: string, environment: Environment) {
    const draft = this.environmentPlatform(projectId, tenantId, environment);
    if (!draft) return { draft: null, digest: null, review: null };
    const digest = createHash('sha256')
      .update(JSON.stringify([projectId, tenantId, environment, draft]))
      .digest('hex');
    const review =
      this.db
        .prepare(
          'SELECT revision, digest, requested_by AS requestedBy, requested_at AS requestedAt, status, decided_by AS decidedBy, decided_at AS decidedAt FROM platform_reviews WHERE project_id = ? AND tenant_id = ? AND environment = ? AND digest = ?',
        )
        .get(projectId, tenantId, environment, digest) ?? null;
    return { draft, digest, review };
  }

  reviewPlatform(
    projectId: string,
    tenantId: string,
    environment: Environment,
    actor: string,
    digest: string,
    action: 'request' | 'approve' | 'reject',
  ) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const state = this.platformReview(projectId, tenantId, environment);
      if (!state.draft || state.digest !== digest)
        throw new InputError('Platform revision changed; reload before review.', 409);
      if (action === 'request') {
        if (state.review) throw new InputError('This revision already has a review.', 409);
        this.db
          .prepare(
            "INSERT INTO platform_reviews (project_id, tenant_id, environment, digest, revision, requested_by, requested_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')",
          )
          .run(
            projectId,
            tenantId,
            environment,
            digest,
            state.draft.revision,
            actor,
            new Date().toISOString(),
          );
      } else {
        if (!state.review || state.review.status !== 'pending')
          throw new InputError('No pending review for this revision.', 409);
        if (state.review.requestedBy === actor)
          throw new InputError('Independent reviewer required.', 403);
        this.db
          .prepare(
            'UPDATE platform_reviews SET status = ?, decided_by = ?, decided_at = ? WHERE project_id = ? AND tenant_id = ? AND environment = ? AND digest = ?',
          )
          .run(
            action === 'approve' ? 'approved' : 'rejected',
            actor,
            new Date().toISOString(),
            projectId,
            tenantId,
            environment,
            digest,
          );
      }
      const result = this.platformReview(projectId, tenantId, environment);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  environmentPlatform(
    projectId: string,
    tenantId: string,
    environment: Environment,
  ): EnvironmentPlatformDraft | null {
    this.tenant(projectId, tenantId);
    const row = this.db
      .prepare(
        'SELECT revision, config FROM environment_platform WHERE project_id = ? AND tenant_id = ? AND environment = ?',
      )
      .get(projectId, tenantId, environment) as { revision: number; config: string } | undefined;
    return row ? { revision: row.revision, config: JSON.parse(row.config) as ConfigPair } : null;
  }

  saveEnvironmentPlatform(
    projectId: string,
    tenantId: string,
    environment: Environment,
    revision: number,
    config: ConfigPair,
  ): EnvironmentPlatformDraft {
    this.tenant(projectId, tenantId);
    const serialized = JSON.stringify(config);
    const result =
      revision === 0
        ? this.db
            .prepare(
              'INSERT INTO environment_platform (project_id, tenant_id, environment, revision, config) VALUES (?, ?, ?, 1, ?) ON CONFLICT(project_id, tenant_id, environment) DO NOTHING',
            )
            .run(projectId, tenantId, environment, serialized)
        : this.db
            .prepare(
              'UPDATE environment_platform SET config = ?, revision = revision + 1 WHERE project_id = ? AND tenant_id = ? AND environment = ? AND revision = ?',
            )
            .run(serialized, projectId, tenantId, environment, revision);
    if (!result.changes)
      throw new InputError('This platform draft changed elsewhere. Reload before editing.', 409);
    return { revision: revision + 1, config };
  }

  promotePlatform(
    projectId: string,
    tenantId: string,
    target: Environment,
    source: Environment,
    sourceDigest: string,
    targetRevision: number,
    config: ConfigPair,
    actor: string,
  ) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const origin = this.platformReview(projectId, tenantId, source);
      if (!origin.draft || origin.digest !== sourceDigest || origin.review?.status !== 'approved')
        throw new InputError('The source revision is no longer approved; reload it.', 409);
      const saved = this.saveEnvironmentPlatform(
        projectId,
        tenantId,
        target,
        targetRevision,
        config,
      );
      this.db
        .prepare(
          'INSERT INTO platform_promotions (project_id, tenant_id, environment, target_revision, source_environment, source_revision, source_digest, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          projectId,
          tenantId,
          target,
          saved.revision,
          source,
          origin.draft.revision,
          sourceDigest,
          actor,
          new Date().toISOString(),
        );
      this.db.exec('COMMIT');
      return { ...saved, source, sourceDigest, applied: false };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  platformPromotion(projectId: string, tenantId: string, environment: Environment) {
    const draft = this.environmentPlatform(projectId, tenantId, environment);
    if (!draft) return null;
    return (
      this.db
        .prepare(
          'SELECT source_environment AS sourceEnvironment, source_revision AS sourceRevision, source_digest AS sourceDigest, target_revision AS targetRevision, actor, created_at AS createdAt FROM platform_promotions WHERE project_id = ? AND tenant_id = ? AND environment = ? AND target_revision = ?',
        )
        .get(projectId, tenantId, environment, draft.revision) ?? null
    );
  }

  onboardingBinding(
    projectId: string,
    tenantId: string,
    environment: Environment,
    domain: DomainId,
  ) {
    this.tenant(projectId, tenantId);
    return this.db
      .prepare(
        'SELECT draftRevision,adapter,adapterRevision FROM onboarding_bindings WHERE project=? AND tenant=? AND environment=? AND domain=?',
      )
      .get(projectId, tenantId, environment, domain) as
      { draftRevision: number; adapter: string; adapterRevision: number } | undefined;
  }

  bindOnboarding(
    projectId: string,
    tenantId: string,
    environment: Environment,
    domain: DomainId,
    draftRevision: number,
    adapter: string,
    adapterRevision: number,
  ) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (
        this.environmentSetup(projectId, tenantId, environment)[domain]?.revision !== draftRevision
      )
        throw new InputError('Setup draft changed; reload before binding.', 409);
      this.db
        .prepare(
          'INSERT INTO onboarding_bindings(project,tenant,environment,domain,draftRevision,adapter,adapterRevision) VALUES(?,?,?,?,?,?,?) ON CONFLICT(project,tenant,environment,domain) DO UPDATE SET draftRevision=excluded.draftRevision,adapter=excluded.adapter,adapterRevision=excluded.adapterRevision',
        )
        .run(projectId, tenantId, environment, domain, draftRevision, adapter, adapterRevision);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  onboardingBindings(projectId: string, tenantId: string, environment: Environment) {
    this.tenant(projectId, tenantId);
    return this.db
      .prepare(
        'SELECT domain,draftRevision,adapter,adapterRevision FROM onboarding_bindings WHERE project=? AND tenant=? AND environment=? ORDER BY domain',
      )
      .all(projectId, tenantId, environment) as unknown as {
      domain: DomainId;
      draftRevision: number;
      adapter: string;
      adapterRevision: number;
    }[];
  }

  onboardingReview(projectId: string, tenantId: string, environment: Environment) {
    const drafts = this.environmentSetup(projectId, tenantId, environment);
    const platform = this.platformReview(projectId, tenantId, environment);
    const digest = createHash('sha256')
      .update(
        JSON.stringify([
          projectId,
          tenantId,
          environment,
          platform.digest,
          Object.entries(drafts).sort(([a], [b]) => a.localeCompare(b)),
          this.onboardingBindings(projectId, tenantId, environment),
        ]),
      )
      .digest('hex');
    const review =
      this.db
        .prepare(
          'SELECT requestedBy,requestedAt,status,decidedBy,decidedAt FROM onboarding_reviews WHERE project=? AND tenant=? AND environment=? AND digest=?',
        )
        .get(projectId, tenantId, environment, digest) ?? null;
    return {
      digest,
      review,
      complete: Object.keys(drafts).length === 11 && platform.review?.status === 'approved',
    };
  }

  decideOnboarding(
    projectId: string,
    tenantId: string,
    environment: Environment,
    actor: string,
    digest: string,
    action: 'request' | 'approve' | 'reject',
  ) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const state = this.onboardingReview(projectId, tenantId, environment);
      if (!state.complete || state.digest !== digest)
        throw new InputError(
          'Complete setup and approve the current native revision before review.',
          409,
        );
      if (action === 'request') {
        if (state.review) throw new InputError('Current setup already reviewed.', 409);
        this.db
          .prepare(
            "INSERT INTO onboarding_reviews(project,tenant,environment,digest,requestedBy,requestedAt,status) VALUES(?,?,?,?,?,?,'pending')",
          )
          .run(projectId, tenantId, environment, digest, actor, new Date().toISOString());
      } else {
        if (state.review?.status !== 'pending')
          throw new InputError('No pending setup review.', 409);
        if (state.review.requestedBy === actor)
          throw new InputError('Independent reviewer required.', 403);
        this.db
          .prepare(
            'UPDATE onboarding_reviews SET status=?,decidedBy=?,decidedAt=? WHERE project=? AND tenant=? AND environment=? AND digest=?',
          )
          .run(
            action === 'approve' ? 'approved' : 'rejected',
            actor,
            new Date().toISOString(),
            projectId,
            tenantId,
            environment,
            digest,
          );
      }
      const result = this.onboardingReview(projectId, tenantId, environment);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  environmentSetup(projectId: string, tenantId: string, environment: Environment): TenantSetup {
    this.tenant(projectId, tenantId);
    const rows = this.db
      .prepare(
        'SELECT domain, revision, settings FROM environment_setup WHERE project_id = ? AND tenant_id = ? AND environment = ?',
      )
      .all(projectId, tenantId, environment) as {
      domain: DomainId;
      revision: number;
      settings: string;
    }[];
    return Object.fromEntries(
      rows.map(({ domain, revision, settings }) => [
        domain,
        { revision, values: JSON.parse(settings) as SetupValues },
      ]),
    );
  }

  saveEnvironmentSetup(
    projectId: string,
    tenantId: string,
    environment: Environment,
    domain: DomainId,
    revision: number,
    values: SetupValues,
  ): SetupDraft {
    this.tenant(projectId, tenantId);
    const settings = JSON.stringify(values);
    const result =
      revision === 0
        ? this.db
            .prepare(
              `
        INSERT INTO environment_setup (project_id, tenant_id, environment, domain, revision, settings)
        VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(project_id, tenant_id, environment, domain) DO NOTHING
      `,
            )
            .run(projectId, tenantId, environment, domain, settings)
        : this.db
            .prepare(
              `
        UPDATE environment_setup SET settings = ?, revision = revision + 1
        WHERE project_id = ? AND tenant_id = ? AND environment = ? AND domain = ? AND revision = ?
      `,
            )
            .run(settings, projectId, tenantId, environment, domain, revision);
    if (!result.changes)
      throw new InputError('This setup changed elsewhere. Reload it before editing.', 409);
    return { revision: revision + 1, values };
  }

  appendConsoleAudit(event: Omit<ConsoleAuditEvent, 'id' | 'at'>) {
    this.db
      .prepare(
        'INSERT INTO console_audit (at, actor, method, action, project, tenant, environment, status, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        new Date().toISOString(),
        event.actor,
        event.method,
        event.action,
        event.project,
        event.tenant,
        event.environment,
        event.status,
        event.requestId,
      );
  }

  consoleAudit(filters: import('./audit-repository.js').AuditFilters = {}): ConsoleAuditEvent[] {
    const predicates: string[] = [];
    const values: (string | number)[] = [];
    if (filters.actor !== undefined) {
      predicates.push('actor = ?');
      values.push(filters.actor);
    }
    if (filters.project !== undefined) {
      predicates.push('project = ?');
      values.push(filters.project);
    }
    for (const field of ['tenant', 'environment', 'action', 'requestId'] as const) {
      const value = filters[field];
      if (value !== undefined) {
        predicates.push((field === 'requestId' ? 'request_id' : field) + ' = ?');
        values.push(value);
      }
    }
    if (filters.status === 'intent') predicates.push('status IS NULL');
    else if (filters.status !== undefined) {
      predicates.push('status = ?');
      values.push(filters.status);
    }
    if (filters.before !== undefined) {
      predicates.push('id < ?');
      values.push(filters.before);
    }
    const where = predicates.length ? ' WHERE ' + predicates.join(' AND ') : '';
    return this.db
      .prepare(
        'SELECT id, at, actor, method, action, project, tenant, environment, status, request_id AS requestId FROM console_audit' +
          where +
          ' ORDER BY id DESC LIMIT 200',
      )
      .all(...values) as unknown as ConsoleAuditEvent[];
  }

  syncStarter(manifest: StarterManifest) {
    reconcileStarter(this.db, this, manifest);
  }

  /** Explicit local fixture composition; never enabled automatically. */
  createDevelopmentOtaRollout(storage:Parameters<typeof createFixtureOtaRollout>[1],bindings:Parameters<typeof createFixtureOtaRollout>[2]){
    return createFixtureOtaRollout(this.db,storage,bindings);
  }
  close() {
    this.db.close();
  }
}
