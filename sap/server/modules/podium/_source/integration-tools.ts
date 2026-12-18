import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createPluginRegistry } from '@saplings/plugins';
import { createSqliteSearch } from '@saplings/utils/search';
import { InputError, object } from './input.js';
import type { AdapterGovernance } from './adapters/adapter-governance.js';

type Actor = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
type Scope = { project: string; tenant: string; environment: string };
type Manifest = {
  id: string;
  version: string;
  apiVersion: 1;
  permissions: readonly string[];
  dependencies: Readonly<Record<string, string>>;
};
type PluginState = {
  revision: number;
  state: 'reviewed' | 'active' | 'revoked';
  version: string;
  digest: string;
  reviewer: string;
};
type Doc = { id: string; category: string; status: string; scope: string; liveVerified: boolean };
type IndexJob = {
  revision: number;
  generation: number;
  status: 'building' | 'ready' | 'failed';
  processed: number;
  total: number;
  updatedAt: number;
  freshAt: number | null;
  activeGeneration: number | null;
  error: string | null;
};
const manifests: readonly Manifest[] = [
  {
    id: 'adapter-catalog',
    version: '1.0.0',
    apiVersion: 1,
    permissions: ['catalog.read'],
    dependencies: {},
  },
  {
    id: 'adapter-catalog-summary',
    version: '1.0.0',
    apiVersion: 1,
    permissions: ['catalog.read'],
    dependencies: { 'adapter-catalog': '1.0.0' },
  },
];
const indexId = 'adapter-catalog';
const conflict = () => new InputError('Integration state changed; reload before continuing.', 409);
const exact = (input: unknown, keys: string[]) => {
  const v = object(input);
  if (Object.keys(v).length !== keys.length || keys.some((k) => !Object.hasOwn(v, k)))
    throw new InputError('Invalid integration request.');
  return v;
};
const integer = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new InputError('Invalid integration number.');
  return value;
};
const digest = (m: Manifest) => createHash('sha256').update(JSON.stringify(m)).digest('hex');
const key = (s: Scope) => JSON.stringify([s.project, s.tenant, s.environment]);
const ns = (s: Scope, g: number) =>
  JSON.stringify([s.project, s.tenant, s.environment, indexId, g]);

