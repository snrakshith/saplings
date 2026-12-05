import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ConsoleSoftwareRelease } from '@saplings/types/console';
import { InputError } from './input.js';

const columns =
  'id, project_id AS projectId, name, version, owner, profile, digest, file_count AS fileCount, revision, status, created_by AS createdBy, created_at AS createdAt, decided_by AS decidedBy, decided_at AS decidedAt';

type Draft = Pick<
  ConsoleSoftwareRelease,
  'name' | 'version' | 'owner' | 'profile' | 'digest' | 'fileCount'
>;

/** Console-owned catalog metadata, not an application or deployment record. */
export class SoftwareReleaseStore {
  constructor(private readonly db: DatabaseSync) {}

  list(project: string, after?: string) {
    const rows = this.db
      .prepare(
        'SELECT ' +
          columns +
          ' FROM software_releases WHERE project_id = ? AND id > ? ORDER BY id LIMIT 51',
      )
      .all(project, after ?? '') as unknown as ConsoleSoftwareRelease[];
    const items = rows.slice(0, 50);
    return { items, next: rows.length > 50 ? items[49].id : null };
  }

  private get(project: string, id: string) {
    const row = this.db
      .prepare('SELECT ' + columns + ' FROM software_releases WHERE project_id = ? AND id = ?')
      .get(project, id) as unknown as ConsoleSoftwareRelease | undefined;
    if (!row) throw new InputError('Release not found.', 404);
    return row;
  }

  create(project: string, actor: string, draft: Draft, plan?: unknown) {
    const id = randomUUID();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = this.db
        .prepare(
          "INSERT INTO software_releases (project_id,id,name,version,owner,profile,digest,file_count,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,'draft',?,?) ON CONFLICT(project_id,name,version) DO NOTHING",
        )
        .run(
          project,
          id,
          draft.name,
          draft.version,
          draft.owner,
          draft.profile,
          draft.digest,
          draft.fileCount,
          actor,
          new Date().toISOString(),
        );
      if (!result.changes) throw new InputError('This release version already exists.', 409);
      if (plan !== undefined) {
        const json = JSON.stringify(plan);
        if (createHash('sha256').update(json).digest('hex') !== draft.digest)
          throw new InputError('Release source integrity mismatch.', 409);
        this.db
          .prepare(
            'INSERT INTO software_release_sources (project_id,release_id,plan) VALUES (?,?,?)',
          )
          .run(project, id, json);
      }
      const created = this.get(project, id);
      this.db.exec('COMMIT');
      return created;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  source(project: string, id: string) {
    const release = this.get(project, id);
    const row = this.db
      .prepare('SELECT plan FROM software_release_sources WHERE project_id=? AND release_id=?')
      .get(project, id) as { plan: string } | undefined;
    if (!row) throw new InputError('Source unavailable for this legacy release.', 404);
    if (createHash('sha256').update(row.plan).digest('hex') !== release.digest)
      throw new InputError('Release source integrity mismatch.', 409);
    return { release, plan: JSON.parse(row.plan) as unknown };
  }

  transition(
    project: string,
    id: string,
    actor: string,
    revision: number,
    action: 'publish' | 'archive',
  ) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.get(project, id);
      if (current.revision !== revision)
        throw new InputError('Release changed; reload before continuing.', 409);
      if (action === 'publish' && current.createdBy === actor)
        throw new InputError('Independent release publisher required.', 403);
      if (
        (action === 'publish' && current.status !== 'draft') ||
        (action === 'archive' && current.status === 'archived')
      )
        throw new InputError('Invalid release transition.', 409);
      const status = action === 'publish' ? 'published' : 'archived';
      const result = this.db
        .prepare(
          'UPDATE software_releases SET status=?, revision=revision+1, decided_by=?, decided_at=? WHERE project_id=? AND id=? AND revision=?',
        )
        .run(status, actor, new Date().toISOString(), project, id, revision);
      if (!result.changes) throw new InputError('Release changed.', 409);
      const updated = this.get(project, id);
      this.db.exec('COMMIT');
      return updated;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
