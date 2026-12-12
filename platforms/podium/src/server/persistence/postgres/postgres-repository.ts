import { createHash, randomUUID } from 'node:crypto';
import type { SharedRateLimit } from '../../shared-rate-limit.js';
import {
  sessionHandleKey,
  sessionInventoryItem,
  type BrowserEntries,
  type BrowserStateStore,
  type SessionInventoryItem,
} from '../../browser-state.js';
import {
  browserKeyring,
  openState,
  sealState,
  stateDigest,
  openStateDigest,
  sealStateDigest,
  type Keyring,
} from '../../browser-keyring.js';
import type { Migration } from '../../storage-migrations.js';
import { InputError } from '../../input.js';
import {
  decodePersonalSettings,
  defaultPersonalSettings,
  personalSettingsKey,
  validatePersonalSettings,
  type PersonalSettingsRepository,
} from '../../personal-settings.js';
import {postgresAltairServiceMigration} from './postgres-altair-service-migration.js';
import {postgresRuntimeIntegrityMigration} from './postgres-runtime-integrity-migration.js';
import {postgresMobileProfileMigration} from './postgres-mobile-profile-migration.js';
import {postgresWebsiteDiagnosticsMigration} from './postgres-website-diagnostics-migration.js';
import {postgresPreviewLifecycleMigration} from './postgres-preview-lifecycle-migration.js';
import {postgresRuntimeScopeMigration} from './postgres-runtime-scope-migration.js';
import {postgresWebsiteAwsMigration} from './postgres-website-aws-migration.js';
import {postgresDeliveryOutboxMigration} from './postgres-delivery-outbox-migration.js';
import { postgresWebsiteLogsMigration } from './postgres-website-logs-migration.js';
import { postgresWebsitePreviewMigration } from './postgres-website-preview-migration.js';
import { postgresWebsiteEventsMigration } from './postgres-website-events-migration.js';
import { postgresRuntimeMigration } from './postgres-runtime-migration.js';
import { postgresWebsiteMigration } from './postgres-website-migration.js';
import { postgresReleaseRepository } from './postgres-release-repository.js';