/** Host-owned capabilities. Never loads operator-provided code, paths or URLs. */
export class IntegrationTools {
  private readonly search;
  constructor(
    private readonly db: DatabaseSync,
    private readonly adapters: AdapterGovernance,
    private readonly now = Date.now,
  ) {
    this.search = createSqliteSearch<Doc, { tenantId: string; reader: string }>(
      db,
      (c) => c,
      (raw) => raw as Doc,
    );
    db.exec(`CREATE TABLE IF NOT EXISTS console_plugin_state(scope TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,state TEXT NOT NULL,version TEXT NOT NULL,digest TEXT NOT NULL,reviewer TEXT NOT NULL,PRIMARY KEY(scope,id)) STRICT;
CREATE TABLE IF NOT EXISTS console_plugin_audit(sequence INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT NOT NULL,id TEXT NOT NULL,version TEXT NOT NULL,revision INTEGER NOT NULL,action TEXT NOT NULL,actor TEXT NOT NULL,at INTEGER NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS console_plugin_audit_scope ON console_plugin_audit(scope,sequence);
CREATE TRIGGER IF NOT EXISTS console_plugin_audit_update BEFORE UPDATE ON console_plugin_audit BEGIN SELECT RAISE(ABORT,'Immutable plugin audit'); END;
CREATE TRIGGER IF NOT EXISTS console_plugin_audit_delete BEFORE DELETE ON console_plugin_audit BEGIN SELECT RAISE(ABORT,'Immutable plugin audit'); END;
CREATE TABLE IF NOT EXISTS console_search_jobs(scope TEXT PRIMARY KEY,revision INTEGER NOT NULL,generation INTEGER NOT NULL,status TEXT NOT NULL,processed INTEGER NOT NULL,total INTEGER NOT NULL,updatedAt INTEGER NOT NULL,freshAt INTEGER,activeGeneration INTEGER,error TEXT,snapshot TEXT NOT NULL) STRICT;`);
  }
  private authorize(a: Actor, s: Scope, roles: readonly string[]) {
    if (!roles.includes(a.role) || a.id.startsWith('emergency:'))
      throw new InputError('Integration access denied.', 403);
    this.adapters.catalog(a, s);
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private manifest(id: unknown) {
    const m = manifests.find((x) => x.id === id);
    if (!m) throw new InputError('Plugin is not installed and allowlisted.', 404);
    return m;
  }
  private state(s: Scope, id: string) {
    return this.db
      .prepare(
        'SELECT revision,state,version,digest,reviewer FROM console_plugin_state WHERE scope=? AND id=?',
      )
      .get(key(s), id) as unknown as PluginState | undefined;
  }
  private compatible(s: Scope, m: Manifest, seen = new Set<string>()): boolean {
    if (seen.has(m.id)) return false;
    const next = new Set(seen).add(m.id);
    return Object.entries(m.dependencies).every(([id, version]) => {
      const dependency = manifests.find((x) => x.id === id && x.version === version),
        state = this.state(s, id);
      return (
        !!dependency &&
        state?.state === 'active' &&
        state.version === version &&
        state.digest === digest(dependency) &&
        this.compatible(s, dependency, next)
      );
    });
  }
  private write(a: Actor, s: Scope, m: Manifest, state: PluginState) {
    this.db
      .prepare(
        'INSERT INTO console_plugin_state VALUES(?,?,?,?,?,?,?) ON CONFLICT(scope,id) DO UPDATE SET revision=excluded.revision,state=excluded.state,version=excluded.version,digest=excluded.digest,reviewer=excluded.reviewer',
      )
      .run(key(s), m.id, state.revision, state.state, state.version, state.digest, state.reviewer);
    this.db
      .prepare(
        'INSERT INTO console_plugin_audit(scope,id,version,revision,action,actor,at) VALUES(?,?,?,?,?,?,?)',
      )
      .run(key(s), m.id, m.version, state.revision, state.state, a.id, this.now());
  }
  private pluginInput(input: unknown) {
    const v = exact(input, ['id', 'version', 'digest', 'expected']),
      m = this.manifest(v.id);
    if (v.version !== m.version || v.digest !== digest(m)) throw conflict();
    return { m, expected: integer(v.expected, 0) };
  }
  review(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'editor']);
    const { m, expected } = this.pluginInput(input);
    return this.tx(() => {
      const old = this.state(s, m.id);
      if ((old?.revision ?? 0) !== expected || old?.state === 'active') throw conflict();
      const next: PluginState = {
        revision: expected + 1,
        state: 'reviewed',
        version: m.version,
        digest: digest(m),
        reviewer: a.id,
      };
      this.write(a, s, m, next);
      return next;
    });
  }
  activate(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'operator']);
    const { m, expected } = this.pluginInput(input);
    return this.tx(() => {
      const old = this.state(s, m.id);
      if (
        !old ||
        old.revision !== expected ||
        old.state !== 'reviewed' ||
        old.version !== m.version ||
        old.digest !== digest(m)
      )
        throw conflict();
      if (old.reviewer === a.id) throw new InputError('Independent plugin approval required.', 403);
      if (!this.compatible(s, m))
        throw new InputError('Plugin dependencies are not active at the required versions.', 409);
      const next: PluginState = { ...old, revision: expected + 1, state: 'active' };
      this.write(a, s, m, next);
      return next;
    });
  }
  revoke(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'operator']);
    const { m, expected } = this.pluginInput(input);
    return this.tx(() => {
      const old = this.state(s, m.id);
      if (!old || old.revision !== expected || old.state !== 'active') throw conflict();
      if (
        manifests.some(
          (other) =>
            Object.hasOwn(other.dependencies, m.id) && this.state(s, other.id)?.state === 'active',
        )
      )
        throw new InputError('Revoke active dependents first.', 409);
      const next: PluginState = { ...old, revision: expected + 1, state: 'revoked' };
      this.write(a, s, m, next);
      return next;
    });
  }
  async invoke(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'operator']);
    const v = exact(input, ['id', 'version']),
      m = this.manifest(v.id),
      state = this.state(s, m.id);
    if (
      v.version !== m.version ||
      state?.state !== 'active' ||
      state.version !== m.version ||
      state.digest !== digest(m) ||
      !this.compatible(s, m)
    )
      throw new InputError('Plugin not active at the requested version.', 409);
    const fence = () => {
      const current = this.state(s, m.id);
      return (
        current?.state === 'active' &&
        current.revision === state.revision &&
        current.digest === state.digest &&
        this.compatible(s, m)
      );
    };
    const registry = createPluginRegistry(
      (context, id, permission) =>
        context.tenantId === key(s) &&
        context.actorId === a.id &&
        id === m.id &&
        ['invoke', 'catalog.read'].includes(permission) &&
        fence(),
    );
    registry.register({
      manifest: { id: m.id, apiVersion: m.apiVersion, permissions: m.permissions },
      execute: async () => {
        if (!fence()) throw conflict();
        const docs = this.docs(a, s);
        return m.id === 'adapter-catalog'
          ? { plugin: m.id, version: m.version, items: docs }
          : {
              plugin: m.id,
              version: m.version,
              count: docs.length,
              implemented: docs.filter((d) => d.status === 'implemented').length,
            };
      },
    });
    return registry.invoke({ tenantId: key(s), actorId: a.id }, m.id, {});
  }
  private docs(a: Actor, s: Scope): Doc[] {
    return this.adapters
      .catalog(a, s, '', '', 'all', 'all')
      .map(({ id, category, status, scope, liveVerified }) => ({
        id,
        category,
        status,
        scope,
        liveVerified,
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  private job(s: Scope) {
    return this.db
      .prepare(
        'SELECT revision,generation,status,processed,total,updatedAt,freshAt,activeGeneration,error,snapshot FROM console_search_jobs WHERE scope=?',
      )
      .get(key(s)) as unknown as (IndexJob & { snapshot: string }) | undefined;
  }
  private publicJob(s: Scope) {
    const row = this.job(s);
    if (!row) return null;
    const { snapshot, ...rest } = row;
    void snapshot;
    return rest;
  }
  inventory(a: Actor, s: Scope) {
    this.authorize(a, s, ['admin', 'viewer', 'editor', 'operator']);
    return {
      plugins: manifests.map((m) => ({
        ...m,
        digest: digest(m),
        state: this.state(s, m.id) ?? null,
        compatible: this.compatible(s, m),
      })),
      audit: this.db
        .prepare(
          'SELECT sequence,id,version,revision,action,actor,at FROM console_plugin_audit WHERE scope=? ORDER BY sequence DESC LIMIT 100',
        )
        .all(key(s)),
      indexes: [{ id: indexId, provider: 'sqlite-fts5', scope: s, job: this.publicJob(s) }],
    };
  }
  start(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'operator']);
    const v = exact(input, ['id', 'expected']);
    if (v.id !== indexId) throw new InputError('Index not registered.', 404);
    const expected = integer(v.expected, 0);
    return this.tx(() => {
      const old = this.job(s);
      if ((old?.revision ?? 0) !== expected || old?.status === 'building') throw conflict();
      const docs = this.docs(a, s);
      if (docs.length > 500) throw new InputError('Index source exceeds local limit.', 409);
      if (old && old.generation !== old.activeGeneration)
        this.db.prepare('DELETE FROM saplings_documents WHERE tenant=?').run(ns(s, old.generation));
      this.db
        .prepare(
          'INSERT INTO console_search_jobs VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(scope) DO UPDATE SET revision=excluded.revision,generation=excluded.generation,status=excluded.status,processed=excluded.processed,total=excluded.total,updatedAt=excluded.updatedAt,error=NULL,snapshot=excluded.snapshot',
        )
        .run(
          key(s),
          expected + 1,
          (old?.generation ?? 0) + 1,
          'building',
          0,
          docs.length,
          this.now(),
          old?.freshAt ?? null,
          old?.activeGeneration ?? null,
          null,
          JSON.stringify(docs),
        );
      return this.publicJob(s);
    });
  }
  advance(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'operator']);
    const v = exact(input, ['id', 'expected']);
    if (v.id !== indexId) throw new InputError('Index not registered.', 404);
    const expected = integer(v.expected, 1);
    return this.tx(() => {
      const job = this.job(s);
      if (!job || job.revision !== expected || job.status !== 'building') throw conflict();
      this.db.exec('SAVEPOINT console_rebuild');
      try {
        const docs = JSON.parse(job.snapshot) as Doc[],
          next = Math.min(job.processed + 25, job.total);
        for (const doc of docs.slice(job.processed, next))
          this.search.upsert({
            tenantId: ns(s, job.generation),
            id: doc.id,
            text: [doc.id, doc.category, doc.status, doc.scope].join(' '),
            item: doc,
            readers: ['console-reader'],
          });
        const done = next === job.total;
        if (done && job.activeGeneration !== null)
          this.db
            .prepare('DELETE FROM saplings_documents WHERE tenant=?')
            .run(ns(s, job.activeGeneration));
        this.db
          .prepare(
            'UPDATE console_search_jobs SET revision=revision+1,status=?,processed=?,updatedAt=?,freshAt=?,activeGeneration=?,snapshot=? WHERE scope=?',
          )
          .run(
            done ? 'ready' : 'building',
            next,
            this.now(),
            done ? this.now() : job.freshAt,
            done ? job.generation : job.activeGeneration,
            done ? '[]' : job.snapshot,
            key(s),
          );
        this.db.exec('RELEASE console_rebuild');
      } catch {
        this.db.exec('ROLLBACK TO console_rebuild; RELEASE console_rebuild');
        this.db
          .prepare(
            "UPDATE console_search_jobs SET revision=revision+1,status='failed',updatedAt=?,error='Local index rebuild failed.' WHERE scope=?",
          )
          .run(this.now(), key(s));
      }
      return this.publicJob(s);
    });
  }
  async query(a: Actor, s: Scope, input: unknown) {
    this.authorize(a, s, ['admin', 'viewer', 'editor', 'operator']);
    const v = exact(input, ['id', 'text', 'limit']);
    if (v.id !== indexId) throw new InputError('Index not registered.', 404);
    if (typeof v.text !== 'string' || v.text.length > 200)
      throw new InputError('Invalid search query.');
    const limit = integer(v.limit, 1, 50),
      job = this.job(s);
    if (!job || job.activeGeneration === null)
      throw new InputError('No completed index available.', 409);
    return this.search.provider.search(
      { tenantId: ns(s, job.activeGeneration), reader: 'console-reader' },
      { text: v.text, limit },
    );
  }
}
