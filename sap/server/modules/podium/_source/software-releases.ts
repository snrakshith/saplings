import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ConsoleSoftwareRelease, ConsoleSoftwareReleaseEvent } from '@saplings/types/console';
import { InputError } from './input.js';
import { releaseArchivePreflight, assertReleaseArchiveAllowed } from './release-archive-safety.js';

const columns =
  'id, project_id AS projectId, name, version, owner, profile, digest, file_count AS fileCount, revision, status, created_by AS createdBy, created_at AS createdAt, decided_by AS decidedBy, decided_at AS decidedAt';

type Draft = Pick<
  ConsoleSoftwareRelease,
  'name' | 'version' | 'owner' | 'profile' | 'digest' | 'fileCount'
>;

/** Bounded semantic versions; build metadata is not a separate catalog release identity. */
export function validReleaseVersion(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  const match =
    /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*))?$/.exec(
      value,
    );
  return Boolean(
    match &&
    (!match[4] || match[4].split('.').every((part) => !/^\d+$/.test(part) || !/^0\d/.test(part))),
  );
}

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

  private assertOwner(project: string, owner: string) {
    if (
      !/^[a-z0-9][a-z0-9-]{0,63}$/.test(owner) ||
      !this.db
        .prepare('SELECT 1 FROM developer_teams WHERE project_id=? AND id=?')
        .get(project, owner)
    )
      throw new InputError('Release owner must be a registered team in this project.', 409);
  }

  private get(project: string, id: string) {
    const row = this.db
      .prepare('SELECT ' + columns + ' FROM software_releases WHERE project_id = ? AND id = ?')
      .get(project, id) as unknown as ConsoleSoftwareRelease | undefined;
    if (!row) throw new InputError('Release not found.', 404);
    return row;
  }

  getForQuality(project: string, id: string) {
    return this.get(project, id);
  }

  archivePreflight(project: string, id: string) {
    return releaseArchivePreflight(this.db, project, id);
  }

  history(project: string, id: string, after = 0) {
    if (!Number.isSafeInteger(after) || after < 0)
      throw new InputError('Invalid release history cursor.');
    this.get(project, id);
    const rows = this.db
      .prepare(
        'SELECT revision, action, actor, at FROM software_release_events WHERE project_id=? AND release_id=? AND revision>? ORDER BY revision LIMIT 51',
      )
      .all(project, id, after) as unknown as ConsoleSoftwareReleaseEvent[];
    const items = rows.slice(0, 50);
    return { items, next: rows.length > 50 ? items[49].revision : null };
  }

  private event(
    project: string,
    id: string,
    revision: number,
    action: ConsoleSoftwareReleaseEvent['action'],
    actor: string,
    at: string,
  ) {
    this.db
      .prepare(
        'INSERT INTO software_release_events (project_id,release_id,revision,action,actor,at) VALUES (?,?,?,?,?,?)',
      )
      .run(project, id, revision, action, actor, at);
  }

  create(project: string, actor: string, draft: Draft, plan?: unknown) {
    if (!validReleaseVersion(draft.version)) throw new InputError('Invalid release version.');
    const id = randomUUID();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.assertOwner(project, draft.owner);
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
      this.event(project, id, created.revision, 'create', actor, created.createdAt);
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
      if (action === 'publish') {
        this.assertOwner(project, current.owner);
        this.source(project, id);
      }
      if (action === 'archive') assertReleaseArchiveAllowed(this.db, project, id);
      const status = action === 'publish' ? 'published' : 'archived';
      const result = this.db
        .prepare(
          'UPDATE software_releases SET status=?, revision=revision+1, decided_by=?, decided_at=? WHERE project_id=? AND id=? AND revision=?',
        )
        .run(status, actor, new Date().toISOString(), project, id, revision);
      if (!result.changes) throw new InputError('Release changed.', 409);
      const updated = this.get(project, id);
      this.event(project, id, updated.revision, action, actor, updated.decidedAt!);
      this.db.exec('COMMIT');
      return updated;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
