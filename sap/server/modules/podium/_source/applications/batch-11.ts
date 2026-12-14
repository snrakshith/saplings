import {
  canonicalWizardDigest,
  reviewedWizardBinding,
} from '../../../shared/templates/wizard-binding.mjs';
import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { InputError, object } from '../input.js';
import {
  dependencyIssue,
  installedRangeMatches,
  type InstalledPackage,
} from '../package-compatibility.js';

type Actor = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
type Package = InstalledPackage;
type Target = { project: string; environment: string; namespace: string; name: string };
type Project = { owner: string | null; revision: number; state: 'active' | 'archived' };
type Pin = {
  templateDigest?: string;
  reviewSha256?: string;
  template: string;
  version: string;
  release: string;
  digest: string;
  packages: string[];
  target: Target | null;
  completed: string[];
};
const schema = `
CREATE TABLE IF NOT EXISTS idp_project_governance(project_id TEXT PRIMARY KEY REFERENCES projects(id),owner TEXT,revision INTEGER NOT NULL DEFAULT 1,state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','archived'))) STRICT;
CREATE TABLE IF NOT EXISTS idp_project_transfers(project_id TEXT NOT NULL REFERENCES projects(id),id TEXT NOT NULL,requester TEXT NOT NULL,old_owner TEXT NOT NULL,new_owner TEXT NOT NULL,revision INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','approved')),PRIMARY KEY(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS idp_project_events(seq INTEGER PRIMARY KEY,project_id TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL,at INTEGER NOT NULL) STRICT;
CREATE TRIGGER IF NOT EXISTS idp_project_events_immutable_update BEFORE UPDATE ON idp_project_events BEGIN SELECT RAISE(ABORT,'Project events immutable'); END;
CREATE TRIGGER IF NOT EXISTS idp_project_events_immutable_delete BEFORE DELETE ON idp_project_events BEGIN SELECT RAISE(ABORT,'Project events immutable'); END;
CREATE TABLE IF NOT EXISTS idp_application_wizards(project_id TEXT NOT NULL,app_id TEXT NOT NULL,pin TEXT NOT NULL CHECK(json_valid(pin)),PRIMARY KEY(project_id,app_id),FOREIGN KEY(project_id,app_id) REFERENCES idp_applications(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS batch9_template_versions(id TEXT NOT NULL,version TEXT NOT NULL,revision INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(id,version));
`;
const conflict = (message: string) => new InputError(message, 409);
const ref = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:@/-]{1,128}$/.test(value))
    throw new InputError('Invalid reference.');
  return value;
};
const revision = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1)
    throw new InputError('Invalid revision.');
  return v;
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const exact = (x: Record<string, unknown>, keys: string[]) => {
  if (Object.keys(x).length !== keys.length || keys.some((k) => !Object.hasOwn(x, k)))
    throw new InputError('Unexpected fields.');
};
export function reviewSummary(plan: unknown, installed: readonly Package[]) {
  const data = object(plan);
  if (
    !Array.isArray(data.files) ||
    data.files.length > 1000 ||
    !Array.isArray(data.commands) ||
    data.commands.length > 100 ||
    data.commands.some((c) => typeof c !== 'string' || c.length > 1000)
  )
    throw new InputError('Invalid reviewed plan.');
  const requirements = new Map<string, Set<string>>();
  const names = new Set<string>();
  for (const file of data.files) {
    const f = object(file);
    if (typeof f.path !== 'string' || typeof f.content !== 'string' || names.has(f.path))
      throw new InputError('Invalid reviewed file.');
    names.add(f.path);
    if (!/(^|\/)package\.json$/.test(f.path)) continue;
    let manifest: Record<string, unknown>;
    try {
      manifest = object(JSON.parse(f.content));
    } catch {
      throw new InputError('Invalid package manifest.');
    }
    for (const field of [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      for (const [name, range] of Object.entries(object(manifest[field] ?? {}))) {
        if (!name.startsWith('@saplings/')) continue;
        if (typeof range !== 'string') throw new InputError('Invalid package requirement.');
        const old = requirements.get(name) ?? new Set<string>();
        old.add(range);
        requirements.set(name, old);
      }
    }
  }
  const available = new Map(installed.map((p) => [p.name, p.version]));
  const packages = [...requirements]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, ranges]) => {
      const version = available.get(name);
      const reason = !version
        ? 'Package is not in the installed catalog.'
        : [...ranges].every((r) => installedRangeMatches(version, r))
          ? dependencyIssue(name, installed)
          : 'Package range requires a new compatibility review.';
      return { name, version: version ?? null, ranges: [...ranges].sort(), reason };
    });
  return { fileCount: data.files.length, commands: data.commands as string[], packages };
}
export function targetKey(target: Target) {
  if (
    ![target.project, target.namespace, target.name].every(
      (v) => typeof v === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v),
    ) ||
    !['development', 'staging', 'production'].includes(target.environment)
  )
    throw new InputError('Invalid host target.');
  return JSON.stringify([target.project, target.environment, target.namespace, target.name]);
}
export class Batch11 {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
  ) {
    db.exec(schema);
    // Guard durable writes that could race an archive request. Only existing project-scoped tables
    // are included; append-only history and read-only projections are not mutated.
    const tables = [
      'tenants',
      'idp_applications',
      'idp_operations',
      'software_releases',
      'developer_teams',
      'catalog_components',
      'tenant_setup',
      'environment_setup',
      'environment_platform',
    ];
    for (const table of tables) {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
        continue;
      for (const action of ['INSERT', 'UPDATE'])
        db.exec(
          'CREATE TRIGGER IF NOT EXISTS batch11_guard_' +
            table +
            '_' +
            action +
            ' BEFORE ' +
            action +
            ' ON ' +
            table +
            " WHEN EXISTS(SELECT 1 FROM idp_project_governance WHERE project_id=NEW.project_id AND state='archived') BEGIN SELECT RAISE(ABORT,'Project archived'); END;",
        );
    }
    db.exec(
      "CREATE TRIGGER IF NOT EXISTS batch11_guard_project_update BEFORE UPDATE ON projects WHEN EXISTS(SELECT 1 FROM idp_project_governance WHERE project_id=OLD.id AND state='archived') BEGIN SELECT RAISE(ABORT,'Project archived'); END;",
    );
    if (
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='infrastructure_deployments'",
        )
        .get()
    ) {
      for (const action of ['INSERT', 'UPDATE'])
        db.exec(
          'CREATE TRIGGER IF NOT EXISTS batch11_guard_infra_' +
            action +
            ' BEFORE ' +
            action +
            " ON infrastructure_deployments WHEN EXISTS(SELECT 1 FROM idp_project_governance WHERE project_id=json_extract(NEW.target_key,'$[0]') AND state='archived') BEGIN SELECT RAISE(ABORT,'Project archived'); END;",
        );
    }
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private scope(p: string, a: Actor, write = false) {
    if (
      !['admin', 'editor', 'operator', 'viewer'].includes(a.role) ||
      (a.role !== 'admin' &&
        (!a.projects.includes(p) ||
          (a.environments && !a.environments.includes('shared')) ||
          (write && a.role !== 'editor')))
    )
      throw new InputError('Project access denied.', 403);
    if (!this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(p))
      throw new InputError('Project not found.', 404);
  }
  state(p: string): Project {
    return (
      (this.db
        .prepare('SELECT owner,revision,state FROM idp_project_governance WHERE project_id=?')
        .get(p) as unknown as Project | undefined) ?? { owner: null, revision: 1, state: 'active' }
    );
  }
  assertActive(p: string) {
    if (this.state(p).state === 'archived')
      throw conflict('Project is archived. Restore before writing.');
  }
  private event(p: string, a: Actor, action: string, detail: unknown) {
    this.db
      .prepare(
        'INSERT INTO idp_project_events(project_id,actor,action,detail,at) VALUES(?,?,?,?,?)',
      )
      .run(p, a.id, action, JSON.stringify(detail), this.now());
  }
  private ensure(p: string) {
    this.db
      .prepare('INSERT INTO idp_project_governance(project_id) VALUES(?) ON CONFLICT DO NOTHING')
      .run(p);
  }
  private owner(p: string, a: Actor) {
    const s = this.state(p);
    if (a.role !== 'admin' && s.owner !== a.id)
      throw new InputError('Project owner required.', 403);
    return s;
  }
  preview(p: string, a: Actor) {
    this.scope(p, a);
    const tenants = this.db
      .prepare('SELECT id FROM tenants WHERE project_id=? ORDER BY id LIMIT 101')
      .all(p)
      .map((r) => String(r.id));
    const deployments = this.db
      .prepare(
        "SELECT target_key,record FROM infrastructure_deployments WHERE json_extract(target_key,'$[0]')=? ORDER BY target_key LIMIT 101",
      )
      .all(p)
      .map((r) => {
        const record = object(JSON.parse(String(r.record)));
        return {
          target: String(r.target_key),
          status: String(record.status),
          hasDeployed: Boolean(record.lastDeployed),
        };
      });
    const operations = Number(
      this.db
        .prepare("SELECT count(*) AS n FROM idp_operations WHERE project_id=? AND state='active'")
        .get(p)?.n,
    );
    const managed = Boolean(
      this.db.prepare('SELECT 1 FROM sample_imports WHERE project_id=?').get(p),
    );
    const blockers = [
      ...(tenants.length ? ['Tenant dependencies must be removed or migrated first.'] : []),
      ...(deployments.length > 100 ||
      deployments.some((d) => d.status !== 'cancelled' || d.hasDeployed)
        ? ['Deployment dependencies are active, uncertain or not fully enumerated.']
        : []),
      ...(operations ? ['Application operations are active.'] : []),
      ...(managed ? ['Starter-managed project cannot be archived.'] : []),
    ];
    return {
      ...this.state(p),
      tenants: tenants.slice(0, 100),
      deployments: deployments.slice(0, 100),
      truncated: tenants.length > 100 || deployments.length > 100,
      operations,
      blockers,
    };
  }
  change(p: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    const x = object(input);
    exact(x, ['revision', 'action']);
    const expected = revision(x.revision);
    return this.tx(() => {
      this.ensure(p);
      const old = this.owner(p, a);
      if (old.revision !== expected) throw conflict('Project revision changed.');
      if (x.action === 'archive' && old.state === 'active') {
        if (this.preview(p, a).blockers.length) throw conflict('Project has dependencies.');
      } else if (x.action !== 'restore' || old.state !== 'archived')
        throw conflict('Invalid project transition.');
      const next = x.action === 'archive' ? 'archived' : 'active';
      const r = this.db
        .prepare(
          'UPDATE idp_project_governance SET state=?,revision=revision+1 WHERE project_id=? AND revision=?',
        )
        .run(next, p, expected);
      if (!r.changes) throw conflict('Project revision changed.');
      this.event(p, a, String(x.action), { from: old.state, to: next, revision: expected });
      return this.state(p);
    });
  }
  transfer(p: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    const x = object(input);
    exact(x, ['revision', 'owner']);
    const expected = revision(x.revision),
      next = ref(x.owner);
    return this.tx(() => {
      this.assertActive(p);
      this.ensure(p);
      const old = this.owner(p, a);
      if (old.revision !== expected || old.owner === next) throw conflict('Project owner changed.');
      if (
        !this.db
          .prepare('SELECT 1 FROM developer_teams WHERE project_id=? AND owner=?')
          .get(p, next)
      )
        throw new InputError('Target must own a project team.');
      // Legacy project has no owner; initialize through an explicit administrative assignment.
      if (old.owner === null) {
        if (a.role !== 'admin') throw new InputError('Admin required.', 403);
        this.db
          .prepare(
            'UPDATE idp_project_governance SET owner=?,revision=revision+1 WHERE project_id=? AND revision=?',
          )
          .run(next, p, expected);
        this.event(p, a, 'owner.initialize', { owner: next });
        return { project: this.state(p), request: null };
      }
      const id = randomUUID();
      this.db
        .prepare("INSERT INTO idp_project_transfers VALUES(?,?,?,?,?,?,'pending')")
        .run(p, id, a.id, old.owner, next, expected);
      this.event(p, a, 'owner.request', { id, old: old.owner, next, revision: expected });
      return { project: old, request: id };
    });
  }
  approve(p: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    if (a.role !== 'admin') throw new InputError('Independent admin required.', 403);
    const x = object(input);
    exact(x, ['request']);
    const id = ref(x.request);
    return this.tx(() => {
      this.assertActive(p);
      const r = this.db
        .prepare('SELECT * FROM idp_project_transfers WHERE project_id=? AND id=?')
        .get(p, id);
      if (
        !r ||
        r.state !== 'pending' ||
        r.requester === a.id ||
        r.new_owner === a.id ||
        r.old_owner === a.id
      )
        throw new InputError('Independent approval required.', 403);
      if (
        !this.db
          .prepare('SELECT 1 FROM developer_teams WHERE project_id=? AND owner=?')
          .get(p, String(r.new_owner))
      )
        throw conflict('Target owner no longer eligible.');
      const changed = this.db
        .prepare(
          'UPDATE idp_project_governance SET owner=?,revision=revision+1 WHERE project_id=? AND revision=? AND owner=?',
        )
        .run(String(r.new_owner), p, Number(r.revision), String(r.old_owner));
      if (!changed.changes) throw conflict('Project owner changed.');
      this.db
        .prepare("UPDATE idp_project_transfers SET state='approved' WHERE project_id=? AND id=?")
        .run(p, id);
      this.event(p, a, 'owner.approve', { id, old: r.old_owner, next: r.new_owner });
      return this.state(p);
    });
  }
  pending(p: string, a: Actor) {
    this.scope(p, a);
    if (a.role !== 'admin' && this.state(p).owner !== a.id)
      throw new InputError('Project owner required.', 403);
    return this.db
      .prepare(
        "SELECT id,requester,old_owner,new_owner,revision FROM idp_project_transfers WHERE project_id=? AND state='pending' ORDER BY id LIMIT 100",
      )
      .all(p);
  }
  private app(p: string, id: string, a: Actor, write = false) {
    this.scope(p, a, write);
    const app = this.db
      .prepare(
        'SELECT id,name,team,revision,state,release FROM idp_applications WHERE project_id=? AND id=?',
      )
      .get(p, ref(id));
    if (!app) throw new InputError('Application not found.', 404);
    if (
      write &&
      a.role !== 'admin' &&
      !this.db
        .prepare('SELECT 1 FROM developer_teams WHERE project_id=? AND id=? AND owner=?')
        .get(p, String(app.team), a.id)
    )
      throw new InputError('Team owner required.', 403);
    return app;
  }
  wizard(p: string, id: string, a: Actor) {
    const app = this.app(p, id, a);
    const row = this.db
      .prepare('SELECT pin FROM idp_application_wizards WHERE project_id=? AND app_id=?')
      .get(p, id);
    return {
      revision: Number(app.revision),
      pin: row ? (JSON.parse(String(row.pin)) as Pin) : null,
    };
  }
  reviewedCandidates(p: string, id: string, a: Actor, releaseId: unknown) {
    const app = this.app(p, id, a),
      release = ref(releaseId);
    const row = this.db
      .prepare(
        "SELECT r.profile,r.digest,s.plan FROM software_releases r JOIN software_release_sources s ON s.project_id=r.project_id AND s.release_id=r.id WHERE r.project_id=? AND r.id=? AND r.name=? AND r.owner=? AND r.status='published'",
      )
      .get(p, release, String(app.name), String(app.team));
    if (!row || sha(String(row.plan)) !== row.digest)
      throw conflict('Published reviewed source unavailable or changed.');
    const plan = JSON.parse(String(row.plan)),
      template = String(row.profile).replace(/^category\//, '');
    const digest = canonicalWizardDigest(plan);
    const versions = this.db
      .prepare(
        "SELECT version,data FROM batch9_template_versions WHERE id=? AND json_valid(data) AND json_extract(data,'$.state')='approved' AND json_extract(data,'$.digest')=? ORDER BY version LIMIT 101",
      )
      .all(template, digest);
    if (versions.length > 100)
      throw conflict('Too many matching template versions; retire obsolete candidates.');
    return versions.flatMap((v) => {
      try {
        return [
          {
            template,
            version: String(v.version),
            ...reviewedWizardBinding(JSON.parse(String(v.data)), template, String(v.version), plan),
          },
        ];
      } catch {
        return [];
      }
    });
  }
  review(p: string, id: string, a: Actor, input: unknown, catalog: readonly Package[]) {
    const app = this.app(p, id, a);
    const x = object(input);
    exact(x, ['release', 'version']);
    const release = ref(x.release),
      version = ref(x.version);
    const row = this.db
      .prepare(
        "SELECT r.profile,r.digest,r.file_count,s.plan FROM software_releases r JOIN software_release_sources s ON s.project_id=r.project_id AND s.release_id=r.id WHERE r.project_id=? AND r.id=? AND r.name=? AND r.owner=? AND r.status='published'",
      )
      .get(p, release, String(app.name), String(app.team));
    if (!row || sha(String(row.plan)) !== row.digest)
      throw conflict('Published reviewed source unavailable or changed.');
    const template = String(row.profile).replace(/^category\//, '');
    const v = this.db
      .prepare('SELECT data FROM batch9_template_versions WHERE id=? AND version=?')
      .get(template, version);
    const registered = v ? object(JSON.parse(String(v.data))) : null;
    let evidence: ReturnType<typeof reviewedWizardBinding>;
    try {
      evidence = reviewedWizardBinding(registered, template, version, JSON.parse(String(row.plan)));
    } catch {
      throw conflict(
        'Approved template version must match the exact reviewed artifact and review evidence.',
      );
    }
    const summary = reviewSummary(JSON.parse(String(row.plan)), catalog);
    if (summary.fileCount !== Number(row.file_count))
      throw conflict('Reviewed file count changed.');
    return { template, version, release, digest: String(row.digest), ...evidence, ...summary };
  }
  save(
    p: string,
    id: string,
    a: Actor,
    input: unknown,
    catalog: readonly Package[],
    targets: readonly Target[],
  ) {
    const x = object(input);
    exact(x, ['revision', 'release', 'version', 'digest', 'reviewSha256', 'packages', 'target']);
    const expected = revision(x.revision);
    return this.tx(() => {
      this.assertActive(p);
      const app = this.app(p, id, a, true);
      if (
        app.revision !== expected ||
        app.state !== 'draft' ||
        this.db
          .prepare("SELECT 1 FROM idp_operations WHERE project_id=? AND app=? AND state='active'")
          .get(p, id)
      )
        throw conflict('Draft changed or operation active.');
      const review = this.review(p, id, a, { release: x.release, version: x.version }, catalog);
      if (x.digest !== review.digest || x.reviewSha256 !== review.reviewSha256)
        throw conflict('Review digest changed.');
      const required = review.packages.map((v) => v.name);
      if (review.packages.some((v) => v.reason))
        throw conflict(
          'Package compatibility requires review: ' +
            review.packages
              .filter((v) => v.reason)
              .map((v) => v.name)
              .join(', '),
        );
      if (
        !Array.isArray(x.packages) ||
        x.packages.some((v) => typeof v !== 'string') ||
        new Set(x.packages).size !== x.packages.length ||
        JSON.stringify([...x.packages].sort()) !== JSON.stringify(required)
      )
        throw new InputError('Selected packages must match the reviewed artifact.');
      const target =
        x.target === null
          ? null
          : targets.find(
              (t) =>
                t.project === p &&
                targetKey(t) === x.target &&
                (a.role === 'admin' || !a.environments || a.environments.includes(t.environment)),
            );
      if (x.target !== null && !target)
        throw new InputError('Select a host-configured deployment target.');
      const old = this.wizard(p, id, a).pin;
      if (
        old &&
        (old.template !== review.template ||
          old.version !== review.version ||
          old.digest !== review.digest ||
          old.release !== review.release ||
          (old.reviewSha256 !== undefined && old.reviewSha256 !== review.reviewSha256) ||
          (old.templateDigest !== undefined && old.templateDigest !== review.templateDigest))
      )
        throw conflict('Template version and reviewed source are immutable.');
      const pin: Pin = {
        templateDigest: review.templateDigest,
        reviewSha256: review.reviewSha256,
        template: review.template,
        version: review.version,
        release: review.release,
        digest: review.digest,
        packages: required,
        target: target
          ? {
              project: target.project,
              environment: target.environment,
              namespace: target.namespace,
              name: target.name,
            }
          : null,
        completed: ['template', 'capabilities', 'review', ...(target ? ['target'] : [])],
      };
      this.db
        .prepare(
          'INSERT INTO idp_application_wizards VALUES(?,?,?) ON CONFLICT(project_id,app_id) DO UPDATE SET pin=excluded.pin',
        )
        .run(p, id, JSON.stringify(pin));
      const r = this.db
        .prepare(
          'UPDATE idp_applications SET release=?,revision=revision+1 WHERE project_id=? AND id=? AND revision=?',
        )
        .run(review.release, p, id, expected);
      if (!r.changes) throw conflict('Application changed.');
      this.event(p, a, 'wizard.save', {
        app: id,
        digest: pin.digest,
        version: pin.version,
        target: pin.target,
      });
      return this.wizard(p, id, a);
    });
  }
  assertExecution(p: string, id: string, a: Actor, targets: readonly Target[]) {
    this.assertActive(p);
    const pin = this.wizard(p, id, a).pin;
    if (!pin) return; // compatibility with existing lifecycle records; new reviewed flow must be complete
    if (
      !pin.target ||
      !targets.some(
        (t) =>
          t.project === p &&
          targetKey(t) === targetKey(pin.target!) &&
          (a.role === 'admin' || !a.environments || a.environments.includes(t.environment)),
      )
    )
      throw conflict('Reviewed deployment target is not currently configured or authorized.');
    const row = this.db
      .prepare(
        'SELECT r.digest,s.plan,r.status FROM software_releases r JOIN software_release_sources s ON s.project_id=r.project_id AND s.release_id=r.id WHERE r.project_id=? AND r.id=?',
      )
      .get(p, pin.release);
    if (
      !row ||
      row.status !== 'published' ||
      row.digest !== pin.digest ||
      sha(String(row.plan)) !== pin.digest
    )
      throw conflict('Reviewed source is no longer eligible.');
    const v = this.db
      .prepare('SELECT data FROM batch9_template_versions WHERE id=? AND version=?')
      .get(pin.template, pin.version);
    try {
      const binding = reviewedWizardBinding(
        v ? JSON.parse(String(v.data)) : null,
        pin.template,
        pin.version,
        JSON.parse(String(row.plan)),
      );
      if (
        binding.reviewSha256 !== pin.reviewSha256 ||
        binding.templateDigest !== pin.templateDigest
      )
        throw Error('Review changed');
    } catch {
      throw conflict('Template approval is no longer eligible; review and save the draft again.');
    }
  }
  targets(p: string, a: Actor, targets: readonly Target[]) {
    this.scope(p, a);
    return targets
      .filter(
        (t) =>
          t.project === p &&
          (a.role === 'admin' || !a.environments || a.environments.includes(t.environment)),
      )
      .map((t) => ({
        key: targetKey(t),
        environment: t.environment,
        namespace: t.namespace,
        name: t.name,
      }));
  }
}
