import { CatalogComponentStore } from '../../catalog/catalog-components.js';
import { DeveloperTeams } from '../../teams/developer-teams.js';
import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { GeneratedFile } from '@saplings/mcp';
import type {
  LiveOperation,
  LiveStage,
  ProvisioningPreview,
  ProvisionedProjectSummary,
  CiEvidence,
} from '../../../project-provisioning.js';
import { InputError } from '../../input.js';
import { canonicalFiles, planDigest, validateInput } from './preview.js';
import { ScmFailure, type ScmProvider } from './github.js';

type Row = { data: string; files: string; request_key: string };
export const stages: LiveStage[] = ['create', 'publish', 'verify', 'govern', 'register'];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** Host qualification gates bind each approved template to the exact catalog snapshot digest. */
export type Qualification = Partial<
  Record<'api-as-a-service' | 'internal-enterprise-tools' | 'mobile-saas', string>
>;
export class LiveProvisioning {
  private readonly table: string;
  private readonly active = new Set<string>();
  private readonly teams: DeveloperTeams;
  private readonly catalog?: CatalogComponentStore;
  private readonly mode: 'live' | 'mock';
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
    mode: 'live' | 'mock' = 'live',
    reuse?: { catalog: CatalogComponentStore; teams: DeveloperTeams },
  ) {
    this.mode = mode;
    this.teams = reuse?.teams ?? new DeveloperTeams(db, now);
    if (mode === 'live') this.catalog = reuse?.catalog ?? new CatalogComponentStore(db);
    this.table =
      mode === 'mock' ? 'project_provisioning_mock_pipeline' : 'project_provisioning_live';
    db.exec(`
      CREATE TABLE IF NOT EXISTS ${this.table} (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, request_key TEXT NOT NULL, preview_id TEXT NOT NULL UNIQUE,
        project_id TEXT NOT NULL UNIQUE, destination TEXT NOT NULL UNIQUE, data TEXT NOT NULL,
        files TEXT NOT NULL, UNIQUE(actor,request_key)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS project_provisioning_events (sequence INTEGER PRIMARY KEY, mode TEXT NOT NULL, operation_id TEXT NOT NULL, actor TEXT NOT NULL, project_id TEXT NOT NULL, digest TEXT NOT NULL, stage TEXT NOT NULL, state TEXT NOT NULL, repository_id TEXT, at INTEGER NOT NULL, version INTEGER NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS project_provisioning_events_scope ON project_provisioning_events(mode,operation_id,sequence);
      CREATE TRIGGER IF NOT EXISTS provisioning_events_no_update BEFORE UPDATE ON project_provisioning_events BEGIN SELECT RAISE(ABORT,'Provisioning events are append-only'); END;
      CREATE TRIGGER IF NOT EXISTS provisioning_events_no_delete BEFORE DELETE ON project_provisioning_events BEGIN SELECT RAISE(ABORT,'Provisioning events are append-only'); END;
      CREATE TABLE IF NOT EXISTS project_provisioning_mock_registrations (
        operation_id TEXT PRIMARY KEY, actor TEXT NOT NULL, project_id TEXT NOT NULL,
        data TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS project_provisioning_bindings (
        project_id TEXT PRIMARY KEY REFERENCES projects(id), repository_id TEXT NOT NULL UNIQUE,
        repository_url TEXT NOT NULL, commit_sha TEXT NOT NULL, category TEXT NOT NULL,
        foundation TEXT NOT NULL, source_commit TEXT NOT NULL, digest TEXT NOT NULL
      ) STRICT;
    `);
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  private row(actor: string, id: string): Row {
    if (!uuid.test(id)) throw new InputError('Invalid operation ID.');
    const row = this.db
      .prepare(`SELECT data,files,request_key FROM ${this.table} WHERE actor=? AND id=?`)
      .get(actor, id) as Row | undefined;
    if (!row) throw new InputError('Provisioning operation not found.', 404);
    return row;
  }
  /** Explicit recovery is safe for mock mode only: its provider is durable and idempotent. */
  recoverMock(actor: string, id: string): LiveOperation {
    if (this.mode !== 'mock')
      throw new InputError('Live mutation recovery requires independent provider evidence.', 409);
    return this.tx(() => {
      const op = this.status(actor, id);
      if (op.state !== 'reconciliation_required' && op.state !== 'running')
        throw new InputError('Operation does not require recovery.', 409);
      if (op.state === 'running' && (this.active.has(id) || this.now() - op.updatedAt < 60000))
        throw new InputError(
          'Mock claim is still active; inspect after the recovery grace period.',
          409,
        );
      const attempts = op.journal.filter(
        (entry) => entry.stage === op.stage && entry.outcome === 'started',
      ).length;
      if (attempts >= 3) throw new InputError('Mock retry limit reached.', 409);
      if (op.state === 'running')
        op.journal.push({ stage: op.stage, outcome: 'uncertain', at: this.now() });
      op.state = 'queued';
      delete op.reason;
      delete op.claim;
      this.save(op);
      return op;
    });
  }
  /** Local legacy creation must honor reservations made by the live route. */
  reserved(project: string) {
    return Boolean(this.db.prepare(`SELECT 1 FROM ${this.table} WHERE project_id=?`).get(project));
  }
  status(actor: string, id: string): LiveOperation {
    return JSON.parse(this.row(actor, id).data) as LiveOperation;
  }
  /** Bounded global operational metrics; no project, actor, repository, digest or source labels. */
  metricSnapshot() {
    const states = [
      'queued',
      'running',
      'reconciliation_required',
      'failed',
      'cancelled',
      'succeeded',
    ] as const;
    const counts = Object.fromEntries(states.map((state) => [state, 0])) as Record<
      (typeof states)[number],
      number
    >;
    let oldestQueuedAgeMs = 0,
      retries = 0,
      policyFailures = 0,
      uncertainAttempts = 0,
      activeGovernanceFailures = 0;
    const rows = this.db.prepare(`SELECT data FROM ${this.table} LIMIT 1000`).all() as {
      data: string;
    }[];
    for (const { data } of rows) {
      const op = JSON.parse(data) as LiveOperation;
      if (Object.hasOwn(counts, op.state)) counts[op.state]++;
      if (op.state === 'queued')
        oldestQueuedAgeMs = Math.max(oldestQueuedAgeMs, Math.max(0, this.now() - op.updatedAt));
      for (const stage of stages) {
        retries += Math.max(
          0,
          op.journal.filter((entry) => entry.stage === stage && entry.outcome === 'started')
            .length - 1,
        );
      }
      uncertainAttempts += op.journal.filter((entry) => entry.outcome === 'uncertain').length;
      if (op.stage === 'govern' && op.state === 'reconciliation_required')
        activeGovernanceFailures++;
      policyFailures += op.journal.filter(
        (entry) => entry.stage === 'govern' && entry.outcome === 'uncertain',
      ).length;
    }
    return {
      counts,
      oldestQueuedAgeMs,
      retries,
      policyFailures,
      uncertainAttempts,
      activeGovernanceFailures,
    };
  }
  diagnostics(actor: string) {
    const rows = this.db.prepare(`SELECT data FROM ${this.table} WHERE actor=?`).all(actor) as {
      data: string;
    }[];
    const counts: Record<string, number> = {
      queued: 0,
      running: 0,
      reconciliation_required: 0,
      failed: 0,
      cancelled: 0,
      succeeded: 0,
    };
    let oldestQueuedAt: number | null = null;
    for (const row of rows) {
      const op = JSON.parse(row.data) as LiveOperation;
      counts[op.state] = (counts[op.state] ?? 0) + 1;
      if (op.state === 'queued')
        oldestQueuedAt =
          oldestQueuedAt === null ? op.updatedAt : Math.min(oldestQueuedAt, op.updatedAt);
    }
    const oldestQueuedAgeMs =
      oldestQueuedAt === null ? null : Math.max(0, this.now() - oldestQueuedAt);
    const alerts: string[] = [];
    if (oldestQueuedAgeMs !== null && oldestQueuedAgeMs > 300000)
      alerts.push('Provisioning queue older than five minutes.');
    if (counts.reconciliation_required > 0)
      alerts.push('Uncertain provider outcomes require investigation.');
    if (
      rows.some((row) => {
        const op = JSON.parse(row.data) as LiveOperation;
        return (
          op.state === 'running' &&
          this.now() -
            (op.journal.filter((entry) => entry.outcome === 'started').at(-1)?.at ?? op.updatedAt) >
            300000
        );
      })
    )
      alerts.push('Long-running claim requires inspection.');
    return { counts, oldestQueuedAgeMs, alerts };
  }
  private event(op: LiveOperation) {
    this.db
      .prepare(
        'INSERT INTO project_provisioning_events(mode,operation_id,actor,project_id,digest,stage,state,repository_id,at,version) VALUES(?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        op.mode,
        op.id,
        op.actor,
        op.input.id,
        op.digest,
        op.stage,
        op.state,
        op.repository?.id ?? null,
        op.updatedAt,
        op.version ?? 0,
      );
  }
  private save(op: LiveOperation, record = true) {
    op.updatedAt = this.now();
    op.version = (op.version ?? 0) + 1;
    this.db.prepare(`UPDATE ${this.table} SET data=? WHERE id=?`).run(JSON.stringify(op), op.id);
    if (record) this.event(op);
  }
  projectSummary(project: string): ProvisionedProjectSummary | null {
    if (this.mode !== 'live') return null;
    const row = this.db
      .prepare(`SELECT data FROM ${this.table} WHERE project_id=?`)
      .get(project) as { data: string } | undefined;
    if (!row) return null;
    const op = JSON.parse(row.data) as LiveOperation;
    if (
      op.state !== 'succeeded' ||
      op.mode !== 'live' ||
      !op.repository ||
      !op.commit ||
      !op.registration
    )
      return null;
    return {
      projectId: project,
      componentId: op.registration.componentId,
      name: op.input.name,
      ...(op.input.description ? { description: op.input.description } : {}),
      category: op.input.category,
      foundation: op.input.foundation,
      repository: op.repository,
      commit: op.commit,
      sourceCommit: op.sourceCommit,
      digest: op.digest,
      registeredAt: op.journal.at(-1)?.at ?? op.updatedAt,
      ci: op.ci,
      runtimeStatus: 'not-verified',
      securityStatus: 'not-verified',
    };
  }
  /** Only a successful, immutable provisioning binding can select a remote repository. */
  async refreshCatalogEvidence(
    project: string,
    component: string,
    commit: string,
    provider?: ScmProvider,
  ) {
    const summary = this.projectSummary(project);
    if (!summary || summary.componentId !== component) return undefined;
    if (!provider?.repositoryEvidence)
      throw new InputError('Provisioned repository evidence unavailable.', 503);
    const row = this.db
      .prepare('SELECT data FROM project_provisioning_live WHERE project_id=?')
      .get(project) as { data: string };
    const op = JSON.parse(row.data) as LiveOperation;
    const result = await provider.repositoryEvidence(op.input, summary.repository, commit);
    if (
      result.repositoryId !== summary.repository.id ||
      result.repository !== op.input.owner + '/' + op.input.repository ||
      result.commit !== commit
    )
      throw new InputError('Provisioned repository identity changed.', 409);
    return result;
  }
  recordCi(actor: string, id: string, evidence: CiEvidence) {
    return this.tx(() => {
      const op = this.status(actor, id);
      if (op.mode !== evidence.mode || op.commit !== evidence.commit || !op.repository)
        throw new InputError('CI evidence is not bound to operation commit.', 409);
      op.ci = { ...evidence, observedAt: this.now() };
      this.save(op);
      return op.ci;
    });
  }
  events(actor: string, id: string) {
    this.row(actor, id);
    return this.db
      .prepare(
        'SELECT sequence,stage,state,repository_id,at,version,digest FROM project_provisioning_events WHERE mode=? AND operation_id=? AND actor=? ORDER BY sequence DESC LIMIT 200',
      )
      .all(this.mode, id, actor);
  }
  /** Scheduler candidates never include running or uncertain remote mutations. */
  queued(): LiveOperation[] {
    return (
      this.db
        .prepare(
          `SELECT data FROM ${this.table} WHERE json_extract(data,'$.state')='queued' ORDER BY rowid LIMIT 1000`,
        )
        .all() as { data: string }[]
    ).map((r) => JSON.parse(r.data) as LiveOperation);
  }
  list(actor: string): LiveOperation[] {
    return (
      this.db
        .prepare(`SELECT data FROM ${this.table} WHERE actor=? ORDER BY rowid DESC LIMIT 50`)
        .all(actor) as { data: string }[]
    ).map((r) => JSON.parse(r.data) as LiveOperation);
  }
  submit(
    actor: string,
    key: string,
    preview: ProvisioningPreview,
    files: GeneratedFile[],
    owners: readonly string[],
    qualified: Qualification,
  ): LiveOperation {
    if (!uuid.test(key)) throw new InputError('Invalid request key.');
    validateInput(preview.input, owners);
    if (
      this.mode === 'live' &&
      (!preview.sourceCommit || qualified[preview.input.category] !== preview.snapshotDigest)
    )
      throw new InputError(
        'Existing template snapshot is not approved for live provisioning.',
        409,
      );
    if (
      planDigest(
        preview.input,
        preview.snapshotDigest,
        preview.sourceCommit,
        canonicalFiles(files),
      ) !== preview.digest
    )
      throw new InputError('Reviewed artifact changed.', 409);
    return this.tx(() => {
      const previous = this.db
        .prepare(`SELECT data FROM ${this.table} WHERE actor=? AND request_key=?`)
        .get(actor, key) as { data: string } | undefined;
      if (previous) {
        const op = JSON.parse(previous.data) as LiveOperation;
        if (op.previewId !== preview.id || op.digest !== preview.digest)
          throw new InputError('Idempotency conflict.', 409);
        return op;
      }
      const destination = preview.input.owner + '/' + preview.input.repository;
      if (
        this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(preview.input.id) ||
        this.db
          .prepare(
            `SELECT 1 FROM ${this.table} WHERE project_id=? OR destination=? OR preview_id=?`,
          )
          .get(preview.input.id, destination, preview.id)
      )
        throw new InputError('Project, destination or review already reserved.', 409);
      const count = this.db.prepare(`SELECT count(*) AS n FROM ${this.table}`).get() as {
        n: number;
      };
      if (count.n >= 1000) throw new InputError('Provisioning capacity reached.', 429);
      const op: LiveOperation = {
        id: randomUUID(),
        actor,
        input: preview.input,
        previewId: preview.id,
        digest: preview.digest,
        sourceCommit: preview.sourceCommit ?? 'mock-unattested',
        snapshotDigest: preview.snapshotDigest,
        mode: this.mode,
        state: 'queued',
        stage: 'create',
        createdAt: this.now(),
        updatedAt: this.now(),
        journal: [],
        version: 1,
      };
      this.db
        .prepare(`INSERT INTO ${this.table} VALUES (?,?,?,?,?,?,?,?)`)
        .run(
          op.id,
          actor,
          key,
          preview.id,
          op.input.id,
          destination,
          JSON.stringify(op),
          JSON.stringify(files),
        );
      this.event(op);
      return op;
    });
  }
  replay(
    actor: string,
    key: string,
    previewId: string,
    digest: string,
    owners: readonly string[],
  ): LiveOperation | undefined {
    const row = this.db
      .prepare(`SELECT data FROM ${this.table} WHERE actor=? AND request_key=?`)
      .get(actor, key) as { data: string } | undefined;
    if (!row) return;
    const op = JSON.parse(row.data) as LiveOperation;
    if (op.previewId !== previewId || op.digest !== digest)
      throw new InputError('Idempotency conflict.', 409);
    validateInput(op.input, owners);
    return op;
  }
  cancel(actor: string, id: string): LiveOperation {
    return this.tx(() => {
      const op = JSON.parse(this.row(actor, id).data) as LiveOperation;
      if (op.state !== 'queued' || op.stage !== 'create')
        throw new InputError('Cannot cancel after remote execution has begun.', 409);
      op.state = 'cancelled';
      // Release only pre-effect reservations. Retain immutable history and request key.
      this.db
        .prepare(`UPDATE ${this.table} SET project_id=?,destination=?,files='[]' WHERE id=?`)
        .run('cancelled:' + op.id, 'cancelled:' + op.id, op.id);
      this.save(op);
      return op;
    });
  }
  /** Only positively safe read/registration stages can be requeued after a completed failed attempt.
   * A stranded RUNNING operation and uncertain remote mutation stay quarantined.
   */
  retryReadOnly(
    actor: string,
    id: string,
    owners: readonly string[],
    qualified: Qualification,
  ): LiveOperation {
    return this.tx(() => {
      const op = this.status(actor, id);
      validateInput(op.input, owners);
      if (this.mode === 'live' && qualified[op.input.category] !== op.snapshotDigest)
        throw new InputError('Template qualification no longer valid.', 409);
      if (op.state !== 'reconciliation_required' || !['verify', 'register'].includes(op.stage))
        throw new InputError(
          'Only failed verification or registration may be safely requeued.',
          409,
        );
      const attempts = op.journal.filter(
        (entry) => entry.stage === op.stage && entry.outcome === 'started',
      ).length;
      if (attempts >= 3)
        throw new InputError('Retry limit reached; operator investigation required.', 409);
      const jitter =
        parseInt(
          createHash('sha256')
            .update(id + ':' + attempts)
            .digest('hex')
            .slice(0, 4),
          16,
        ) % 500;
      const delay = Math.max(1000 * 2 ** attempts + jitter, (op.retryAfter ?? 0) - op.updatedAt);
      if (this.now() - op.updatedAt < delay) throw new InputError('Retry backoff is active.', 429);
      op.state = 'queued';
      delete op.reason;
      delete op.claim;
      this.save(op);
      return op;
    });
  }
  /** Read-only live reconciliation; never adopt by name and never repeat a remote write. */
  async reconcile(
    actor: string,
    id: string,
    provider: ScmProvider,
    owners: readonly string[],
    qualified: Qualification,
  ): Promise<LiveOperation> {
    if (this.mode !== 'live') throw new InputError('Live reconciliation required.');
    const { op, files } = this.tx(() => {
      const row = this.row(actor, id),
        op = JSON.parse(row.data) as LiveOperation;
      validateInput(op.input, owners);
      if (qualified[op.input.category] !== op.snapshotDigest)
        throw new InputError('Template qualification revoked.', 409);
      if (
        op.state === 'running' &&
        (this.active.has(id) || (op.leaseUntil ?? op.updatedAt + 60000) > this.now())
      )
        throw new InputError('Active claim cannot be reconciled.', 409);
      if (!['running', 'reconciliation_required'].includes(op.state))
        throw new InputError('Operation does not require reconciliation.', 409);
      if (!op.repository)
        throw new InputError(
          'Immutable repository receipt missing; independent provider audit required.',
          409,
        );
      if ((op.retryAfter ?? 0) > this.now())
        throw new InputError('Provider retry backoff is active.', 429);
      const files = canonicalFiles(JSON.parse(row.files));
      if (planDigest(op.input, op.snapshotDigest, op.sourceCommit, files) !== op.digest)
        throw new InputError('Artifact integrity failure.', 409);
      if (
        provider.sourceBlockers?.(files).length ||
        provider.qualificationBlockers?.(op.input.category, op.snapshotDigest).length
      )
        throw new InputError('Current source qualification policy blocks reconciliation.', 409);
      op.state = 'running';
      op.claim = randomUUID();
      op.leaseUntil = this.now() + 60000;
      this.save(op);
      return { op, files };
    });
    this.active.add(id);
    const finish = (success: boolean) =>
      this.tx(() => {
        const current = this.status(actor, id);
        if (current.claim !== op.claim || current.state !== 'running')
          throw new InputError('Reconciliation claim lost.', 409);
        if (success) {
          op.state = 'queued';
          if (op.stage === 'publish') op.commit = op.candidateCommit;
          if (op.stage === 'create' || op.stage === 'publish' || op.stage === 'govern') {
            op.journal.push({ stage: op.stage, outcome: 'completed', at: this.now() });
            op.stage = stages[stages.indexOf(op.stage) + 1];
          }
          delete op.reason;
          delete op.failureCode;
          delete op.retryAfter;
        } else {
          op.state = 'reconciliation_required';
          op.reason = 'Read-only reconciliation could not establish required remote evidence.';
        }
        delete op.claim;
        delete op.leaseUntil;
        this.save(op);
        return op;
      });
    try {
      if (op.stage === 'create') {
        if (!provider.inspect) throw Error('Inspect unsupported');
        await provider.inspect(op.input, op.repository!);
      } else if (op.stage === 'publish') {
        if (!op.candidateCommit) throw Error('Candidate receipt missing');
        await provider.verify(op.input, op.repository!, op.candidateCommit, files);
      } else {
        await provider.verify(op.input, op.repository!, op.commit!, files);
        if (op.stage === 'govern' || op.stage === 'register')
          await provider.verifyPolicy(op.input, op.repository!);
      }
      return finish(true);
    } catch {
      return finish(false);
    } finally {
      this.active.delete(id);
    }
  }
  async advance(
    actor: string,
    id: string,
    provider: ScmProvider,
    owners: readonly string[],
    qualified: Qualification,
    authorizeClaim?: (op: LiveOperation) => boolean,
  ): Promise<LiveOperation> {
    const { op, files } = this.tx(() => {
      const row = this.row(actor, id);
      const op = JSON.parse(row.data) as LiveOperation;
      if (authorizeClaim && !authorizeClaim(op))
        throw new InputError('Background authorization expired or revoked.', 403);
      validateInput(op.input, owners);
      if (this.mode === 'live' && qualified[op.input.category] !== op.snapshotDigest)
        throw new InputError('Template qualification no longer valid.', 409);
      if (op.state !== 'queued')
        throw new InputError(
          'Operation is not available to advance; uncertain steps require operator investigation.',
          409,
        );
      const files = canonicalFiles(JSON.parse(row.files));
      if (
        planDigest(
          op.input,
          op.snapshotDigest,
          op.sourceCommit === 'mock-unattested' ? null : op.sourceCommit,
          files,
        ) !== op.digest
      )
        throw new InputError('Artifact integrity failure.', 409);
      if (
        this.mode === 'live' &&
        ((provider.sourceBlockers?.(files).length ?? 0) ||
          (provider.qualificationBlockers?.(op.input.category, op.snapshotDigest).length ?? 0))
      )
        throw new InputError('Current source qualification policy blocks execution.', 409);
      if (
        op.stage === 'create' &&
        this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(op.input.id)
      )
        throw new InputError('Project already exists.', 409);
      op.state = 'running';
      op.claim = randomUUID();
      op.leaseUntil = this.now() + 60000;
      op.journal.push({ stage: op.stage, outcome: 'started', at: this.now() });
      this.save(op);
      return { op, files };
    });
    this.active.add(id);
    const checkpoint = (update: () => void, record = true) =>
      this.tx(() => {
        const current = this.status(actor, id);
        if (current.state !== 'running' || current.claim !== op.claim || current.stage !== op.stage)
          throw new InputError('Operation claim lost.', 409);
        update();
        op.leaseUntil = this.now() + 60000;
        this.save(op, record);
      });
    const claimedStage = op.stage,
      claim = op.claim;
    const heartbeat = setInterval(() => {
      try {
        checkpoint(() => undefined, false);
      } catch {
        /* Claim loss never authorizes another live mutation. */
      }
    }, 15000);
    heartbeat.unref();
    // Persist RUNNING before any remote side effect. Never automatically replay a stranded RUNNING step.
    try {
      if (op.stage === 'create')
        op.repository = await provider.create(op.input, op.id, (receipt) =>
          checkpoint(() => {
            op.repository = receipt;
          }),
        );
      else if (op.stage === 'publish')
        op.commit = await provider.publish(op.input, op.repository!, files, (commit) =>
          checkpoint(() => {
            op.candidateCommit = commit;
          }),
        );
      else if (op.stage === 'verify')
        await provider.verify(op.input, op.repository!, op.commit!, files);
      else if (op.stage === 'govern') {
        await provider.govern(op.input, op.repository!);
        await provider.verify(op.input, op.repository!, op.commit!, files);
      } else {
        // A separate request may be much later than verification. Recheck remote state before local registration.
        await provider.verify(op.input, op.repository!, op.commit!, files);
        await provider.verifyPolicy(op.input, op.repository!);
      }
      return this.tx(() => {
        const latest = JSON.parse(this.row(actor, id).data) as LiveOperation;
        if (latest.state !== 'running' || latest.stage !== op.stage || latest.claim !== op.claim)
          throw new InputError('Operation state changed.', 409);
        op.journal.push({ stage: op.stage, outcome: 'completed', at: this.now() });
        if (op.stage === 'register') {
          if (this.mode === 'mock') {
            op.registration = { kind: 'mock', projectId: op.input.id, componentId: op.input.id };
            this.db
              .prepare('INSERT INTO project_provisioning_mock_registrations VALUES (?,?,?,?)')
              .run(
                op.id,
                op.actor,
                op.input.id,
                JSON.stringify({
                  kind: 'mock',
                  input: op.input,
                  repository: op.repository,
                  commit: op.commit,
                  digest: op.digest,
                }),
              );
          } else {
            // Atomic project + project-local team + component + provenance. No cross-project grants.
            this.db
              .prepare('INSERT INTO projects(id,name) VALUES (?,?)')
              .run(op.input.id, op.input.name);
            this.teams.createWithinTransaction(
              op.input.id,
              { id: op.actor, role: 'admin', projects: [] },
              { id: op.input.id, name: 'Project owners' },
            );
            this.catalog!.create(op.input.id, {
              id: op.input.id,
              name: op.input.id,
              kind: 'app',
              owner: op.input.id,
              documentation: op.repository!.url,
            });
            this.catalog!.registerProvisionedEvidence(op.input.id, op.input.id, op.actor, {
              repositoryId: op.repository!.id,
              repository: op.input.owner + '/' + op.input.repository,
              commit: op.commit!,
              license: null,
              observedAt: new Date(this.now()).toISOString(),
            });
            this.db
              .prepare('INSERT INTO project_provisioning_bindings VALUES (?,?,?,?,?,?,?,?)')
              .run(
                op.input.id,
                op.repository!.id,
                op.repository!.url,
                op.commit!,
                op.input.category,
                op.input.foundation,
                op.sourceCommit,
                op.digest,
              );
            op.registration = { kind: 'live', projectId: op.input.id, componentId: op.input.id };
          }
          op.state = 'succeeded';
          this.db.prepare(`UPDATE ${this.table} SET files='[]' WHERE id=?`).run(id);
        } else {
          op.stage = stages[stages.indexOf(op.stage) + 1];
          op.state = 'queued';
        }
        delete op.claim;
        delete op.leaseUntil;
        delete op.failureCode;
        delete op.retryAfter;
        this.save(op);
        return op;
      });
    } catch (cause) {
      return this.tx(() => {
        // Even a denied or conflict response can follow an earlier write within a stage.
        const latest = this.status(actor, id);
        if (latest.state !== 'running' || latest.stage !== claimedStage || latest.claim !== claim)
          throw new InputError('Operation state changed; inspect the existing record.', 409);
        // Use the durable pre-rollback record, never the mutated in-memory success object.
        // Only checkpointed receipts survive a failed transaction.
        latest.state = 'reconciliation_required';
        latest.failureCode = cause instanceof ScmFailure ? cause.outcome : 'unknown';
        latest.reason =
          cause instanceof ScmFailure
            ? cause.message
            : 'Provisioning step could not be completed safely.';
        if (cause instanceof ScmFailure && cause.retryAfterMs)
          latest.retryAfter = this.now() + cause.retryAfterMs;
        latest.journal.push({ stage: latest.stage, outcome: 'uncertain', at: this.now() });
        delete latest.claim;
        delete latest.leaseUntil;
        this.save(latest);
        return latest;
      });
    } finally {
      clearInterval(heartbeat);
      this.active.delete(id);
    }
  }
}
