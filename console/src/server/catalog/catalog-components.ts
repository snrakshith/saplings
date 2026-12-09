import type { DatabaseSync } from 'node:sqlite';
import { InputError, object } from '../input.js';
import {
  configuredCatalogRepositoryHost,
  validCatalogCommit,
  type CatalogRepositoryHost,
  type CatalogRepositoryEvidence,
} from './catalog-repository-evidence.js';
import { validReleaseVersion } from '../software-releases.js';

export const componentSchema = [
  "CREATE TABLE IF NOT EXISTS catalog_components (sequence INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('service','library','app','tool')), owner TEXT NOT NULL, documentation TEXT, revision INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')), UNIQUE(project_id,id), UNIQUE(project_id,name)) STRICT;",
  'CREATE INDEX IF NOT EXISTS catalog_components_project_sequence ON catalog_components(project_id,sequence);',
  'CREATE TABLE IF NOT EXISTS catalog_dependencies (project_id TEXT NOT NULL, source_id TEXT NOT NULL, target_id TEXT NOT NULL, PRIMARY KEY(project_id,source_id,target_id), CHECK(source_id<>target_id), FOREIGN KEY(project_id,source_id) REFERENCES catalog_components(project_id,id), FOREIGN KEY(project_id,target_id) REFERENCES catalog_components(project_id,id)) STRICT;',
  'CREATE INDEX IF NOT EXISTS catalog_dependencies_reverse ON catalog_dependencies(project_id,target_id,source_id);',
  'CREATE TABLE IF NOT EXISTS catalog_repository_evidence(project_id TEXT NOT NULL,component_id TEXT NOT NULL,evidence TEXT NOT NULL CHECK(json_valid(evidence)),actor TEXT NOT NULL,PRIMARY KEY(project_id,component_id),FOREIGN KEY(project_id,component_id) REFERENCES catalog_components(project_id,id)) STRICT;',
].join('\n');

const key = /^[a-z0-9][a-z0-9-]{0,63}$/;
const kinds = ['service', 'library', 'app', 'tool'];
const statuses = ['active', 'archived'];
const columns = 'id,name,kind,owner,documentation,revision,status,version';

type Component = {
  id: string;
  name: string;
  kind: string;
  owner: string;
  documentation: string | null;
  version: string | null;
  revision: number;
  status: string;
};

function slug(value: unknown): string {
  if (typeof value !== 'string' || !key.test(value)) throw new InputError('Invalid catalog key.');
  return value;
}

function documentation(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u0000-\u001f\u007f]/.test(value))
    throw new InputError('Invalid documentation URL.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new InputError('Invalid documentation URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname)
    throw new InputError('Documentation requires an HTTPS URL without credentials.');
  return url.href;
}

function revision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new InputError('Invalid component revision.');
  return value;
}

