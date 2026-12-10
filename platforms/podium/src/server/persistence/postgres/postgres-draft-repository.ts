import type { DraftRepository } from '../../draft-repository.js';
import type { ConfigPair, Tenant, ProjectSummary } from '../../../contracts.js';
import {
  domainId,
  type TenantSetup,
  type DomainId,
  type SetupValues,
} from '../../../onboarding.js';
import { isEnvironment, type Environment } from '../../../environments.js';
import { InputError } from '../../input.js';
import { validatePair } from '../../tenants/platform-config.js';
import { setupValues } from '../../setup/values.js';
import { createPostgresPlatformRepository } from '../../postgres-platform-repository.js';
import { pgTransaction, type PgPool, type PgQuery } from '../../postgres-repository.js';
const key = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const id = (v: string) => {
  if (!key.test(v)) throw new InputError('Invalid project or tenant key.');
  return v;
};
const rev = (v: unknown, zero = false) => {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  if (
    typeof n !== 'number' ||
    !Number.isSafeInteger(n) ||
    n < (zero ? 0 : 1) ||
    n >= Number.MAX_SAFE_INTEGER
  )
    throw new InputError('Invalid revision.');
  return n;
};
const name = (v: unknown) => {
  if (typeof v !== 'string' || !v.trim() || v.length > 100) throw new InputError('Invalid name.');
  return v;
};
const scope = (projectId: string, tenantId: string, environment: Environment) => ({
  projectId: id(projectId),
  tenantId: id(tenantId),
  environment,
});
const conflict = (message: string): never => {
  throw new InputError(message, 409);
};
function tenant(row: Record<string, unknown> | undefined): Tenant {
  if (!row) throw new InputError('Tenant not found in this project.', 404);
  if (typeof row.id !== 'string' || typeof row.config_source !== 'string')
    throw Error('Tenant configuration projection unavailable');
  const config = validatePair(JSON.parse(row.config_source));
  return { ...config, id: id(row.id), name: name(row.name), revision: rev(row.revision) };
}
/** Same draft contract as the active SQLite route adapter. Standalone PostgreSQL only:
 * do not select it in a Console whose other domains still read SQLite. */
