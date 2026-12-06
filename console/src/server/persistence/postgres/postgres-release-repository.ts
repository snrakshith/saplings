import { createHash, randomUUID } from 'node:crypto';
import type { ConsoleSoftwareRelease, ConsoleSoftwareReleaseEvent } from '@saplings/types/console';
import { pgTransaction, type PgPool, type PgQuery } from './postgres-repository.js';
import { validReleaseVersion } from '../../software-releases.js';
import { InputError } from '../../input.js';
import type { ReleaseRepository, ReleaseDraft } from '../../release-repository.js';

const hash = (v: string) => createHash('sha256').update(v).digest('hex');
const columns =
  'id,project_id AS "projectId",name,version,owner,profile,digest,file_count AS "fileCount",revision,status,created_by AS "createdBy",created_at_source AS "createdAt",decided_by AS "decidedBy",decided_at_source AS "decidedAt"';
const fail = (s: string, status = 409): never => {
  throw new InputError(s, status);
};
function integer(v: unknown, min = 0) {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isSafeInteger(n) || n < min)
    throw Error('Invalid release metadata');
  return n;
}
function projectRow(row: Record<string, unknown> | undefined): ConsoleSoftwareRelease {
  if (!row) return fail('Release not found.', 404);
  if (
    typeof row.createdAt !== 'string' ||
    !['draft', 'published', 'archived'].includes(String(row.status))
  )
    throw Error('Incomplete release projection');
  return {
    ...row,
    fileCount: integer(row.fileCount),
    revision: integer(row.revision, 1),
  } as unknown as ConsoleSoftwareRelease;
}
const appCondition =
  "a.project_id=r.project_id AND a.release_id=r.id AND (a.state<>'archived' OR EXISTS(SELECT 1 FROM console_pg_release_operations o WHERE o.project_id=a.project_id AND o.app_id=a.id AND o.state='active'))";
const componentCondition =
  "d.project_id=r.project_id AND target.name=r.name AND target.owner=r.owner AND source.status='active' AND NOT EXISTS(SELECT 1 FROM console_pg_releases other WHERE other.project_id=r.project_id AND other.name=r.name AND other.owner=r.owner AND other.id<>r.id AND other.status='published')";

/** All release and reference writes must serialize on this project lock. This
 * is a contract for the eventual PostgreSQL-native team/catalog/application
 * repositories. Staged projections never authorize mutation. */
