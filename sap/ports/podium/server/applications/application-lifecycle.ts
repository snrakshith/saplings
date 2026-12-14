import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { InputError } from '../input.js';
import {
  healthView,
  runtimeObservation,
  stageMetric,
  type RuntimeObservation,
} from './application-journey.js';

type Actor = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
type App = {
  id: string;
  name: string;
  team: string;
  description: string;
  tags: string[];
  tenant: string | null;
  release: string | null;
  revision: number;
  state: 'draft' | 'ready' | 'archived';
};
const stages = ['review', 'provision', 'deploy', 'connect'] as const;
export type Stage = (typeof stages)[number];
type RecoveryProgress = {
  status: string;
  error: string | null;
  nextAction: string | null;
  compensation: string[];
};
type Step = {
  progress?: RecoveryProgress;
  stage: Stage;
  state: 'pending' | 'running' | 'complete' | 'retryable' | 'permanent' | 'unknown';
  attempt: number;
  evidence: string | null;
  recovery: string | null;
  lease: string | null;
  expires: number | null;
  environment?: string;
  observation?: RuntimeObservation;
};
type Operation = {
  id: string;
  app: string;
  state: 'active' | 'complete' | 'cancelled';
  steps: Step[];
};
type Result =
  | { state: 'complete'; evidence: string; observation?: RuntimeObservation }
  | { state: 'retryable' | 'permanent' | 'unknown'; recovery: string };
export type StageContext = {
  reviewedWizard?: {
    digest: string;
    release: string;
    target: { project: string; environment: string; namespace: string; name: string } | null;
  };
  project: string;
  application: App;
  operationId: string;
  stage: Stage;
  idempotencyKey: string;
  attempt: number;
  signal: AbortSignal;
  environment?: string;
};
// The host driver must enforce the stable idempotency key at the side-effect boundary.
// 'absent' means the previous attempt definitively cannot commit later.
export type ApplicationDriver = {
  execute(context: StageContext): Promise<Result>;
  reconcile(context: StageContext): Promise<Result | { state: 'absent' }>;
};
const schema = `
CREATE TABLE IF NOT EXISTS idp_applications(project_id TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL,name TEXT NOT NULL,team TEXT NOT NULL,description TEXT NOT NULL,tags TEXT NOT NULL CHECK(json_valid(tags)),tenant TEXT,release TEXT,revision INTEGER NOT NULL DEFAULT 1,state TEXT NOT NULL CHECK(state IN ('draft','ready','archived')),PRIMARY KEY(project_id,id),UNIQUE(project_id,name),FOREIGN KEY(project_id,team) REFERENCES developer_teams(project_id,id),FOREIGN KEY(project_id,tenant) REFERENCES tenants(project_id,id),FOREIGN KEY(project_id,release) REFERENCES software_releases(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS idp_operations(project_id TEXT NOT NULL, id TEXT NOT NULL, app TEXT NOT NULL, request_key TEXT NOT NULL, digest TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('active','complete','cancelled')),steps TEXT NOT NULL CHECK(json_valid(steps)),PRIMARY KEY(project_id,id),UNIQUE(project_id,request_key),FOREIGN KEY(project_id,app) REFERENCES idp_applications(project_id,id)) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS idp_one_active ON idp_operations(project_id,app) WHERE state='active';
CREATE TABLE IF NOT EXISTS idp_journey_metrics(project_id TEXT NOT NULL, operation_id TEXT NOT NULL, stage TEXT NOT NULL, attempt INTEGER NOT NULL, outcome TEXT NOT NULL, duration_ms INTEGER NOT NULL, PRIMARY KEY(project_id,operation_id,stage,attempt), FOREIGN KEY(project_id,operation_id) REFERENCES idp_operations(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS idp_events(seq INTEGER PRIMARY KEY,project_id TEXT NOT NULL,app TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,at INTEGER NOT NULL) STRICT;
CREATE TRIGGER IF NOT EXISTS idp_events_immutable_update BEFORE UPDATE ON idp_events BEGIN SELECT RAISE(ABORT,'IDP events immutable'); END;
CREATE TRIGGER IF NOT EXISTS idp_events_immutable_delete BEFORE DELETE ON idp_events BEGIN SELECT RAISE(ABORT,'IDP events immutable'); END;
`;
const key = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(v))
    throw new InputError('Invalid key.');
  return v;
};
const text = (v: unknown, max: number): string => {
  if (typeof v !== 'string' || v.length > max || /[\x00-\x1f\x7f]/.test(v))
    throw new InputError('Invalid text.');
  return v;
};
const rev = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1)
    throw new InputError('Invalid revision.');
  return v;
};
const obj = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new InputError('Invalid input.');
  return v as Record<string, unknown>;
};
const exact = (v: Record<string, unknown>, fields: string[]) => {
  if (Object.keys(v).length !== fields.length || fields.some((f) => !Object.hasOwn(v, f)))
    throw new InputError('Invalid fields.');
};
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail = (message: string) => new InputError(message, 409);
const decode = (row: Record<string, unknown>): App =>
  ({ ...row, tags: JSON.parse(String(row.tags)) }) as App;