export function postgresDraftRepository(pool: PgPool): DraftRepository {
  const platform = createPostgresPlatformRepository(pool);
  const tenantSelect =
    'SELECT id,name,revision,config_source FROM console_pg_tenants WHERE project_id=$1 AND id=$2 AND config_source IS NOT NULL AND config=config_source::jsonb';
  const readTenant = async (c: PgQuery, p: string, t: string) =>
    tenant((await c.query(tenantSelect, [id(p), id(t)])).rows[0]);
  async function lock(c: PgQuery, p: string, t: string) {
    if (
      !(
        await c.query(
          'SELECT id FROM console_pg_tenants WHERE project_id=$1 AND id=$2 FOR UPDATE',
          [id(p), id(t)],
        )
      ).rows.length
    )
      throw new InputError('Tenant not found.', 404);
  }
  async function setupRead(p: string, t: string, e?: Environment): Promise<TenantSetup> {
    if (e !== undefined && !isEnvironment(e)) throw new InputError('Invalid environment.');
    return pgTransaction(pool, async (c) => {
      await lock(c, p, t);
      const rows = (
        await c.query(
          e === undefined
            ? 'SELECT domain,revision,settings FROM console_pg_tenant_setup WHERE project_id=$1 AND tenant_id=$2'
            : 'SELECT domain,revision,settings FROM console_pg_environment_setup WHERE project_id=$1 AND tenant_id=$2 AND environment=$3',
          e === undefined ? [p, t] : [p, t, e],
        )
      ).rows;
      const result: TenantSetup = {};
      for (const row of rows) {
        if (
          typeof row.domain !== 'string' ||
          !domainId(row.domain) ||
          typeof row.settings !== 'string'
        )
          throw Error('Invalid persisted setup domain');
        result[row.domain] = {
          revision: rev(row.revision),
          values: setupValues(row.domain, JSON.parse(row.settings)),
        };
      }
      return result;
    });
  }
  async function setupSave(
    p: string,
    t: string,
    d: DomainId,
    expected: number,
    values: SetupValues,
    e?: Environment,
  ) {
    rev(expected, true);
    if (!domainId(d) || (e !== undefined && !isEnvironment(e)))
      throw new InputError('Invalid setup scope.');
    const clean = setupValues(d, values),
      raw = JSON.stringify(clean);
    return pgTransaction(pool, async (c) => {
      await lock(c, p, t);
      const table = e === undefined ? 'console_pg_tenant_setup' : 'console_pg_environment_setup';
      const fields =
        e === undefined
          ? ['project_id', 'tenant_id', 'domain']
          : ['project_id', 'tenant_id', 'environment', 'domain'];
      const params = e === undefined ? [p, t, d] : [p, t, e, d],
        n = params.length;
      const r =
        expected === 0
          ? await c.query(
              'INSERT INTO ' +
                table +
                '(' +
                fields.join(',') +
                ',revision,settings) VALUES(' +
                params.map((_, i) => '$' + (i + 1)).join(',') +
                ',1,$' +
                (n + 1) +
                ') ON CONFLICT DO NOTHING',
              [...params, raw],
            )
          : await c.query(
              'UPDATE ' +
                table +
                ' SET revision=revision+1,settings=$' +
                (n + 1) +
                ' WHERE ' +
                fields.map((k, i) => k + '=$' + (i + 1)).join(' AND ') +
                ' AND revision=$' +
                (n + 2),
              [...params, raw, expected],
            );
      if (r.rowCount !== 1)
        return conflict('This setup changed elsewhere. Reload it before editing.');
      return { revision: expected + 1, values: clean };
    });
  }
  return {
    async projects() {
      const rows = (
        await pool.query(
          'SELECT p.id AS project_id,p.name AS project_name,t.id AS tenant_id,t.name AS tenant_name FROM console_pg_projects p LEFT JOIN console_pg_tenants t ON t.project_id=p.id ORDER BY p.name,p.id,t.name,t.id LIMIT 100001',
        )
      ).rows;
      if (rows.length > 100000) throw new InputError('Directory exceeds response bound.', 503);
      const grouped = new Map<string, ProjectSummary>();
      for (const r of rows) {
        const p = id(String(r.project_id));
        let entry = grouped.get(p);
        if (!entry) {
          entry = { id: p, name: name(r.project_name), tenants: [] };
          grouped.set(p, entry);
        }
        if (r.tenant_id !== null)
          entry.tenants.push({ id: id(String(r.tenant_id)), name: name(r.tenant_name) });
      }
      return [...grouped.values()];
    },
    async project(p) {
      const row = (await pool.query('SELECT id,name FROM console_pg_projects WHERE id=$1', [id(p)]))
        .rows[0];
      if (!row) throw new InputError('Project not found.', 404);
      return { id: p, name: name(row.name) };
    },
    async addProject(p) {
      id(p.id);
      name(p.name);
      if (
        (
          await pool.query(
            'INSERT INTO console_pg_projects(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING',
            [p.id, p.name],
          )
        ).rowCount !== 1
      )
        return conflict('Project key already in use.');
      return p;
    },
    async renameProject(p, expected, next) {
      id(p);
      name(expected);
      name(next);
      if (
        (
          await pool.query(
            'UPDATE console_pg_projects SET name=$3,revision=revision+1 WHERE id=$1 AND name=$2 AND NOT EXISTS(SELECT 1 FROM console_pg_sample_imports WHERE project_id=$1)',
            [p, expected, next],
          )
        ).rowCount !== 1
      )
        return conflict('Project changed or is managed by Starter discovery.');
      return { id: p, name: next };
    },
    tenant: (p, t) => readTenant(pool, p, t),
    async addTenant(p, t, pair) {
      id(p);
      id(t.id);
      name(t.name);
      const config = validatePair(pair),
        raw = JSON.stringify(config);
      return pgTransaction(pool, async (c) => {
        if (
          !(await c.query('SELECT id FROM console_pg_projects WHERE id=$1 FOR KEY SHARE', [p])).rows
            .length
        )
          throw new InputError('Project not found.', 404);
        if (
          (
            await c.query(
              'INSERT INTO console_pg_tenants(project_id,id,name,config,config_source) VALUES($1,$2,$3,$4::text::jsonb,$4) ON CONFLICT DO NOTHING',
              [p, t.id, t.name, raw],
            )
          ).rowCount !== 1
        )
          return conflict('Tenant key already in use.');
        return readTenant(c, p, t.id);
      });
    },
    async renameTenant(p, t, expected, next) {
      rev(expected);
      name(next);
      return pgTransaction(pool, async (c) => {
        await lock(c, p, t);
        if (
          (
            await c.query(
              'UPDATE console_pg_tenants SET name=$4,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3 AND NOT EXISTS(SELECT 1 FROM console_pg_sample_imports WHERE project_id=$1 AND tenant_id=$2)',
              [p, t, expected, next],
            )
          ).rowCount !== 1
        )
          return conflict('Tenant changed or is managed by Starter discovery.');
        return readTenant(c, p, t);
      });
    },
    async saveTenant(p, t, expected, pair) {
      rev(expected);
      const raw = JSON.stringify(validatePair(pair));
      return pgTransaction(pool, async (c) => {
        await lock(c, p, t);
        if (
          (
            await c.query(
              'UPDATE console_pg_tenants SET config=$4::text::jsonb,config_source=$4,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3',
              [p, t, expected, raw],
            )
          ).rowCount !== 1
        )
          return conflict('This draft changed elsewhere.');
        return readTenant(c, p, t);
      });
    },
    setup: (p, t) => setupRead(p, t),
    environmentSetup: (p, t, e) => setupRead(p, t, e),
    saveSetup: (p, t, d, r, v) => setupSave(p, t, d, r, v),
    saveEnvironmentSetup: (p, t, e, d, r, v) => setupSave(p, t, d, r, v, e),
    environmentPlatform: async (p, t, e) => (await platform.read(scope(p, t, e))).draft,
    platformPromotion: (p, t, e) => platform.promotion(scope(p, t, e)),
    saveEnvironmentPlatform: (p, t, e, r, v) => platform.save(scope(p, t, e), r, v),
    platformReview: (p, t, e) => platform.read(scope(p, t, e)),
    reviewPlatform: (p, t, e, a, d, action) => platform.review(scope(p, t, e), a, d, action),
    promotePlatform: (p, t, target, source, d, r, v, a) =>
      platform.promote(scope(p, t, target), source, d, r, v, a),
  };
}