export interface PgQuery {
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}
export interface PgPool extends PgQuery {
  connect(): Promise<PgQuery & { release(): void }>;
}
export async function pgTransaction<T>(
  pool: PgPool,
  fn: (connection: PgQuery) => Promise<T>,
): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    try {
      const r = await fn(c);
      await c.query('COMMIT');
      return r;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  } finally {
    c.release();
  }
}
export const postgresMigrations: readonly Migration[] = [
  {
    version: 1,
    sql: `
CREATE TABLE IF NOT EXISTS console_pg_projects(id text PRIMARY KEY,name text NOT NULL,revision bigint NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS console_pg_tenants(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,name text NOT NULL,config jsonb NOT NULL,revision bigint NOT NULL DEFAULT 1,PRIMARY KEY(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_grants(id text PRIMARY KEY,metadata jsonb NOT NULL,digest text NOT NULL UNIQUE,expires bigint NOT NULL,revoked bigint,revision bigint NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS console_pg_releases(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,name text NOT NULL,version text NOT NULL,owner text NOT NULL,profile text NOT NULL,digest text NOT NULL,plan text NOT NULL,created_by text NOT NULL,status text NOT NULL CHECK(status IN ('draft','published','archived')),revision bigint NOT NULL DEFAULT 1,PRIMARY KEY(project_id,id),UNIQUE(project_id,name,version));
CREATE TABLE IF NOT EXISTS console_pg_release_events(project_id text NOT NULL,release_id text NOT NULL,revision bigint NOT NULL,action text NOT NULL,actor text NOT NULL,at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(project_id,release_id,revision),FOREIGN KEY(project_id,release_id) REFERENCES console_pg_releases(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_browser_state(scope text NOT NULL,kind text NOT NULL CHECK(kind IN ('session','pending')),id text NOT NULL,expires bigint NOT NULL,payload text NOT NULL,PRIMARY KEY(scope,kind,id));
CREATE INDEX IF NOT EXISTS console_pg_browser_expiry ON console_pg_browser_state(scope,expires);
CREATE TABLE IF NOT EXISTS console_pg_rate_windows(scope text NOT NULL,subject text NOT NULL,"window" bigint NOT NULL,hits bigint NOT NULL,PRIMARY KEY(scope,subject,"window"));
`,
  },
  {
    version: 2,
    sql: `
CREATE TABLE IF NOT EXISTS console_pg_principal_epochs(scope text NOT NULL,subject_digest text NOT NULL,epoch bigint NOT NULL CHECK(epoch>0),PRIMARY KEY(scope,subject_digest));
CREATE TABLE IF NOT EXISTS console_pg_revoked_sessions(scope text NOT NULL,id text NOT NULL,expires bigint NOT NULL,PRIMARY KEY(scope,id));
CREATE INDEX IF NOT EXISTS console_pg_revoked_expiry ON console_pg_revoked_sessions(scope,expires);
CREATE INDEX IF NOT EXISTS console_pg_rate_expiry ON console_pg_rate_windows(scope,"window");
`,
  },
  {
    version: 3,
    sql: `
ALTER TABLE console_pg_tenants ADD COLUMN IF NOT EXISTS config_source text;
CREATE TABLE IF NOT EXISTS console_pg_sample_imports(project_id text NOT NULL,tenant_id text NOT NULL,revisions text NOT NULL CHECK(jsonb_typeof(revisions::jsonb)='object'),PRIMARY KEY(project_id,tenant_id),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_tenant_setup(project_id text NOT NULL,tenant_id text NOT NULL,domain text NOT NULL,revision bigint NOT NULL,settings text NOT NULL CHECK(jsonb_typeof(settings::jsonb)='object'),PRIMARY KEY(project_id,tenant_id,domain),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_environment_setup(project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),domain text NOT NULL,revision bigint NOT NULL,settings text NOT NULL CHECK(jsonb_typeof(settings::jsonb)='object'),PRIMARY KEY(project_id,tenant_id,environment,domain),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_environment_platform(project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),revision bigint NOT NULL,config text NOT NULL CHECK(jsonb_typeof(config::jsonb)='object'),PRIMARY KEY(project_id,tenant_id,environment),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_platform_reviews(project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,digest text NOT NULL,revision bigint NOT NULL,requested_by text NOT NULL,requested_at text NOT NULL,status text NOT NULL CHECK(status IN ('pending','approved','rejected')),decided_by text,decided_at text,PRIMARY KEY(project_id,tenant_id,environment,digest),FOREIGN KEY(project_id,tenant_id,environment) REFERENCES console_pg_environment_platform(project_id,tenant_id,environment));
CREATE TABLE IF NOT EXISTS console_pg_platform_promotions(project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,target_revision bigint NOT NULL,source_environment text NOT NULL,source_revision bigint NOT NULL,source_digest text NOT NULL,actor text NOT NULL,created_at text NOT NULL,PRIMARY KEY(project_id,tenant_id,environment,target_revision),FOREIGN KEY(project_id,tenant_id,environment) REFERENCES console_pg_environment_platform(project_id,tenant_id,environment));
CREATE TABLE IF NOT EXISTS console_pg_migration_imports(id text PRIMARY KEY,source_digest text NOT NULL,manifest jsonb NOT NULL,imported_at timestamptz NOT NULL DEFAULT now());
`,
  },
  {
    version: 4,
    sql: `
ALTER TABLE console_pg_releases ALTER COLUMN plan DROP NOT NULL;
ALTER TABLE console_pg_releases ADD COLUMN IF NOT EXISTS file_count bigint;
ALTER TABLE console_pg_releases ADD COLUMN IF NOT EXISTS created_at_source text;
ALTER TABLE console_pg_releases ADD COLUMN IF NOT EXISTS decided_by text;
ALTER TABLE console_pg_releases ADD COLUMN IF NOT EXISTS decided_at_source text;
ALTER TABLE console_pg_release_events ADD COLUMN IF NOT EXISTS at_source text;
CREATE TABLE IF NOT EXISTS console_pg_emergency_requests(id text PRIMARY KEY,project text NOT NULL,environment text NOT NULL,requester text NOT NULL,reason text NOT NULL,expires bigint NOT NULL,approver text,grant_id text REFERENCES console_pg_grants(id),revoked bigint);
`,
  },
  {
    version: 5,
    sql: `
CREATE TABLE IF NOT EXISTS console_pg_release_authorities(project_id text PRIMARY KEY REFERENCES console_pg_projects(id),state text NOT NULL CHECK(state IN ('staged','authoritative')));
CREATE TABLE IF NOT EXISTS console_pg_release_teams(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,PRIMARY KEY(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_release_components(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,name text NOT NULL,owner text NOT NULL,status text NOT NULL CHECK(status IN ('active','archived')),PRIMARY KEY(project_id,id),UNIQUE(project_id,name));
CREATE TABLE IF NOT EXISTS console_pg_release_dependencies(project_id text NOT NULL,source_id text NOT NULL,target_id text NOT NULL,CHECK(source_id<>target_id),PRIMARY KEY(project_id,source_id,target_id),FOREIGN KEY(project_id,source_id) REFERENCES console_pg_release_components(project_id,id),FOREIGN KEY(project_id,target_id) REFERENCES console_pg_release_components(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_release_apps(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,release_id text,state text NOT NULL CHECK(state IN ('draft','ready','archived')),PRIMARY KEY(project_id,id),FOREIGN KEY(project_id,release_id) REFERENCES console_pg_releases(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_release_operations(project_id text NOT NULL,id text NOT NULL,app_id text NOT NULL,state text NOT NULL CHECK(state IN ('active','complete','cancelled')),PRIMARY KEY(project_id,id),FOREIGN KEY(project_id,app_id) REFERENCES console_pg_release_apps(project_id,id));
CREATE INDEX IF NOT EXISTS console_pg_release_apps_pin ON console_pg_release_apps(project_id,release_id);
CREATE INDEX IF NOT EXISTS console_pg_release_operations_app ON console_pg_release_operations(project_id,app_id,state);
CREATE INDEX IF NOT EXISTS console_pg_release_dependencies_target ON console_pg_release_dependencies(project_id,target_id);
`,
  },
  {
    version: 6,
    sql: `
CREATE TABLE IF NOT EXISTS console_pg_worker_leases(scope text PRIMARY KEY,owner text NOT NULL,fence bigint NOT NULL CHECK(fence>0),expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS console_pg_ingress_budget(scope text PRIMARY KEY,"window" bigint NOT NULL,hits bigint NOT NULL CHECK(hits>=0),maximum integer NOT NULL CHECK(maximum BETWEEN 1 AND 600));
`,
  },
  {
    version: 7,
    sql: `
CREATE FUNCTION console_pg_immutable_release_event() RETURNS trigger LANGUAGE plpgsql AS $
BEGIN RAISE EXCEPTION 'Release events are append-only'; END;
$;
CREATE TRIGGER console_pg_release_events_immutable BEFORE UPDATE OR DELETE ON console_pg_release_events FOR EACH ROW EXECUTE FUNCTION console_pg_immutable_release_event();
`,
  },
  {
    version: 8,
    sql: `
CREATE TABLE console_pg_audit_sequence(singleton boolean PRIMARY KEY CHECK(singleton),last_id bigint NOT NULL CHECK(last_id>=0));
INSERT INTO console_pg_audit_sequence VALUES(true,0);
CREATE TABLE console_pg_audit(id bigint PRIMARY KEY,at text NOT NULL,actor text NOT NULL,method text NOT NULL,action text NOT NULL,project text,tenant text,environment text,status integer,request_id text NOT NULL,CHECK(status IS NULL OR status BETWEEN 100 AND 599));
CREATE INDEX console_pg_audit_actor ON console_pg_audit(actor,id DESC);
CREATE INDEX console_pg_audit_project ON console_pg_audit(project,id DESC);
CREATE TABLE console_pg_audit_delivery(destination text PRIMARY KEY,cursor bigint NOT NULL DEFAULT 0 CHECK(cursor>=0));
CREATE FUNCTION console_pg_immutable_audit() RETURNS trigger LANGUAGE plpgsql AS $
BEGIN RAISE EXCEPTION 'Console audit is append-only'; END;
$;
CREATE TRIGGER console_pg_audit_immutable BEFORE UPDATE OR DELETE ON console_pg_audit FOR EACH ROW EXECUTE FUNCTION console_pg_immutable_audit();
`,
  },
  {
    version: 9,
    sql: `
CREATE TABLE console_pg_personal_settings(identity_key text PRIMARY KEY,revision bigint NOT NULL CHECK(revision>0),settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'));
`,
  },
  { version: 10, sql: postgresWebsiteMigration },
  { version: 11, sql: postgresRuntimeMigration },
  { version: 12, sql: postgresWebsiteEventsMigration },
  { version: 13, sql: postgresWebsitePreviewMigration },
  { version: 14, sql: postgresWebsiteLogsMigration },
  { version: 15, sql: postgresDeliveryOutboxMigration },
  { version: 16, sql: postgresWebsiteAwsMigration },
  { version: 17, sql: postgresRuntimeScopeMigration },
  { version: 18, sql: postgresPreviewLifecycleMigration },
  { version: 19, sql: postgresWebsiteDiagnosticsMigration },
  { version: 20, sql: postgresMobileProfileMigration },
  { version: 21, sql: postgresRuntimeIntegrityMigration },
  { version: 22, sql: postgresAltairServiceMigration },
];
export async function migratePostgres(pool: PgPool, migrations = postgresMigrations) {
  await pgTransaction(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(1800512)');
    await c.query(
      'CREATE TABLE IF NOT EXISTS console_pg_schema_versions(version integer PRIMARY KEY,digest text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const sorted = [...migrations].sort((a, b) => a.version - b.version);
    if (sorted.some((m, i) => m.version !== i + 1)) throw Error('Noncontiguous migrations.');
    const old = (
      await c.query('SELECT version,digest FROM console_pg_schema_versions ORDER BY version')
    ).rows;
    if (old.length > sorted.length) throw Error('Downgrade requires backup restore.');
    const digest = (sql: string) => createHash('sha256').update(sql).digest('hex');
    for (const [i, row] of old.entries()) {
      const migration = sorted[i];
      if (row.version !== migration?.version || row.digest !== digest(migration!.sql)) {
        if (
          migration &&
          [1, 2].includes(migration.version) &&
          row.version === migration.version &&
          row.digest === digest(migration.sql.replaceAll('"window"', 'window'))
        )
          throw Error(
            'Migration history mismatch: legacy unquoted WINDOW migration; reviewed restore/rehearsal required, never rewrite the ledger.',
          );
        throw Error('Migration history mismatch.');
      }
    }
    for (const m of sorted.slice(old.length)) {
      await c.query(m.sql);
      await c.query('INSERT INTO console_pg_schema_versions(version,digest) VALUES($1,$2)', [
        m.version,
        digest(m.sql),
      ]);
    }
  });
}
/** PostgreSQL repository parity. The host must qualify full cutover before enabling it. */
export function postgresPersonalSettings(pool: PgPool): PersonalSettingsRepository {
  return {
    async get(issuer, subject) {
      const row = (
        await pool.query(
          'SELECT revision,settings FROM console_pg_personal_settings WHERE identity_key=$1',
          [personalSettingsKey(issuer, subject)],
        )
      ).rows[0];
      return row
        ? decodePersonalSettings(Number(row.revision), row.settings)
        : defaultPersonalSettings();
    },
    async save(issuer, subject, input) {
      const key = personalSettingsKey(issuer, subject);
      const { revision, ...settings } = validatePersonalSettings(input);
      const next = revision + 1;
      const result =
        revision === 0
          ? await pool.query(
              'INSERT INTO console_pg_personal_settings(identity_key,revision,settings) VALUES($1,$2,$3::jsonb) ON CONFLICT DO NOTHING',
              [key, next, JSON.stringify(settings)],
            )
          : await pool.query(
              'UPDATE console_pg_personal_settings SET revision=$2,settings=$3::jsonb WHERE identity_key=$1 AND revision=$4',
              [key, next, JSON.stringify(settings), revision],
            );
      if (!result.rowCount) throw new InputError('Settings changed. Reload before saving.', 409);
      return { ...settings, revision: next };
    },
  };
}