export async function lockReleaseAuthority(c: PgQuery, project: string) {
  if (
    !(await c.query('SELECT id FROM console_pg_projects WHERE id=$1 FOR UPDATE', [project])).rows
      .length
  )
    fail('Project not found.', 404);
  const authority = (
    await c.query(
      'SELECT state FROM console_pg_release_authorities WHERE project_id=$1 FOR UPDATE',
      [project],
    )
  ).rows[0];
  if (authority?.state !== 'authoritative')
    fail('Authoritative release dependencies not available.', 503);
}
export function postgresReleaseRepository(
  pool: PgPool,
  clock = () => new Date().toISOString(),
): ReleaseRepository {
  const read = async (c: PgQuery, p: string, id: string) =>
    projectRow(
      (
        await c.query(
          'SELECT ' + columns + ' FROM console_pg_releases WHERE project_id=$1 AND id=$2',
          [p, id],
        )
      ).rows[0],
    );
  async function owner(c: PgQuery, p: string, id: string) {
    if (
      !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) ||
      !(
        await c.query('SELECT id FROM console_pg_release_teams WHERE project_id=$1 AND id=$2', [
          p,
          id,
        ])
      ).rows.length
    )
      fail('Release owner must be a registered team in this project.');
  }
  async function source(c: PgQuery, p: string, id: string) {
    const row = (
      await c.query(
        'SELECT ' + columns + ',plan FROM console_pg_releases WHERE project_id=$1 AND id=$2',
        [p, id],
      )
    ).rows[0];
    const { plan, ...meta } = row ?? {};
    const release = projectRow(row ? meta : undefined);
    if (typeof plan !== 'string') return fail('Source unavailable for this legacy release.', 404);
    if (hash(plan) !== release.digest) return fail('Release source integrity mismatch.');
    return { release, plan: JSON.parse(plan) as unknown };
  }
  async function event(
    c: PgQuery,
    p: string,
    id: string,
    rev: number,
    action: string,
    actor: string,
    at: string,
  ) {
    await c.query(
      'INSERT INTO console_pg_release_events(project_id,release_id,revision,action,actor,at,at_source) VALUES($1,$2,$3,$4,$5,$6::text::timestamptz,$6)',
      [p, id, rev, action, actor, at],
    );
  }
  async function preflight(c: PgQuery, p: string, id: string) {
    const release = await read(c, p, id);
    const apps = (
      await c.query(
        'SELECT a.id,a.state FROM console_pg_releases r JOIN console_pg_release_apps a ON ' +
          appCondition +
          ' WHERE r.project_id=$1 AND r.id=$2 ORDER BY a.id LIMIT 51',
        [p, id],
      )
    ).rows;
    const components = (
      await c.query(
        'SELECT source.id,source.name FROM console_pg_releases r JOIN console_pg_release_dependencies d ON d.project_id=r.project_id JOIN console_pg_release_components target ON target.project_id=d.project_id AND target.id=d.target_id JOIN console_pg_release_components source ON source.project_id=d.project_id AND source.id=d.source_id WHERE ' +
          componentCondition +
          " AND r.project_id=$1 AND r.id=$2 AND r.status='published' ORDER BY source.id LIMIT 51",
        [p, id],
      )
    ).rows;
    return {
      revision: release.revision,
      allowed: release.status !== 'archived' && !apps.length && !components.length,
      applications: apps.slice(0, 50),
      components: components.slice(0, 50),
      truncated: apps.length > 50 || components.length > 50,
    };
  }
  return {
    async list(p, after = '') {
      const rows = (
        await pool.query(
          'SELECT ' +
            columns +
            ' FROM console_pg_releases WHERE project_id=$1 AND id>$2 ORDER BY id LIMIT 51',
          [p, after],
        )
      ).rows;
      const items = rows.slice(0, 50).map(projectRow);
      return { items, next: rows.length > 50 ? items[49]!.id : null };
    },
    async create(p, actor, draft: ReleaseDraft, plan) {
      if (
        !validReleaseVersion(draft.version) ||
        !Number.isSafeInteger(draft.fileCount) ||
        draft.fileCount < 0 ||
        !/^[a-f0-9]{64}$/.test(draft.digest) ||
        !actor ||
        actor.length > 200 ||
        !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(draft.name) ||
        draft.name.length > 64 ||
        !/^(?:category\/)?[a-z0-9][a-z0-9-]{0,63}$/.test(draft.profile)
      )
        fail('Invalid release metadata.', 400);
      const raw = plan === undefined ? null : JSON.stringify(plan);
      if (
        raw !== null &&
        (typeof raw !== 'string' ||
          hash(raw) !== draft.digest ||
          Buffer.byteLength(raw) > 32 * 1024 * 1024 ||
          !Array.isArray((plan as { files?: unknown[] })?.files) ||
          (plan as { files: unknown[] }).files.length !== draft.fileCount)
      )
        fail('Release source integrity mismatch.');
      return pgTransaction(pool, async (c) => {
        await lockReleaseAuthority(c, p);
        await owner(c, p, draft.owner);
        const id = randomUUID(),
          at = clock();
        const result = await c.query(
          "INSERT INTO console_pg_releases(project_id,id,name,version,owner,profile,digest,plan,created_by,status,file_count,created_at_source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10,$11) ON CONFLICT(project_id,name,version) DO NOTHING",
          [
            p,
            id,
            draft.name,
            draft.version,
            draft.owner,
            draft.profile,
            draft.digest,
            raw,
            actor,
            draft.fileCount,
            at,
          ],
        );
        if (result.rowCount !== 1) fail('This release version already exists.');
        await event(c, p, id, 1, 'create', actor, at);
        return read(c, p, id);
      });
    },
    source: (p, id) => source(pool, p, id),
    async history(p, id, after = 0) {
      if (!Number.isSafeInteger(after) || after < 0) fail('Invalid release history cursor.', 400);
      await read(pool, p, id);
      const rows = (
        await pool.query(
          'SELECT revision,action,actor,at_source AS at FROM console_pg_release_events WHERE project_id=$1 AND release_id=$2 AND revision>$3 ORDER BY revision LIMIT 51',
          [p, id, after],
        )
      ).rows;
      const items = rows.slice(0, 50).map((r) => {
        if (typeof r.at !== 'string') throw Error('Incomplete release event projection');
        return { ...r, revision: integer(r.revision, 1) } as unknown as ConsoleSoftwareReleaseEvent;
      });
      return { items, next: rows.length > 50 ? items[49]!.revision : null };
    },
    archivePreflight: (p, id) =>
      pgTransaction(pool, async (c) => {
        await lockReleaseAuthority(c, p);
        return preflight(c, p, id);
      }),
    transition: (p, id, actor, revision, action) =>
      pgTransaction(pool, async (c) => {
        if (
          !Number.isSafeInteger(revision) ||
          revision < 1 ||
          !['publish', 'archive'].includes(action) ||
          !actor ||
          actor.length > 200
        )
          fail('Invalid release transition.', 400);
        await lockReleaseAuthority(c, p);
        const current = await read(c, p, id);
        if (
          current.revision !== revision ||
          current.status === 'archived' ||
          (action === 'publish' && current.status !== 'draft')
        )
          fail('Release changed or invalid transition.');
        if (action === 'publish') {
          if (current.createdBy === actor) fail('Independent release publisher required.', 403);
          await owner(c, p, current.owner);
          await source(c, p, id);
        } else if (!(await preflight(c, p, id)).allowed)
          fail('Active release references prevent archival.');
        const at = clock(),
          status = action === 'publish' ? 'published' : 'archived';
        if (
          (
            await c.query(
              'UPDATE console_pg_releases SET status=$4,revision=revision+1,decided_by=$5,decided_at_source=$6 WHERE project_id=$1 AND id=$2 AND revision=$3',
              [p, id, revision, status, actor, at],
            )
          ).rowCount !== 1
        )
          fail('Release changed.');
        await event(c, p, id, revision + 1, action, actor, at);
        return read(c, p, id);
      }),
  };
}