/** Project-local catalog metadata. Ownership labels are not team authorization. */
export class CatalogComponentStore {
  private evidenceHost = configuredCatalogRepositoryHost();
  private provisionedEvidenceHost?: (
    project: string,
    component: string,
    commit: string,
  ) => Promise<CatalogRepositoryEvidence | undefined>;
  configureProvisionedEvidenceHost(
    host: NonNullable<CatalogComponentStore['provisionedEvidenceHost']>,
  ) {
    if (this.provisionedEvidenceHost)
      throw Error('Provisioned repository evidence host already configured.');
    this.provisionedEvidenceHost = host;
  }
  configureEvidenceHost(host: CatalogRepositoryHost) {
    if (this.evidenceHost) throw Error('Repository evidence host already configured.');
    this.evidenceHost = host;
  }
  constructor(private readonly db: DatabaseSync) {
    db.exec(componentSchema);
    db.exec('BEGIN IMMEDIATE');
    try {
      if (
        !db
          .prepare('PRAGMA table_info(catalog_components)')
          .all()
          .some((row) => row.name === 'version')
      )
        db.exec('ALTER TABLE catalog_components ADD COLUMN version TEXT');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  get(project: string, id: string): Component {
    const row = this.db
      .prepare('SELECT ' + columns + ' FROM catalog_components WHERE project_id=? AND id=?')
      .get(project, slug(id)) as unknown as Component | undefined;
    if (!row) throw new InputError('Catalog component not found.', 404);
    return row;
  }

  create(project: string, input: unknown): Component {
    const data = object(input);
    if (
      Object.keys(data).some(
        (field) => !['id', 'name', 'kind', 'owner', 'documentation', 'version'].includes(field),
      )
    )
      throw new InputError('Unknown component field.');
    const id = slug(data.id),
      name = slug(data.name),
      owner = slug(data.owner);
    if (typeof data.kind !== 'string' || !kinds.includes(data.kind))
      throw new InputError('Invalid component kind.');
    const url = documentation(data.documentation);
    const version = data.version ?? null;
    if (version !== null && !validReleaseVersion(version))
      throw new InputError('Invalid component version.');
    const result = this.db
      .prepare(
        'INSERT INTO catalog_components(project_id,id,name,kind,owner,documentation,version) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      )
      .run(project, id, name, data.kind, owner, url, version);
    if (!result.changes) throw new InputError('Component key or name already exists.', 409);
    return this.get(project, id);
  }

  inventoryCounts(project: string) {
    const rows = this.db
      .prepare(
        'SELECT status, COUNT(*) AS count FROM catalog_components WHERE project_id=? GROUP BY status',
      )
      .all(project);
    return {
      active: Number(rows.find((row) => row.status === 'active')?.count ?? 0),
      archived: Number(rows.find((row) => row.status === 'archived')?.count ?? 0),
    };
  }

  list(project: string, query: Record<string, unknown> = {}) {
    if (
      Object.keys(query).some(
        (field) =>
          ![
            'name',
            'owner',
            'kind',
            'status',
            'version',
            'releaseVersion',
            'team',
            'cursor',
            'search',
          ].includes(field),
      )
    )
      throw new InputError('Unknown catalog filter.');
    const filters = ['project_id=?'],
      values: (string | number)[] = [project];
    for (const field of ['name', 'owner', 'kind', 'status'] as const) {
      const value = query[field];
      if (value === undefined) continue;
      if (
        typeof value !== 'string' ||
        (field === 'kind'
          ? !kinds.includes(value)
          : field === 'status'
            ? !statuses.includes(value)
            : !key.test(value))
      )
        throw new InputError('Invalid catalog filter.');
      filters.push(field + '=?');
      values.push(value);
    }
    if (query.search !== undefined) {
      const value = query.search;
      if (typeof value !== 'string' || !value.trim() || value.length > 100)
        throw new InputError('Invalid catalog search.');
      filters.push('(instr(lower(id),?)>0 OR instr(lower(name),?)>0)');
      values.push(value.trim().toLowerCase(), value.trim().toLowerCase());
    }
    if (query.version !== undefined) {
      if (!validReleaseVersion(query.version))
        throw new InputError('Invalid catalog version filter.');
      filters.push('version=?');
      values.push(query.version);
    }
    if (query.team !== undefined) {
      const team = slug(query.team);
      if (
        !this.db
          .prepare('SELECT 1 FROM developer_teams WHERE project_id=? AND id=?')
          .get(project, team)
      )
        throw new InputError('Catalog team not found.', 404);
      filters.push('owner=?');
      values.push(team);
    }
    if (query.releaseVersion !== undefined) {
      if (!validReleaseVersion(query.releaseVersion))
        throw new InputError('Invalid release version filter.');
      filters.push(
        "EXISTS(SELECT 1 FROM software_releases r WHERE r.project_id=catalog_components.project_id AND r.name=catalog_components.name AND r.owner=catalog_components.owner AND r.version=? AND r.status='published')",
      );
      values.push(query.releaseVersion);
    }
    let after = 0,
      ceiling: number;
    if (query.cursor === undefined) {
      ceiling = Number(
        this.db
          .prepare(
            'SELECT COALESCE(MAX(sequence),0) AS ceiling FROM catalog_components WHERE project_id=?',
          )
          .get(project)?.ceiling,
      );
    } else {
      if (typeof query.cursor !== 'string' || !/^\d{1,15}:\d{1,15}$/.test(query.cursor))
        throw new InputError('Invalid catalog cursor.');
      [after, ceiling] = query.cursor.split(':').map(Number) as [number, number];
      if (after > ceiling) throw new InputError('Invalid catalog cursor.');
    }
    const rows = this.db
      .prepare(
        'SELECT ' +
          columns +
          ',sequence FROM catalog_components WHERE ' +
          filters.join(' AND ') +
          ' AND sequence>? AND sequence<=? ORDER BY sequence LIMIT 51',
      )
      .all(...values, after, ceiling) as unknown as (Component & { sequence: number })[];
    const page = rows.slice(0, 50);
    return {
      items: page.map(({ sequence: _sequence, ...row }) => row),
      next: rows.length > 50 ? page[49]!.sequence + ':' + ceiling : null,
    };
  }

  repositoryEvidence(project: string, id: string) {
    this.get(project, id);
    const row = this.db
      .prepare(
        'SELECT evidence,actor FROM catalog_repository_evidence WHERE project_id=? AND component_id=?',
      )
      .get(project, id);
    return row
      ? {
          ...(JSON.parse(String(row.evidence)) as CatalogRepositoryEvidence),
          refreshedBy: String(row.actor),
        }
      : null;
  }
  /** Record independently read-back provisioning evidence within the caller's atomic registration transaction. */
  registerProvisionedEvidence(
    project: string,
    id: string,
    actor: string,
    evidence: CatalogRepositoryEvidence,
  ) {
    const component = this.get(project, id);
    if (
      component.revision !== 1 ||
      component.status !== 'active' ||
      !validCatalogCommit(evidence.commit) ||
      !/^[1-9]\d{0,19}$/.test(evidence.repositoryId) ||
      !/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(evidence.repository) ||
      evidence.license !== null ||
      !Number.isFinite(Date.parse(evidence.observedAt))
    )
      throw new InputError('Invalid initial repository evidence.', 409);
    this.db
      .prepare(
        'INSERT INTO catalog_repository_evidence(project_id,component_id,evidence,actor) VALUES(?,?,?,?)',
      )
      .run(project, id, JSON.stringify(evidence), actor);
  }
  async refreshRepositoryEvidence(project: string, id: string, actor: string, input: unknown) {
    const data = object(input),
      expected = revision(data.revision);
    if (Object.keys(data).length !== 2 || !validCatalogCommit(data.commit))
      throw new InputError('Provide exact commit and component revision.');
    const current = this.get(project, id);
    if (current.revision !== expected || current.status !== 'active')
      throw new InputError('Component changed or archived.', 409);
    if (!this.evidenceHost && !this.provisionedEvidenceHost)
      throw new InputError('Repository evidence is not configured.', 503);
    let evidence: CatalogRepositoryEvidence | undefined;
    try {
      evidence = await this.provisionedEvidenceHost?.(project, id, data.commit);
      if (!evidence && this.evidenceHost)
        evidence = await this.evidenceHost(project, id, data.commit);
    } catch {
      throw new InputError('Configured repository evidence unavailable.', 502);
    }
    if (!evidence) throw new InputError('Repository evidence is not configured.', 503);
    const verifiedEvidence = evidence;
    if (verifiedEvidence.commit !== data.commit)
      throw new InputError('Repository commit mismatch.', 409);
    return this.transaction(() => {
      const update = this.db
        .prepare(
          "UPDATE catalog_components SET revision=revision+1 WHERE project_id=? AND id=? AND revision=? AND status='active'",
        )
        .run(project, id, expected);
      if (!update.changes) throw new InputError('Component changed during evidence refresh.', 409);
      this.db
        .prepare(
          'INSERT INTO catalog_repository_evidence(project_id,component_id,evidence,actor) VALUES(?,?,?,?) ON CONFLICT(project_id,component_id) DO UPDATE SET evidence=excluded.evidence,actor=excluded.actor',
        )
        .run(project, id, JSON.stringify(verifiedEvidence), actor);
      return { component: this.get(project, id), evidence: this.repositoryEvidence(project, id) };
    });
  }

  setDependencies(project: string, id: string, input: unknown) {
    const data = object(input),
      expected = revision(data.revision);
    if (Object.keys(data).length !== 2 || !Array.isArray(data.targets) || data.targets.length > 50)
      throw new InputError('Expected up to 50 dependency keys.');
    const targets = data.targets.map(slug);
    if (new Set(targets).size !== targets.length || targets.includes(id))
      throw new InputError('Duplicate or self dependency.');
    return this.transaction(() => {
      const source = this.get(project, id);
      if (source.revision !== expected || source.status !== 'active')
        throw new InputError('Component changed or archived.', 409);
      for (const target of targets) {
        if (this.get(project, target).status !== 'active')
          throw new InputError('Dependency is archived.', 409);
        const cycle = this.db
          .prepare(
            'WITH RECURSIVE reachable(id) AS (SELECT ? UNION SELECT d.target_id FROM catalog_dependencies d JOIN reachable r ON d.source_id=r.id WHERE d.project_id=?) SELECT 1 FROM reachable WHERE id=?',
          )
          .get(target, project, id);
        if (cycle) throw new InputError('Dependency cycle rejected.', 409);
      }
      this.db
        .prepare('DELETE FROM catalog_dependencies WHERE project_id=? AND source_id=?')
        .run(project, id);
      const insert = this.db.prepare(
        'INSERT INTO catalog_dependencies(project_id,source_id,target_id) VALUES(?,?,?)',
      );
      for (const target of targets) insert.run(project, id, target);
      this.db
        .prepare('UPDATE catalog_components SET revision=revision+1 WHERE project_id=? AND id=?')
        .run(project, id);
      return this.get(project, id);
    });
  }

  dependencies(
    project: string,
    id: string,
    direction: 'outgoing' | 'incoming',
    after: unknown = '',
  ) {
    this.get(project, id);
    if (after !== '') slug(after);
    if (direction !== 'outgoing' && direction !== 'incoming')
      throw new InputError('Invalid dependency direction.');
    const match = direction === 'outgoing' ? 'source_id' : 'target_id';
    const other = direction === 'outgoing' ? 'target_id' : 'source_id';
    const rows = this.db
      .prepare(
        'SELECT d.' +
          other +
          ' AS id,c.name,c.kind,c.status FROM catalog_dependencies d LEFT JOIN catalog_components c ON c.project_id=d.project_id AND c.id=d.' +
          other +
          ' WHERE d.project_id=? AND d.' +
          match +
          '=? AND d.' +
          other +
          '>? ORDER BY d.' +
          other +
          ' LIMIT 51',
      )
      .all(project, id, after as string) as unknown as {
      id: string;
      name: string | null;
      kind: string | null;
      status: string | null;
    }[];
    const page = rows.slice(0, 50);
    return {
      items: page.map((row) => ({
        ...row,
        risk: row.status === null ? 'missing' : row.status === 'archived' ? 'archived' : null,
      })),
      next: rows.length > 50 ? page[49]!.id : null,
    };
  }

  archive(project: string, id: string, input: unknown) {
    const data = object(input),
      expected = revision(data.revision);
    if (Object.keys(data).length !== 1) throw new InputError('Invalid archive request.');
    return this.transaction(() => {
      const current = this.get(project, id);
      if (current.revision !== expected || current.status !== 'active')
        throw new InputError('Component changed or archived.', 409);
      if (
        this.db
          .prepare(
            "SELECT 1 FROM catalog_dependencies d JOIN catalog_components c ON c.project_id=d.project_id AND c.id=d.source_id WHERE d.project_id=? AND d.target_id=? AND c.status='active' LIMIT 1",
          )
          .get(project, id)
      )
        throw new InputError('Active consumers prevent archival.', 409);
      this.db
        .prepare(
          "UPDATE catalog_components SET status='archived',revision=revision+1 WHERE project_id=? AND id=?",
        )
        .run(project, id);
      return this.get(project, id);
    });
  }
}