export type ProjectRecord = { id: string; name: string };
export type TenantRecord = { project: string; id: string; name: string; config: unknown };
export type GrantRecord = {
  id: string;
  role: 'viewer' | 'editor' | 'operator';
  projects: string[];
  environments: string[];
  digest: string;
  expires: number;
};
export type ReleaseDraft = {
  project: string;
  name: string;
  version: string;
  owner: string;
  profile: string;
  digest: string;
  plan: unknown;
  actor: string;
};
export interface ConsoleRepository {
  getProject(id: string): Promise<Record<string, unknown> | undefined>;
  listProjects(
    projectIds: readonly string[],
    after?: string,
    limit?: number,
  ): Promise<{ items: Record<string, unknown>[]; next?: string }>;
  listTenants(
    project: string,
    after?: string,
    limit?: number,
  ): Promise<{ items: Record<string, unknown>[]; next?: string }>;
  renameTenant(project: string, id: string, expected: number, name: string): Promise<boolean>;
  saveTenantConfig(
    project: string,
    id: string,
    expected: number,
    config: unknown,
  ): Promise<boolean>;
  createProject(value: ProjectRecord): Promise<boolean>;
  renameProject(id: string, expected: number, name: string): Promise<boolean>;
  getTenant(project: string, id: string): Promise<Record<string, unknown> | undefined>;
  createTenant(value: TenantRecord): Promise<boolean>;
  updateTenant(value: TenantRecord, expected: number): Promise<boolean>;
  issueGrant(value: GrantRecord): Promise<boolean>;
  findGrant(digest: string, now: number): Promise<Record<string, unknown> | undefined>;
  revokeGrant(id: string, expected: number, now: number): Promise<boolean>;
  createRelease(value: ReleaseDraft): Promise<string>;
  getRelease(project: string, id: string): Promise<Record<string, unknown> | undefined>;
  transitionRelease(
    project: string,
    id: string,
    expected: number,
    actor: string,
    action: 'publish' | 'archive',
  ): Promise<boolean>;
}
const key = /^[a-z0-9][a-z0-9-]{0,63}$/;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const changed = (r: { rowCount: number | null }) => r.rowCount === 1;
function checkKey(id: string) {
  if (!key.test(id)) throw Error('Invalid repository key.');
}
function checkRevision(n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw Error('Invalid expected revision.');
}
export function createPostgresConsoleRepository(pool: PgPool): ConsoleRepository {
  const first = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
  const pageLimit = (n: number) => {
    if (!Number.isSafeInteger(n) || n < 1 || n > 100) throw Error('Invalid page limit');
    return n;
  };
  const page = (rows: Record<string, unknown>[], n: number) => ({
    items: rows.slice(0, n),
    next: rows.length > n ? String(rows[n - 1]!.id) : undefined,
  });
  return {
    async listProjects(ids, after = '', limit = 50) {
      pageLimit(limit);
      if (after) checkKey(after);
      if (!Array.isArray(ids) || ids.length > 100 || new Set(ids).size !== ids.length)
        throw Error('Invalid project scope');
      for (const id of ids) checkKey(id);
      if (!ids.length) return { items: [] };
      return page(
        (
          await pool.query(
            'SELECT id,name,revision FROM console_pg_projects WHERE id=ANY($1::text[]) AND id>$2 ORDER BY id LIMIT $3',
            [[...ids], after, limit + 1],
          )
        ).rows,
        limit,
      );
    },
    async listTenants(project, after = '', limit = 50) {
      checkKey(project);
      pageLimit(limit);
      if (after) checkKey(after);
      return page(
        (
          await pool.query(
            'SELECT id,project_id,name,revision FROM console_pg_tenants WHERE project_id=$1 AND id>$2 ORDER BY id LIMIT $3',
            [project, after, limit + 1],
          )
        ).rows,
        limit,
      );
    },
    async renameTenant(project, id, expected, name) {
      checkKey(project);
      checkKey(id);
      checkRevision(expected);
      return changed(
        await pool.query(
          'UPDATE console_pg_tenants SET name=$4,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3 AND NOT EXISTS (SELECT 1 FROM console_pg_sample_imports WHERE project_id=$1 AND tenant_id=$2)',
          [project, id, expected, name],
        ),
      );
    },
    async saveTenantConfig(project, id, expected, config) {
      checkKey(project);
      checkKey(id);
      checkRevision(expected);
      const raw = JSON.stringify(config);
      if (!raw) throw Error('Invalid configuration');
      return changed(
        await pool.query(
          'UPDATE console_pg_tenants SET config=$4::text::jsonb,config_source=$4::text,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3',
          [project, id, expected, raw],
        ),
      );
    },
    getProject: (id) => first('SELECT id,name,revision FROM console_pg_projects WHERE id=$1', [id]),
    async createProject(v) {
      checkKey(v.id);
      return changed(
        await pool.query(
          'INSERT INTO console_pg_projects(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [v.id, v.name],
        ),
      );
    },
    async renameProject(id, expected, name) {
      checkRevision(expected);
      return changed(
        await pool.query(
          'UPDATE console_pg_projects SET name=$3,revision=revision+1 WHERE id=$1 AND revision=$2 AND NOT EXISTS (SELECT 1 FROM console_pg_sample_imports WHERE project_id=$1)',
          [id, expected, name],
        ),
      );
    },
    getTenant: (p, id) =>
      first(
        'SELECT id,project_id,name,config,revision FROM console_pg_tenants WHERE project_id=$1 AND id=$2',
        [p, id],
      ),
    async createTenant(v) {
      checkKey(v.project);
      checkKey(v.id);
      return changed(
        await pool.query(
          'INSERT INTO console_pg_tenants(project_id,id,name,config,config_source) VALUES($1,$2,$3,$4::text::jsonb,$4::text) ON CONFLICT DO NOTHING',
          [v.project, v.id, v.name, JSON.stringify(v.config)],
        ),
      );
    },
    async updateTenant(v, expected) {
      checkRevision(expected);
      return changed(
        await pool.query(
          'UPDATE console_pg_tenants SET name=$4,config=$5::text::jsonb,config_source=$5::text,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3 AND (name=$4 OR NOT EXISTS (SELECT 1 FROM console_pg_sample_imports WHERE project_id=$1 AND tenant_id=$2))',
          [v.project, v.id, expected, v.name, JSON.stringify(v.config)],
        ),
      );
    },
    async issueGrant(v) {
      if (
        !/^[a-f0-9]{64}$/.test(v.digest) ||
        !['viewer', 'editor', 'operator'].includes(v.role) ||
        !v.projects.length ||
        v.projects.length > 100 ||
        !v.environments.length ||
        !Number.isSafeInteger(v.expires)
      )
        throw Error('Invalid grant.');
      return pgTransaction(pool, async (c) => {
        for (const p of v.projects) {
          checkKey(p);
          if (
            !(await c.query('SELECT id FROM console_pg_projects WHERE id=$1 FOR KEY SHARE', [p]))
              .rows.length
          )
            throw Error('Unknown project.');
        }
        const { digest, expires, ...metadata } = v;
        return changed(
          await c.query(
            'INSERT INTO console_pg_grants(id,metadata,digest,expires) VALUES($1,$2::jsonb,$3,$4) ON CONFLICT DO NOTHING',
            [v.id, JSON.stringify(metadata), digest, expires],
          ),
        );
      });
    },
    findGrant: (digest, now) =>
      first(
        'SELECT id,metadata,expires,revision FROM console_pg_grants WHERE digest=$1 AND revoked IS NULL AND expires>$2 AND NOT EXISTS(SELECT 1 FROM console_pg_emergency_requests WHERE grant_id=console_pg_grants.id)',
        [digest, now],
      ),
    async revokeGrant(id, expected, now) {
      checkRevision(expected);
      return changed(
        await pool.query(
          'UPDATE console_pg_grants SET revoked=$3,revision=revision+1 WHERE id=$1 AND revision=$2 AND revoked IS NULL',
          [id, expected, now],
        ),
      );
    },
    async createRelease(v) {
      const plan = v.plan as { files?: unknown[] } | undefined;
      if (!plan || !Array.isArray(plan.files)) throw Error('Canonical release files required.');
      return (
        await postgresReleaseRepository(pool).create(
          v.project,
          v.actor,
          {
            name: v.name,
            version: v.version,
            owner: v.owner,
            profile: v.profile,
            digest: v.digest,
            fileCount: plan.files.length,
          },
          v.plan,
        )
      ).id;
    },
    async getRelease(p, id) {
      const row = await first('SELECT * FROM console_pg_releases WHERE project_id=$1 AND id=$2', [
        p,
        id,
      ]);
      if (row && row.plan !== null && hash(String(row.plan)) !== row.digest)
        throw Error('Release source integrity mismatch.');
      return row;
    },
    async transitionRelease(p, id, expected, actor, action) {
      checkRevision(expected);
      try {
        await postgresReleaseRepository(pool).transition(p, id, actor, expected, action);
        return true;
      } catch (error) {
        if (
          (error as { status?: number }).status === 409 ||
          (error as { status?: number }).status === 404 ||
          (error as { status?: number }).status === 403
        )
          return false;
        throw error;
      }
    },
  };
}
/** Scope each policy by duration; fixed windows must not alias another policy. */
export function postgresRateLimit(pool: PgQuery, scope: string, now = Date.now): SharedRateLimit {
  if (!scope || scope.length > 200) throw Error('Invalid rate scope.');
  return {
    async check(key, maximum, windowMs) {
      if (
        !Number.isSafeInteger(maximum) ||
        maximum < 1 ||
        maximum >= Number.MAX_SAFE_INTEGER ||
        !Number.isSafeInteger(windowMs) ||
        windowMs < 1000 ||
        key.length > 128
      )
        throw Error('Invalid rate policy.');
      const time = now(),
        window = Math.floor(time / windowMs),
        policyScope = JSON.stringify([scope, windowMs]);
      if (!Number.isSafeInteger(time) || time < 0 || !Number.isSafeInteger((window + 1) * windowMs))
        throw Error('Invalid rate clock.');
      const r = await pool.query(
        'INSERT INTO console_pg_rate_windows(scope,subject,"window",hits) VALUES($1,$2,$3,1) ON CONFLICT(scope,subject,"window") DO UPDATE SET hits=least(console_pg_rate_windows.hits+1,$4) RETURNING hits',
        [policyScope, key, window, maximum + 1],
      );
      const hits = Number(r.rows[0]?.hits);
      if (!Number.isSafeInteger(hits) || hits < 1) throw Error('Rate store unavailable.');
      return { allowed: hits <= maximum, resetAt: (window + 1) * windowMs };
    },
  };
}
/** Bounded maintenance for one policy. Keep current and previous windows. */
export async function cleanupPostgresRateLimit(
  pool: PgQuery,
  scope: string,
  windowMs: number,
  now: number,
  limit = 500,
) {
  if (
    !scope ||
    scope.length > 200 ||
    !Number.isSafeInteger(windowMs) ||
    windowMs < 1000 ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 1000
  )
    throw Error('Invalid rate cleanup.');
  const r = await pool.query(
    'DELETE FROM console_pg_rate_windows WHERE (scope,subject,"window") IN (SELECT scope,subject,"window" FROM console_pg_rate_windows WHERE scope=$1 AND "window"<$2 ORDER BY "window",subject LIMIT $3)',
    [JSON.stringify([scope, windowMs]), Math.floor(now / windowMs) - 1, limit],
  );
  return r.rowCount ?? 0;
}
type Kind = keyof BrowserEntries;
export interface DurableBrowserState {
  get<K extends Kind>(kind: K, id: string, now: number): Promise<BrowserEntries[K] | undefined>;
  take<K extends Kind>(kind: K, id: string, now: number): Promise<BrowserEntries[K] | undefined>;
  put<K extends Kind>(kind: K, id: string, entry: BrowserEntries[K], now: number): Promise<boolean>;
  remove(kind: Kind, id: string): Promise<void>;
  rotate(id: string, nextId: string, now: number): Promise<boolean>;
  readonly durable?: boolean;
  principalEpoch(subject: string): Promise<number>;
  revokePrincipal(subject: string): Promise<void>;
  revokeSession(id: string, now: number): Promise<void>;
  listOwnSessions(currentId: string, now: number): Promise<SessionInventoryItem[]>;
  revokeOwnSession(currentId: string, handle: string, now: number): Promise<boolean>;
  renew(id: string, now: number, expires: number): Promise<boolean>;
  rotateSession(id: string, nextId: string, now: number): Promise<boolean>;
  cleanup?(now: number, limit: number): Promise<number>;
  ready?(): Promise<boolean>;
  rotateKeys?(now: number, limit: number): Promise<number>;
  keyHealth?(
    now: number,
  ): Promise<{ readable: boolean; active: number; predecessor: number; unreadable: number }>;
}
export function asyncBrowserState(store: BrowserStateStore): DurableBrowserState {
  return {
    durable: store.durable,
    async get(k, id, n) {
      return store.get(k, id, n);
    },
    async take(k, id, n) {
      return store.take(k, id, n);
    },
    async put(k, id, e, n) {
      return store.put(k, id, e, n);
    },
    async remove(k, id) {
      store.remove(k, id);
    },
    async rotate(id, next, n) {
      return store.rotateSession(id, next, n);
    },
    async rotateSession(id, next, n) {
      return store.rotateSession(id, next, n);
    },
    async principalEpoch(subject) {
      return store.principalEpoch(subject);
    },
    async revokePrincipal(subject) {
      store.revokePrincipal(subject);
    },
    async revokeSession(id, now) {
      store.revokeSession(id, now);
    },
    async listOwnSessions(id, now) {
      return store.listOwnSessions(id, now);
    },
    async revokeOwnSession(id, handle, now) {
      return store.revokeOwnSession(id, handle, now);
    },
    async renew(id, now, expires) {
      return store.renew(id, now, expires);
    },
    async cleanup(now, limit) {
      return store.cleanup?.(now, limit) ?? 0;
    },
    async ready() {
      return store.ready?.() ?? false;
    },
  };
}
export function postgresBrowserState(
  pool: PgPool,
  key: Keyring | Uint8Array,
  scope: string,
): DurableBrowserState {
  const ring = browserKeyring(key);
  if (!scope) throw Error('Missing state scope.');
  const read = async (c: PgQuery, k: Kind, id: string, lock = false) =>
    (
      await c.query(
        'SELECT expires,payload FROM console_pg_browser_state WHERE scope=$1 AND kind=$2 AND id=$3' +
          (lock ? ' FOR UPDATE' : ''),
        [scope, k, stateDigest(id)],
      )
    ).rows[0];
  function decode<K extends Kind>(
    k: K,
    id: string,
    row: Record<string, unknown> | undefined,
    now: number,
  ) {
    if (!row || Number(row.expires) <= now) return;
    return openState<BrowserEntries[K]>(
      ring,
      scope,
      k,
      id,
      Number(row.expires),
      String(row.payload),
    );
  }
  const remove = async (c: PgQuery, k: Kind, id: string) => {
    await c.query('DELETE FROM console_pg_browser_state WHERE scope=$1 AND kind=$2 AND id=$3', [
      scope,
      k,
      stateDigest(id),
    ]);
  };
  const insert = async (c: PgQuery, k: Kind, id: string, e: BrowserEntries[Kind]) =>
    changed(
      await c.query(
        'INSERT INTO console_pg_browser_state(scope,kind,id,expires,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
        [scope, k, stateDigest(id), e.expires, sealState(ring, scope, k, id, e.expires, e)],
      ),
    );
  const lockScope = (c: PgQuery) =>
    c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['browser:' + scope]);
  const epoch = async (c: PgQuery, subject: string) => {
    const n = Number(
      (
        await c.query(
          'SELECT epoch FROM console_pg_principal_epochs WHERE scope=$1 AND subject_digest=$2',
          [scope, stateDigest(subject)],
        )
      ).rows[0]?.epoch ?? 0,
    );
    if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid principal epoch');
    return n;
  };
  const revoked = async (c: PgQuery, id: string, now: number) =>
    (
      await c.query(
        'SELECT 1 FROM console_pg_revoked_sessions WHERE scope=$1 AND id=$2 AND expires>$3',
        [scope, stateDigest(id), now],
      )
    ).rows.length > 0;
  const tombstone = async (c: PgQuery, id: string, now: number) => {
    if (!id) return;
    await c.query(
      'INSERT INTO console_pg_revoked_sessions(scope,id,expires) VALUES($1,$2,$3) ON CONFLICT(scope,id) DO UPDATE SET expires=greatest(console_pg_revoked_sessions.expires,excluded.expires)',
      [scope, stateDigest(id), now + 3600000],
    );
    await remove(c, 'session', id);
  };
  const current = async (c: PgQuery, row: BrowserEntries['session']) =>
    !row.subject || row.principalEpoch === (await epoch(c, row.subject));
  const clean = async (c: PgQuery, now: number, limit: number) => {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 400)
      throw Error('Invalid cleanup limit');
    const a = await c.query(
      'DELETE FROM console_pg_browser_state WHERE (scope,kind,id) IN (SELECT scope,kind,id FROM console_pg_browser_state WHERE scope=$1 AND expires<=$2 ORDER BY expires,kind,id LIMIT $3)',
      [scope, now, limit],
    );
    const b = await c.query(
      'DELETE FROM console_pg_revoked_sessions WHERE (scope,id) IN (SELECT scope,id FROM console_pg_revoked_sessions WHERE scope=$1 AND expires<=$2 ORDER BY expires,id LIMIT $3)',
      [scope, now, Math.max(0, limit - (a.rowCount ?? 0))],
    );
    return (a.rowCount ?? 0) + (b.rowCount ?? 0);
  };
  const rotate = async (id: string, next: string, now: number) => {
    if (!id || !next || id === next) return false;
    return pgTransaction(pool, async (c) => {
      await lockScope(c);
      const entry = decode('session', id, await read(c, 'session', id, true), now);
      if (
        !entry ||
        !(await current(c, entry)) ||
        (await revoked(c, next, now)) ||
        !(await insert(c, 'session', next, entry))
      )
        return false;
      await tombstone(c, id, now);
      return true;
    });
  };
  // Active state is bounded to 200 rows of each kind. Read at most 401
  // to detect a corrupt/unsupported capacity, rather than scan indefinitely.
  const liveRows = async (c: PgQuery, now: number) =>
    (
      await c.query(
        'SELECT kind,id,expires,payload FROM console_pg_browser_state WHERE scope=$1 AND expires>$2 ORDER BY kind,id LIMIT 401',
        [scope, now],
      )
    ).rows;
  const decodeStored = (row: Record<string, unknown>) => {
    if (row.kind !== 'session' && row.kind !== 'pending') return undefined;
    return openStateDigest<BrowserEntries[Kind]>(
      ring,
      scope,
      row.kind,
      String(row.id),
      Number(row.expires),
      String(row.payload),
    );
  };
  const keyHealth = async (now: number) => {
    const rows = await liveRows(pool, now);
    let active = 0,
      predecessor = 0,
      unreadable = 0;
    for (const row of rows) {
      if (!decodeStored(row)) unreadable++;
      else if (String(row.payload).startsWith('v1.' + ring.active + '.')) active++;
      else predecessor++;
    }
    return { readable: unreadable === 0 && rows.length <= 400, active, predecessor, unreadable };
  };
  return {
    durable: true,
    async listOwnSessions(id, now) {
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        const actor = decode('session', id, await read(c, 'session', id), now);
        if (!actor?.subject || !(await current(c, actor))) return [];
        const rows = await liveRows(c, now);
        if (rows.length > 400) throw Error('Browser state capacity exceeded');
        const items: SessionInventoryItem[] = [];
        for (const row of rows) {
          if (row.kind !== 'session') continue;
          const entry = decodeStored(row) as BrowserEntries['session'] | undefined;
          if (!entry) throw Error('Browser state key mismatch');
          const item = sessionInventoryItem(entry, actor, now);
          if (item) items.push(item);
        }
        return items.sort((a, b) => Number(b.current) - Number(a.current) || b.expires - a.expires);
      });
    },
    async revokeOwnSession(id, handle, now) {
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        const actor = decode('session', id, await read(c, 'session', id, true), now);
        if (!actor?.subject || !(await current(c, actor))) return false;
        const rows = await liveRows(c, now);
        if (rows.length > 400) throw Error('Browser state capacity exceeded');
        for (const row of rows) {
          if (row.kind !== 'session') continue;
          const entry = decodeStored(row) as BrowserEntries['session'] | undefined;
          if (!entry) throw Error('Browser state key mismatch');
          const item = sessionInventoryItem(entry, actor, now);
          if (item?.handle !== handle || item.current || row.id === stateDigest(id)) continue;
          for (const hashedId of [String(row.id), stateDigest(sessionHandleKey(handle))])
            await c.query(
              'INSERT INTO console_pg_revoked_sessions(scope,id,expires) VALUES($1,$2,$3) ON CONFLICT(scope,id) DO UPDATE SET expires=greatest(console_pg_revoked_sessions.expires,excluded.expires)',
              [scope, hashedId, now + 3600000],
            );
          await c.query(
            "DELETE FROM console_pg_browser_state WHERE scope=$1 AND kind='session' AND id=$2",
            [scope, row.id],
          );
          return true;
        }
        return false;
      });
    },
    async keyHealth(now) {
      return keyHealth(now);
    },
    async rotateKeys(now, limit) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 400)
        throw Error('Invalid key rotation limit');
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        const rows = await liveRows(c, now);
        if (rows.length > 400) throw Error('Browser state capacity exceeded');
        // Verify every live record before changing any. A missing key is a no-go.
        const decoded = rows.map((row) => ({ row, value: decodeStored(row) }));
        if (decoded.some((x) => !x.value)) throw Error('Browser state key mismatch');
        let count = 0;
        for (const { row, value } of decoded) {
          if (count === limit) break;
          if (String(row.payload).startsWith('v1.' + ring.active + '.')) continue;
          const payload = sealStateDigest(
            ring,
            scope,
            String(row.kind),
            String(row.id),
            Number(row.expires),
            value,
          );
          if (
            !changed(
              await c.query(
                'UPDATE console_pg_browser_state SET payload=$4 WHERE scope=$1 AND kind=$2 AND id=$3',
                [scope, row.kind, row.id, payload],
              ),
            )
          )
            throw Error('Browser state changed');
          count++;
        }
        return count;
      });
    },
    async get(k, id, now) {
      return decode(k, id, await read(pool, k, id), now);
    },
    async take(k, id, now) {
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        const row = await read(c, k, id, true),
          entry = decode(k, id, row, now);
        // An instance missing the key must never consume another instance's valid callback.
        if (entry || (row && Number(row.expires) <= now)) await remove(c, k, id);
        return entry;
      });
    },
    async remove(k, id) {
      await pgTransaction(pool, async (c) => {
        await lockScope(c);
        await remove(c, k, id);
      });
    },
    async put(k, id, e, now) {
      if (!id || e.expires <= now) return false;
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        await clean(c, now, 400);
        if (
          k === 'session' &&
          ((await revoked(c, id, now)) || !(await current(c, e as BrowserEntries['session'])))
        )
          return false;
        if (k === 'session') {
          const handle = (e as BrowserEntries['session']).handle;
          if (handle && (await revoked(c, sessionHandleKey(handle), now))) return false;
        }
        const count = (
          await c.query(
            'SELECT count(*) AS total FROM console_pg_browser_state WHERE scope=$1 AND kind=$2',
            [scope, k],
          )
        ).rows[0];
        if (Number(count?.total) >= 200) return false;
        return insert(c, k, id, e);
      });
    },
    rotate,
    rotateSession: rotate,
    async principalEpoch(subject) {
      return epoch(pool, subject);
    },
    async revokePrincipal(subject) {
      await pgTransaction(pool, async (c) => {
        await lockScope(c);
        const n = await epoch(c, subject);
        if (n >= Number.MAX_SAFE_INTEGER) throw Error('Principal epoch exhausted');
        await c.query(
          'INSERT INTO console_pg_principal_epochs(scope,subject_digest,epoch) VALUES($1,$2,1) ON CONFLICT(scope,subject_digest) DO UPDATE SET epoch=console_pg_principal_epochs.epoch+1',
          [scope, stateDigest(subject)],
        );
      });
    },
    async revokeSession(id, now) {
      await pgTransaction(pool, async (c) => {
        await lockScope(c);
        await tombstone(c, id, now);
      });
    },
    async renew(id, now, expires) {
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        const row = decode('session', id, await read(c, 'session', id, true), now);
        if (!row?.subject || !(await current(c, row)) || !row.absoluteExpires || !row.accessExpires)
          return false;
        const next = Math.min(
          expires,
          row.absoluteExpires,
          row.refreshToken ? Infinity : row.accessExpires,
        );
        if (!Number.isSafeInteger(next) || next <= now) return false;
        return changed(
          await c.query(
            "UPDATE console_pg_browser_state SET expires=$3,payload=$4 WHERE scope=$1 AND kind='session' AND id=$2",
            [
              scope,
              stateDigest(id),
              next,
              sealState(ring, scope, 'session', id, next, { ...row, expires: next }),
            ],
          ),
        );
      });
    },
    async cleanup(now, limit) {
      return pgTransaction(pool, async (c) => {
        await lockScope(c);
        return clean(c, now, limit);
      });
    },
    async ready() {
      try {
        await pool.query('SELECT 1 FROM console_pg_principal_epochs LIMIT 1');
        await pool.query('SELECT 1 FROM console_pg_revoked_sessions LIMIT 1');
        await pool.query('SELECT 1 FROM console_pg_browser_state LIMIT 1');
        return (await keyHealth(Date.now())).readable;
      } catch {
        return false;
      }
    },
  };
}