const appCols = 'id,name,team,description,tags,tenant,release,revision,state';
const safeRef = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(v))
    throw new InputError('Invalid reference.');
  return v;
};

/** Durable Console orchestration metadata; a trusted host driver owns real side effects. */
export class ApplicationLifecycle {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
  ) {
    db.exec(schema);
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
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
      throw new InputError('Application access denied.', 403);
  }
  private owner(p: string, team: string, a: Actor) {
    const row = this.db
      .prepare('SELECT owner FROM developer_teams WHERE project_id=? AND id=?')
      .get(p, team);
    if (!row) throw new InputError('Team not found.', 404);
    if (a.role !== 'admin' && row.owner !== a.id) throw new InputError('Team owner required.', 403);
  }
  private get(p: string, id: string): App {
    const row = this.db
      .prepare('SELECT ' + appCols + ' FROM idp_applications WHERE project_id=? AND id=?')
      .get(p, key(id));
    if (!row) throw new InputError('Application not found.', 404);
    return decode(row);
  }
  read(p: string, id: string, a: Actor) {
    this.scope(p, a);
    return this.get(p, id);
  }
  private event(p: string, id: string, actor: string, action: string) {
    this.db
      .prepare('INSERT INTO idp_events(project_id,app,actor,action,at) VALUES(?,?,?,?,?)')
      .run(p, id, actor, action, this.now());
  }
  create(p: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    const x = obj(input);
    exact(x, ['id', 'name', 'team', 'description', 'tags']);
    const id = key(x.id),
      name = key(x.name),
      team = key(x.team),
      description = text(x.description, 500);
    if (!Array.isArray(x.tags) || x.tags.length > 20) throw new InputError('Invalid tags.');
    const tags = x.tags.map(key);
    if (new Set(tags).size !== tags.length) throw new InputError('Duplicate tags.');
    return this.tx(() => {
      this.owner(p, team, a);
      const r = this.db
        .prepare(
          "INSERT INTO idp_applications(project_id,id,name,team,description,tags,state) VALUES(?,?,?,?,?,?,'draft') ON CONFLICT DO NOTHING",
        )
        .run(p, id, name, team, description, JSON.stringify(tags));
      if (!r.changes) throw fail('Application already exists.');
      this.event(p, id, a.id, 'create');
      return this.get(p, id);
    });
  }
  list(p: string, a: Actor, query: unknown = {}) {
    this.scope(p, a);
    const q = obj(query);
    if (Object.keys(q).some((k) => !['after', 'name', 'tag'].includes(k)))
      throw new InputError('Unknown filter.');
    const after = q.after === undefined ? '' : key(q.after),
      name = q.name === undefined ? '' : key(q.name),
      tag = q.tag === undefined ? '' : key(q.tag);
    const rows = this.db
      .prepare(
        'SELECT ' +
          appCols +
          " FROM idp_applications WHERE project_id=? AND id>? AND (?='' OR instr(name,?)>0) AND (?='' OR EXISTS(SELECT 1 FROM json_each(tags) WHERE value=?)) ORDER BY id LIMIT 51",
      )
      .all(p, after, name, name, tag, tag);
    const items = rows.slice(0, 50).map(decode);
    return { items, next: rows.length > 50 ? items[49]!.id : null };
  }
  /** Bounded, project-authorized directory projection; archived applications are not discoverable. */
  search(p: string, a: Actor, query: string, cursor = '') {
    this.scope(p, a);
    const term = text(query, 100).trim().toLowerCase();
    if (!term) throw new InputError('Invalid application search.');
    const after = cursor === '' ? '' : key(cursor);
    const rows = this.db
      .prepare(
        "SELECT id,name,state FROM idp_applications WHERE project_id=? AND id>? AND state!='archived' AND (instr(lower(id),?)>0 OR instr(lower(name),?)>0 OR EXISTS(SELECT 1 FROM json_each(tags) WHERE instr(lower(value),?)>0)) ORDER BY id LIMIT 51",
      )
      .all(p, after, term, term, term) as unknown as Pick<App, 'id' | 'name' | 'state'>[];
    const items = rows.slice(0, 50).map((row) => ({ ...row }));
    return { items, next: rows.length > 50 ? items[49]!.id : null };
  }
  bind(p: string, id: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    const x = obj(input);
    exact(x, ['revision', 'tenant', 'release']);
    const expected = rev(x.revision),
      tenant = x.tenant === null ? null : key(x.tenant),
      release = x.release === null ? null : safeRef(x.release);
    return this.tx(() => {
      const app = this.get(p, id);
      this.owner(p, app.team, a);
      if (app.revision !== expected || app.state === 'archived' || this.active(p, id))
        throw fail('Application changed or operation active.');
      if (app.state === 'ready' && (!tenant || !release))
        throw fail('Ready application requires bindings.');
      const pin = this.wizard(p, id);
      if (pin && release !== pin.release) throw fail('Reviewed release is immutable.');
      if (
        tenant &&
        !this.db.prepare('SELECT 1 FROM tenants WHERE project_id=? AND id=?').get(p, tenant)
      )
        throw new InputError('Tenant not found in project.', 404);
      if (
        release &&
        !this.db
          .prepare(
            "SELECT 1 FROM software_releases WHERE project_id=? AND id=? AND name=? AND owner=? AND status='published'",
          )
          .get(p, release, app.name, app.team)
      )
        throw new InputError('Published application release not found.', 404);
      this.db
        .prepare(
          'UPDATE idp_applications SET tenant=?,release=?,revision=revision+1 WHERE project_id=? AND id=?',
        )
        .run(tenant, release, p, id);
      this.event(p, id, a.id, 'bind');
      return this.get(p, id);
    });
  }
  transition(p: string, id: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    const x = obj(input);
    exact(x, ['revision', 'state']);
    const expected = rev(x.revision);
    return this.tx(() => {
      const app = this.get(p, id);
      this.owner(p, app.team, a);
      if (app.revision !== expected || this.active(p, id))
        throw fail('Application changed or operation active.');
      if (!(
        (app.state === 'draft' && x.state === 'ready' && app.tenant && app.release) ||
        (app.state === 'ready' && x.state === 'archived') ||
        (app.state === 'archived' && x.state === 'draft')
      ))
        throw fail('Invalid application transition.');
      if (x.state === 'ready') this.assertBindings(p, app);
      this.db
        .prepare(
          'UPDATE idp_applications SET state=?,revision=revision+1 WHERE project_id=? AND id=?',
        )
        .run(String(x.state), p, id);
      this.event(p, id, a.id, 'transition:' + x.state);
      return this.get(p, id);
    });
  }
  private assertBindings(p: string, app: App) {
    const pin = this.wizard(p, app.id);
    if (pin && (!pin.target || pin.release !== app.release))
      throw fail('Reviewed wizard must be completed before execution.');
    if (
      !app.tenant ||
      !app.release ||
      !this.db.prepare('SELECT 1 FROM tenants WHERE project_id=? AND id=?').get(p, app.tenant) ||
      !this.db
        .prepare(
          "SELECT 1 FROM software_releases WHERE project_id=? AND id=? AND name=? AND owner=? AND status='published'",
        )
        .get(p, app.release, app.name, app.team)
    )
      throw fail('Application bindings are no longer eligible.');
  }
  private active(p: string, id: string) {
    return this.db
      .prepare("SELECT 1 FROM idp_operations WHERE project_id=? AND app=? AND state='active'")
      .get(p, id);
  }
  private op(p: string, id: string): Operation {
    const row = this.db
      .prepare('SELECT id,app,state,steps FROM idp_operations WHERE project_id=? AND id=?')
      .get(p, safeRef(id));
    if (!row) throw new InputError('Operation not found.', 404);
    return { ...row, steps: JSON.parse(String(row.steps)) } as Operation;
  }
  private save(p: string, op: Operation) {
    this.db
      .prepare('UPDATE idp_operations SET state=?,steps=? WHERE project_id=? AND id=?')
      .run(op.state, JSON.stringify(op.steps), p, op.id);
  }
  private public(op: Operation) {
    return {
      ...op,
      steps: op.steps.map(({ lease: _lease, observation: _observation, ...step }) => ({
        ...step,
        progress: this.progress(step),
      })),
    };
  }
  private progress(step: Pick<Step, 'stage' | 'state'>): RecoveryProgress {
    const failed = ['retryable', 'permanent', 'unknown'].includes(step.state);
    return {
      status: failed ? 'failed' : step.state,
      error: failed ? 'Stage ' + step.stage + ' did not complete.' : null,
      nextAction: failed
        ? step.state === 'permanent'
          ? 'Escalate for independent recovery review.'
          : 'Reconcile provider outcome before retrying.'
        : null,
      compensation: failed
        ? [
            'Preserve prior completed stage evidence.',
            'Inspect ' + step.stage + ' provider state; do not repeat uncertain side effects.',
            'Require separately authorized compensating action if resources exist.',
          ]
        : [],
    };
  }
  private wizard(p: string, id: string) {
    if (
      !this.db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='idp_application_wizards'",
        )
        .get()
    )
      return undefined;
    const row = this.db
      .prepare('SELECT pin FROM idp_application_wizards WHERE project_id=? AND app_id=?')
      .get(p, id);
    return row
      ? (JSON.parse(String(row.pin)) as NonNullable<StageContext['reviewedWizard']>)
      : undefined;
  }
  private environmentScope(a: Actor, op: Operation) {
    const environment = op.steps[0]?.environment;
    if (
      environment &&
      a.role !== 'admin' &&
      a.environments &&
      !a.environments.includes(environment)
    )
      throw new InputError('Environment access denied.', 403);
  }
  journey(p: string, id: string, a: Actor) {
    this.scope(p, a);
    const app = this.get(p, id);
    const row = this.db
      .prepare(
        'SELECT id FROM idp_operations WHERE project_id=? AND app=? ORDER BY rowid DESC LIMIT 1',
      )
      .get(p, id);
    const op = row ? this.op(p, String(row.id)) : undefined;
    if (op) this.environmentScope(a, op);
    const environment = op?.steps[0]?.environment ?? null;
    const observed = op?.steps.find((s) => s.stage === 'connect')?.observation;
    const health =
      app.state === 'ready' && environment && app.tenant && app.release
        ? healthView(
            observed,
            { project: p, application: id, tenant: app.tenant, release: app.release, environment },
            this.now(),
          )
        : { status: 'unknown', observedAt: null, reason: 'No scoped connection evidence' };
    const metrics = op
      ? this.db
          .prepare(
            'SELECT stage,attempt,outcome,duration_ms AS durationMs FROM idp_journey_metrics WHERE project_id=? AND operation_id=? ORDER BY rowid',
          )
          .all(p, op.id)
      : [];
    return { app, environment, operation: op ? this.public(op) : null, health, metrics };
  }
  operation(p: string, id: string, a: Actor) {
    this.scope(p, a);
    const op = this.op(p, id);
    this.environmentScope(a, op);
    return this.public(op);
  }
  start(p: string, id: string, a: Actor, input: unknown) {
    this.scope(p, a, true);
    const x = obj(input);
    exact(
      x,
      x.environment === undefined ? ['revision', 'key'] : ['revision', 'key', 'environment'],
    );
    const expected = rev(x.revision),
      request = key(x.key);
    const environment = x.environment === undefined ? undefined : key(x.environment);
    if (
      environment &&
      (!['development', 'staging', 'production'].includes(environment) ||
        (a.role !== 'admin' && a.environments && !a.environments.includes(environment)))
    )
      throw new InputError('Environment access denied.', 403);
    const hash = digest(environment ? [id, expected, environment] : [id, expected]);
    return this.tx(() => {
      const app = this.get(p, id);
      this.owner(p, app.team, a);
      const old = this.db
        .prepare('SELECT id,digest FROM idp_operations WHERE project_id=? AND request_key=?')
        .get(p, request);
      if (old) {
        if (old.digest !== hash) throw fail('Idempotency key conflict.');
        const existing = this.op(p, String(old.id));
        this.environmentScope(a, existing);
        return this.public(existing);
      }
      if (app.revision !== expected || app.state !== 'ready' || this.active(p, id))
        throw fail('Application not ready or operation active.');
      this.assertBindings(p, app);
      const op: Operation = {
        id: randomUUID(),
        app: id,
        state: 'active',
        steps: stages.map((stage) => ({
          stage,
          state: 'pending',
          attempt: 0,
          evidence: null,
          recovery: null,
          lease: null,
          expires: null,
          ...(environment ? { environment } : {}),
        })),
      };
      this.db
        .prepare(
          'INSERT INTO idp_operations(project_id,id,app,request_key,digest,state,steps) VALUES(?,?,?,?,?,?,?)',
        )
        .run(p, op.id, id, request, hash, op.state, JSON.stringify(op.steps));
      this.event(p, id, a.id, 'operation.start');
      return this.public(op);
    });
  }
  cancel(p: string, id: string, a: Actor) {
    this.scope(p, a, true);
    return this.tx(() => {
      const op = this.op(p, id),
        app = this.get(p, op.app);
      this.environmentScope(a, op);
      this.owner(p, app.team, a);
      if (
        op.state !== 'active' ||
        op.steps.some(
          (s) =>
            s.state === 'running' ||
            s.state === 'unknown' ||
            (s.stage !== 'review' && s.attempt > 0),
        )
      )
        throw fail('Operation cannot be safely cancelled.');
      op.state = 'cancelled';
      this.save(p, op);
      this.event(p, app.id, a.id, 'operation.cancel');
      return this.public(op);
    });
  }
  /** Host-injected driver only. A stable key identifies the side effect across crashes and attempts. */
  async advance(p: string, id: string, a: Actor, driver: ApplicationDriver, timeout = 3000) {
    this.scope(p, a, true);
    if (!Number.isSafeInteger(timeout) || timeout < 10 || timeout > 30000)
      throw new InputError('Invalid stage timeout.');
    const claim = this.tx(() => {
      const op = this.op(p, id),
        app = this.get(p, op.app);
      this.environmentScope(a, op);
      this.owner(p, app.team, a);
      if (op.state !== 'active') throw fail('Operation inactive.');
      const step = op.steps.find((s) => s.state !== 'complete');
      if (!step || step.state === 'permanent') throw fail('No recoverable stage.');
      if (step.state === 'running' && step.expires! > this.now())
        throw fail('Stage already leased.');
      const reconcile = step.attempt > 0;
      if (!reconcile) this.assertBindings(p, app);
      const lease = randomUUID();
      step.state = 'running';
      step.progress = this.progress(step);
      step.attempt++;
      step.lease = lease;
      step.expires = this.now() + timeout + 5000;
      this.save(p, op);
      this.event(p, app.id, a.id, 'stage.claim:' + step.stage);
      return {
        app,
        stage: step.stage,
        attempt: step.attempt,
        lease,
        reconcile,
        environment: step.environment,
        startedAt: this.now(),
      };
    });
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ctx: StageContext = {
      reviewedWizard: this.wizard(p, claim.app.id),
      project: p,
      application: claim.app,
      operationId: id,
      stage: claim.stage,
      idempotencyKey: digest([p, id, claim.stage]),
      attempt: claim.attempt,
      signal: controller.signal,
      ...(claim.environment ? { environment: claim.environment } : {}),
    };
    let result: Result;
    try {
      const work = async () => {
        if (claim.reconcile) {
          const observed = await driver.reconcile(ctx);
          if (observed.state !== 'absent') return observed;
          if (controller.signal.aborted) throw Error('timeout');
          this.assertBindings(p, claim.app);
        }
        return driver.execute(ctx);
      };
      const outcome = await Promise.race([
        work(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(Error('timeout'));
          }, timeout);
        }),
      ]);
      if (outcome.state === 'complete') {
        let observation: RuntimeObservation | undefined;
        if (outcome.observation !== undefined) {
          if (
            claim.stage !== 'connect' ||
            !claim.environment ||
            !claim.app.tenant ||
            !claim.app.release
          )
            throw Error('Unexpected connection evidence');
          observation = runtimeObservation(
            outcome.observation,
            {
              project: p,
              application: claim.app.id,
              tenant: claim.app.tenant,
              release: claim.app.release,
              environment: claim.environment,
            },
            this.now(),
          );
        }
        result = {
          state: 'complete',
          evidence: safeRef(outcome.evidence),
          ...(observation ? { observation } : {}),
        };
      } else if (
        ['retryable', 'permanent', 'unknown'].includes(outcome.state) &&
        'recovery' in outcome
      )
        result = { state: outcome.state, recovery: safeRef(outcome.recovery) };
      else throw Error('invalid driver result');
    } catch {
      result = { state: 'unknown', recovery: 'reconcile-provider-outcome' };
    } finally {
      if (timer) clearTimeout(timer);
    }
    return this.tx(() => {
      const op = this.op(p, id),
        step = op.steps.find((s) => s.stage === claim.stage)!;
      if (step.lease !== claim.lease || step.state !== 'running' || step.expires! <= this.now())
        throw fail('Stage lease expired or replaced.');
      step.state = result.state;
      step.lease = null;
      step.expires = null;
      step.evidence = result.state === 'complete' ? result.evidence : null;
      step.recovery = result.state === 'complete' ? null : result.recovery;
      step.progress = this.progress(step);
      if (result.state === 'complete' && result.observation) step.observation = result.observation;
      const metric = stageMetric(
        step.stage,
        result.state,
        claim.startedAt,
        this.now(),
        claim.attempt,
      );
      this.db
        .prepare(
          'INSERT INTO idp_journey_metrics(project_id,operation_id,stage,attempt,outcome,duration_ms) VALUES(?,?,?,?,?,?)',
        )
        .run(p, id, metric.stage, metric.attempt, metric.outcome, metric.durationMs);
      if (op.steps.every((s) => s.state === 'complete')) op.state = 'complete';
      this.save(p, op);
      this.event(p, op.app, a.id, 'stage.' + result.state + ':' + step.stage);
      return this.public(op);
    });
  }
}
