import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { parseQualityEvidence } from '@saplings/quality-contracts';
import { InputError } from './input.js';
import { requiredReleaseGates, type ReleaseHead } from './release-quality.js';
import { matchesRelease, projectReleaseChecklist } from './scorecard-release-gates.js';
import { projectScorecardMeasurements } from './scorecard-measurements.js';
import {
  assessScorecardEvidence,
  selectScorecardObservation,
  scorecardStatus,
  scorecardControls,
} from './scorecard-assessment.js';

const metrics = {
  'release.gates': { unit: '%', direction: 'min', max: 100 },
  'tests.passRate': { unit: '%', direction: 'min', max: 100 },
  'tests.failed': { unit: 'count', direction: 'max', max: 1000000 },
  'tests.skipped': { unit: 'count', direction: 'max', max: 1000000 },
  'accessibility.automated': { unit: '%', direction: 'min', max: 100 },
  'accessibility.manual': { unit: '%', direction: 'min', max: 100 },
  'dependencies.freshness': { unit: '%', direction: 'min', max: 100 },
  'coverage.lines': { unit: '%', direction: 'min', max: 100 },
  'coverage.branches': { unit: '%', direction: 'min', max: 100 },
  'performance.p95': { unit: 'ms', direction: 'max', max: 3600000 },
  'performance.p99': { unit: 'ms', direction: 'max', max: 3600000 },
  'performance.throughput': { unit: 'requests/s', direction: 'min', max: 1000000000 },
} as const;
type Metric = keyof typeof metrics;
type Rule = {
  metric: Metric;
  source: string;
  context: string;
  threshold: number;
  maxAgeMs: number;
  maxRegression: number;
  control?: string;
  exception?: { expiresAt: number; ticket: string };
};
type Actor = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
type TrustedKey = {
  id: string;
  source: string;
  publicKey: string;
  validFrom: number;
  validUntil: number;
  revoked?: boolean;
};
type Statement = {
  project: string;
  environment: string;
  commit: string;
  source: string;
  context: string;
  keyId: string;
  observedAt: number;
  expiresAt: number;
  artifactDigest: string;
};
type Policy = {
  revision: number;
  rules: Rule[];
  author: string;
  digest: string;
  state: 'draft' | 'active' | 'superseded';
  reviewer: string | null;
};
type Observation = Statement & {
  metric: Metric;
  value: number;
  unit: string;
  id: string;
  signerFingerprint: string;
  unavailable?: boolean;
  details?: Record<string, unknown>;
};
const DAY = 86400000;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const invalid = (message: string, status = 400): never => {
  throw new InputError(message, status);
};
const key = (value: unknown): string =>
  typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(value)
    ? value
    : invalid('Invalid scorecard identifier.');
const hex = (value: unknown, length: number): string =>
  typeof value === 'string' && value.length === length && /^[a-f0-9]+$/.test(value)
    ? value
    : invalid('Invalid evidence digest or commit.');
const number = (value: unknown, min: number, max: number, integer = false): number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max &&
  (!integer || Number.isSafeInteger(value))
    ? value
    : invalid('Invalid scorecard number.');
function exact(value: unknown, fields: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    fields.some((field) => !Object.hasOwn(value, field))
  )
    invalid('Invalid scorecard document.');
  return value as Record<string, unknown>;
}
function metric(value: unknown): Metric {
  return typeof value === 'string' && Object.hasOwn(metrics, value)
    ? (value as Metric)
    : invalid('Unknown scorecard metric.');
}
function authorize(actor: Actor, project: string, environment: string, roles: string[]) {
  key(project);
  if (!['development', 'staging', 'production'].includes(environment))
    invalid('Invalid scorecard environment.');
  if (
    !actor.id ||
    !roles.includes(actor.role) ||
    (actor.role !== 'admin' &&
      (!actor.projects.includes(project) ||
        (actor.environments && !actor.environments.includes(environment))))
  )
    invalid('Scorecard permission denied.', 403);
}
function rules(input: unknown): Rule[] {
  if (!Array.isArray(input) || !input.length || input.length > 20)
    return invalid('Select 1–20 scorecard rules.');
  const list = input.map((raw) => {
    const optional = ['control', 'exception'].filter(
      (field) => raw && typeof raw === 'object' && Object.hasOwn(raw, field),
    );
    const row = exact(raw, [
      'metric',
      'source',
      'context',
      'threshold',
      'maxAgeMs',
      'maxRegression',
      ...optional,
    ]);
    const id = metric(row.metric);
    return {
      metric: id,
      source: key(row.source),
      context: key(row.context),
      threshold: number(row.threshold, 0, metrics[id].max),
      maxAgeMs: number(row.maxAgeMs, 60000, 30 * DAY, true),
      maxRegression: number(row.maxRegression, 0, metrics[id].max),
      ...(optional.includes('control') ? { control: key(row.control) } : {}),
      ...(optional.includes('exception') ? { exception: parseException(row.exception) } : {}),
    };
  });
  if (
    new Set(list.map((row) => JSON.stringify([row.metric, row.source, row.context]))).size !==
    list.length
  )
    invalid('Duplicate scorecard rule.');
  return list;
}
function parseException(input: unknown) {
  const row = exact(input, ['expiresAt', 'ticket']);
  return {
    expiresAt: number(row.expiresAt, 1, Number.MAX_SAFE_INTEGER, true),
    ticket: key(row.ticket),
  };
}
/** Stable, ordered signing input. The artifact hash binds exact UTF-8 bytes. */
export function scorecardStatement(input: unknown): Statement {
  const row = exact(input, [
    'project',
    'environment',
    'commit',
    'source',
    'context',
    'keyId',
    'observedAt',
    'expiresAt',
    'artifactDigest',
  ]);
  const observedAt = number(row.observedAt, 0, Number.MAX_SAFE_INTEGER, true);
  const expiresAt = number(
    row.expiresAt,
    observedAt + 1,
    Math.min(Number.MAX_SAFE_INTEGER, observedAt + 30 * DAY),
    true,
  );
  const environment = key(row.environment);
  if (!['development', 'staging', 'production'].includes(environment))
    invalid('Invalid scorecard environment.');
  return {
    project: key(row.project),
    environment,
    commit: hex(row.commit, 40),
    source: key(row.source),
    context: key(row.context),
    keyId: key(row.keyId),
    observedAt,
    expiresAt,
    artifactDigest: hex(row.artifactDigest, 64),
  };
}
type Projected = {
  metric: Metric;
  value: number;
  unit: string;
  unavailable?: boolean;
  details?: Record<string, unknown>;
};
function projectMetrics(artifact: string): Projected[] {
  const input: unknown = JSON.parse(artifact);
  if (
    input &&
    typeof input === 'object' &&
    'schema' in input &&
    input.schema === 'saplings-scorecard-measurements-v1'
  ) {
    const doc = exact(input, ['schema', 'kind', 'data']);
    const result: Projected[] = [];
    const add = (
      id: Metric,
      value: number,
      details?: Record<string, unknown>,
      unavailable = false,
    ) =>
      result.push({
        metric: id,
        value: number(value, 0, metrics[id].max),
        unit: metrics[id].unit,
        ...(details ? { details } : {}),
        ...(unavailable ? { unavailable: true } : {}),
      });
    const measurements = projectScorecardMeasurements(doc.kind, doc.data);
    if (measurements) return measurements;
    if (doc.kind === 'release-gates') {
      const d = exact(doc.data, ['release', 'revision', 'digest', 'repositoryId', 'ref', 'gates']);
      const release = key(d.release),
        revision = number(d.revision, 1, Number.MAX_SAFE_INTEGER, true),
        digest = hex(d.digest, 64);
      if (
        typeof d.repositoryId !== 'string' ||
        !/^[1-9]\d{0,19}$/.test(d.repositoryId) ||
        typeof d.ref !== 'string' ||
        !/^refs\/(heads|tags)\/[a-zA-Z0-9][a-zA-Z0-9_./-]{0,159}$/.test(d.ref)
      )
        return invalid('Invalid release gate identity.');
      const required = requiredReleaseGates();
      if (!Array.isArray(d.gates) || d.gates.length > required.length)
        return invalid('Invalid release gates.');
      const gates = d.gates.map((raw) => {
        const g = exact(raw, ['id', 'status', 'evidenceDigest']);
        const id = key(g.id);
        if (
          !required.includes(id) ||
          typeof g.status !== 'string' ||
          !['passed', 'failed', 'unknown'].includes(g.status)
        )
          return invalid('Invalid release gate.');
        return {
          id,
          status: g.status,
          evidenceDigest:
            g.evidenceDigest === null && g.status === 'unknown' ? null : hex(g.evidenceDigest, 64),
        };
      });
      if (new Set(gates.map((g) => g.id)).size !== gates.length)
        return invalid('Duplicate release gate.');
      const passed = gates.filter((g) => g.status === 'passed').length;
      add(
        'release.gates',
        (100 * passed) / required.length,
        { release, revision, digest, repositoryId: d.repositoryId, ref: d.ref, gates },
        false,
      );
    } else if (doc.kind === 'outage') {
      const d = exact(doc.data, ['metrics']);
      if (!Array.isArray(d.metrics) || !d.metrics.length || d.metrics.length > 20)
        return invalid('Invalid outage metrics.');
      const ids = d.metrics.map(metric);
      if (new Set(ids).size !== ids.length) return invalid('Duplicate outage metric.');
      for (const id of ids) add(id, 0, undefined, true);
    } else return invalid('Unsupported scorecard measurement kind.');
    return result;
  }
  const parsed = parseQualityEvidence(artifact);
  const rows = new Map(parsed.rows.map((row) => [row.name, row.value]));
  const result: { metric: Metric; value: number; unit: string }[] = [];
  function add(id: Metric, value: number) {
    result.push({ metric: id, value: number(value, 0, metrics[id].max), unit: metrics[id].unit });
  }
  if (parsed.kind === 'coverage') {
    // Reuse canonical parser's validated covered/total counts, without persisting the artifact.
    for (const name of ['lines', 'branches'] as const) {
      const match = /^(\d+) \/ (\d+) \(/.exec(rows.get(name) ?? '');
      if (match && Number(match[2]) > 0)
        add(`coverage.${name}`, (Number(match[1]) * 100) / Number(match[2]));
    }
  } else if (parsed.kind === 'performance') {
    add('performance.p95', Number(rows.get('p95Ms')));
    add('performance.p99', Number(rows.get('p99Ms')));
    add('performance.throughput', Number(rows.get('requestsPerSecond')));
  } else invalid('Unsupported scorecard artifact.');
  if (!result.length) invalid('Artifact has no measured scorecard metrics.');
  return result;
}
export class Scorecards {
  private readonly trusted = new Map<
    string,
    TrustedKey & { key: KeyObject; fingerprint: string }
  >();
  constructor(
    private readonly db: DatabaseSync,
    trusted: readonly TrustedKey[] = [],
    private readonly now = Date.now,
  ) {
    if (!Array.isArray(trusted) || trusted.length > 100)
      invalid('Invalid scorecard trust registry.');
    for (const entry of trusted) {
      key(entry.id);
      key(entry.source);
      number(entry.validFrom, 0, Number.MAX_SAFE_INTEGER, true);
      number(entry.validUntil, entry.validFrom + 1, Number.MAX_SAFE_INTEGER, true);
      if (
        this.trusted.has(entry.id) ||
        typeof entry.publicKey !== 'string' ||
        entry.publicKey.length > 4096 ||
        (entry.revoked !== undefined && typeof entry.revoked !== 'boolean')
      )
        invalid('Invalid trusted evidence key.');
      const publicKey = createPublicKey(entry.publicKey);
      if (publicKey.asymmetricKeyType !== 'ed25519')
        invalid('Only Ed25519 evidence keys are supported.');
      this.trusted.set(entry.id, {
        ...entry,
        key: publicKey,
        fingerprint: createHash('sha256')
          .update(publicKey.export({ type: 'spki', format: 'der' }))
          .digest('hex'),
      });
    }
    db.exec(`CREATE TABLE IF NOT EXISTS scorecard_policies(project TEXT NOT NULL,environment TEXT NOT NULL,revision INTEGER NOT NULL,record TEXT NOT NULL,PRIMARY KEY(project,environment,revision)) STRICT;
CREATE TABLE IF NOT EXISTS scorecard_heads(project TEXT NOT NULL,environment TEXT NOT NULL,latest INTEGER NOT NULL,active INTEGER,PRIMARY KEY(project,environment)) STRICT;
CREATE TABLE IF NOT EXISTS scorecard_observations(project TEXT NOT NULL,environment TEXT NOT NULL,commit_sha TEXT NOT NULL,source TEXT NOT NULL,context TEXT NOT NULL,metric TEXT NOT NULL,observed INTEGER NOT NULL,id TEXT NOT NULL,record TEXT NOT NULL,PRIMARY KEY(project,environment,id,metric)) STRICT;
CREATE INDEX IF NOT EXISTS scorecard_observations_query ON scorecard_observations(project,environment,source,context,metric,commit_sha,observed DESC,id DESC);
CREATE INDEX IF NOT EXISTS scorecard_trends_query ON scorecard_observations(project,environment,source,context,metric,observed DESC,id DESC);`);
  }
  private transaction<T>(fn: () => T): T {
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
  private head(project: string, environment: string) {
    return (
      (this.db
        .prepare('SELECT latest,active FROM scorecard_heads WHERE project=? AND environment=?')
        .get(project, environment) as { latest: number; active: number | null } | undefined) ?? {
        latest: 0,
        active: null,
      }
    );
  }
  private policy(project: string, environment: string, revision: number): Policy {
    const row = this.db
      .prepare(
        'SELECT record FROM scorecard_policies WHERE project=? AND environment=? AND revision=?',
      )
      .get(project, environment, revision) as { record: string } | undefined;
    if (!row) return invalid('Scorecard policy not found.', 404);
    return JSON.parse(row.record) as Policy;
  }
  private savePolicy(project: string, environment: string, policy: Policy) {
    this.db
      .prepare(
        'INSERT INTO scorecard_policies VALUES(?,?,?,?) ON CONFLICT(project,environment,revision) DO UPDATE SET record=excluded.record',
      )
      .run(project, environment, policy.revision, JSON.stringify(policy));
  }
  private setHead(project: string, environment: string, latest: number, active: number | null) {
    this.db
      .prepare(
        'INSERT INTO scorecard_heads VALUES(?,?,?,?) ON CONFLICT(project,environment) DO UPDATE SET latest=excluded.latest,active=excluded.active',
      )
      .run(project, environment, latest, active);
  }
  policyStatus(actor: Actor, project: string, environment: string) {
    authorize(actor, project, environment, ['admin', 'editor', 'operator', 'viewer']);
    const h = this.head(project, environment);
    return {
      ...h,
      latestPolicy: h.latest ? this.policy(project, environment, h.latest) : null,
      activePolicy: h.active ? this.policy(project, environment, h.active) : null,
    };
  }
  draft(actor: Actor, project: string, environment: string, input: unknown) {
    authorize(actor, project, environment, ['admin', 'editor']);
    const body = exact(input, ['expected', 'rules']);
    const expected = number(body.expected, 0, Number.MAX_SAFE_INTEGER, true),
      next = rules(body.rules);
    return this.transaction(() => {
      const h = this.head(project, environment);
      if (h.latest !== expected) invalid('Scorecard policy changed.', 409);
      const revision = h.latest + 1;
      const policy: Policy = {
        revision,
        rules: next,
        author: actor.id,
        digest: hash(JSON.stringify([project, environment, revision, next])),
        state: 'draft',
        reviewer: null,
      };
      this.savePolicy(project, environment, policy);
      this.setHead(project, environment, revision, h.active);
      return policy;
    });
  }
  approve(actor: Actor, project: string, environment: string, input: unknown) {
    authorize(actor, project, environment, ['admin', 'operator']);
    const body = exact(input, ['revision', 'digest']);
    const revision = number(body.revision, 1, Number.MAX_SAFE_INTEGER, true),
      digest = hex(body.digest, 64);
    return this.transaction(() => {
      const h = this.head(project, environment);
      if (h.latest !== revision) invalid('Scorecard policy changed.', 409);
      const current = this.policy(project, environment, revision);
      if (current.author === actor.id) invalid('Independent scorecard reviewer required.', 403);
      if (current.state !== 'draft' || current.digest !== digest)
        invalid('Scorecard review mismatch.', 409);
      if (h.active) {
        const old = this.policy(project, environment, h.active);
        this.savePolicy(project, environment, { ...old, state: 'superseded' });
      }
      const next: Policy = { ...current, state: 'active', reviewer: actor.id };
      this.savePolicy(project, environment, next);
      this.setHead(project, environment, revision, revision);
      return next;
    });
  }
  private trustedAt(statement: Statement & { signerFingerprint?: string }) {
    const key = this.trusted.get(statement.keyId);
    return key &&
      !key.revoked &&
      key.source === statement.source &&
      statement.observedAt >= key.validFrom &&
      statement.observedAt < key.validUntil &&
      (statement.signerFingerprint === undefined || statement.signerFingerprint === key.fingerprint)
      ? key
      : undefined;
  }
  ingest(actor: Actor, project: string, environment: string, input: unknown) {
    authorize(actor, project, environment, ['admin', 'operator']);
    const body = exact(input, ['statement', 'signature', 'artifact']);
    const statement = scorecardStatement(body.statement),
      now = this.now();
    if (statement.project !== project || statement.environment !== environment)
      invalid('Evidence scope mismatch.', 403);
    if (statement.observedAt > now || statement.expiresAt <= now)
      invalid('Evidence is expired or future-dated.', 409);
    const trusted = this.trustedAt(statement);
    if (!trusted) return invalid('Untrusted evidence key.', 403);
    if (
      typeof body.signature !== 'string' ||
      !/^[A-Za-z0-9_-]{86}$/.test(body.signature) ||
      typeof body.artifact !== 'string' ||
      Buffer.byteLength(body.artifact) > 2 * 1024 * 1024
    )
      return invalid('Invalid or oversized evidence envelope.');
    const payload = JSON.stringify(statement);
    if (
      hash(body.artifact) !== statement.artifactDigest ||
      !verify(null, Buffer.from(payload), trusted.key, Buffer.from(body.signature, 'base64url'))
    )
      invalid('Evidence integrity verification failed.', 409);
    let projected: ReturnType<typeof projectMetrics>;
    try {
      projected = projectMetrics(body.artifact);
    } catch {
      return invalid('Invalid scorecard evidence format.');
    }
    const id = hash(payload);
    return this.transaction(() => {
      const insert = this.db.prepare(
        'INSERT INTO scorecard_observations VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      );
      let added = 0;
      for (const row of projected) {
        const observation: Observation = {
          ...statement,
          ...row,
          id,
          signerFingerprint: trusted.fingerprint,
        };
        added += Number(
          insert.run(
            project,
            environment,
            statement.commit,
            statement.source,
            statement.context,
            row.metric,
            statement.observedAt,
            id,
            JSON.stringify(observation),
          ).changes,
        );
      }
      return { id, added, duplicate: added === 0 };
    });
  }
  private observations(
    project: string,
    environment: string,
    rule: Pick<Rule, 'source' | 'context' | 'metric'>,
    commit?: string,
  ) {
    const where = commit ? ' AND commit_sha=?' : '';
    return this.db
      .prepare(
        'SELECT record FROM scorecard_observations WHERE project=? AND environment=? AND source=? AND context=? AND metric=?' +
          where +
          ' ORDER BY observed DESC,id DESC LIMIT 50',
      )
      .all(
        project,
        environment,
        rule.source,
        rule.context,
        rule.metric,
        ...(commit ? [commit] : []),
      )
      .map((row) => JSON.parse(String(row.record)) as Observation);
  }
  report(
    actor: Actor,
    project: string,
    environment: string,
    commit: unknown,
    window?: { from?: unknown; to?: unknown },
    head?: ReleaseHead,
  ) {
    authorize(actor, project, environment, ['admin', 'editor', 'operator', 'viewer']);
    const sha = hex(commit, 40),
      now = this.now(),
      h = this.head(project, environment);
    const date = (v: unknown, fallback: number) =>
      v === undefined
        ? fallback
        : typeof v === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(v) &&
            Number.isFinite(Date.parse(v)) &&
            new Date(Date.parse(v)).toISOString().slice(0, 10) === v
          ? Date.parse(v)
          : invalid('Invalid report date.');
    const from = date(window?.from, 0),
      to = date(window?.to, Number.MAX_SAFE_INTEGER);
    if (from > to) invalid('Invalid report window.');
    const policy = h.active ? this.policy(project, environment, h.active) : null;
    if (head && head.commit !== sha) invalid('Release head does not match scorecard commit.', 409);
    const rows = (policy?.rules ?? []).map((rule) => {
      const selected = selectScorecardObservation(
        this.observations(project, environment, rule, sha),
      );
      const evidence = selected.evidence;
      let releaseStatus: 'passed' | 'failed' | 'unknown' | undefined;
      if (rule.metric === 'release.gates') {
        releaseStatus = 'unknown';
        if (evidence && head && matchesRelease(evidence, head)) {
          const gates = Array.isArray(evidence.details?.gates) ? evidence.details.gates : [];
          releaseStatus = gates.some((g) => g.status === 'failed')
            ? 'failed'
            : gates.length === requiredReleaseGates().length &&
                gates.every((g) => g.status === 'passed')
              ? 'passed'
              : 'unknown';
        }
      }
      const status = assessScorecardEvidence({
        rule,
        ...selected,
        now,
        from,
        throughExclusive: window?.to === undefined ? undefined : to + DAY,
        trusted: !!(evidence && this.trustedAt(evidence)),
        direction: metrics[rule.metric].direction,
        releaseStatus,
      });
      return {
        rule,
        unit: metrics[rule.metric].unit,
        direction: metrics[rule.metric].direction,
        status,
        evidence,
      };
    });
    return {
      project,
      environment,
      commit: sha,
      generatedAt: now,
      policy,
      rows,
      status: scorecardStatus(rows),
      controls: scorecardControls(rows),
      advisoryOnly: true,
    };
  }
  trend(actor: Actor, project: string, environment: string, input: unknown) {
    authorize(actor, project, environment, ['admin', 'editor', 'operator', 'viewer']);
    const extra = ['from', 'to'].filter(
      (k) => input && typeof input === 'object' && Object.hasOwn(input, k),
    );
    const row = exact(input, ['metric', 'source', 'context', ...extra]);
    const date = (v: unknown, fallback: number) =>
      v === undefined
        ? fallback
        : typeof v === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(v) &&
            Number.isFinite(Date.parse(v)) &&
            new Date(Date.parse(v)).toISOString().slice(0, 10) === v
          ? Date.parse(v)
          : invalid('Invalid trend date.');
    const from = date(row.from, 0),
      to = date(row.to, Number.MAX_SAFE_INTEGER);
    if (from > to) invalid('Invalid trend window.');
    const end = row.to === undefined ? to : to + DAY - 1;
    const rule = { metric: metric(row.metric), source: key(row.source), context: key(row.context) };
    return {
      project,
      environment,
      ...rule,
      items: this.db
        .prepare(
          'SELECT record FROM scorecard_observations WHERE project=? AND environment=? AND source=? AND context=? AND metric=? AND observed>=? AND observed<=? ORDER BY observed DESC,id DESC LIMIT 50',
        )
        .all(project, environment, rule.source, rule.context, rule.metric, from, end)
        .map((row) => JSON.parse(String(row.record)) as Observation)
        .filter((entry) => !!this.trustedAt(entry)),
      limit: 50,
    };
  }
  compare(actor: Actor, project: string, environment: string, input: unknown) {
    authorize(actor, project, environment, ['admin', 'editor', 'operator', 'viewer']);
    const row = exact(input, ['metric', 'source', 'context', 'baseline', 'current']);
    const rule = { metric: metric(row.metric), source: key(row.source), context: key(row.context) },
      baseline = hex(row.baseline, 40),
      current = hex(row.current, 40);
    const h = this.head(project, environment);
    const policy = h.active ? this.policy(project, environment, h.active) : null;
    const threshold = policy?.rules.find(
      (entry) =>
        entry.metric === rule.metric &&
        entry.source === rule.source &&
        entry.context === rule.context,
    );
    const before = selectScorecardObservation(
        this.observations(project, environment, rule, baseline),
      ).evidence,
      after = selectScorecardObservation(
        this.observations(project, environment, rule, current),
      ).evidence;
    if (
      !threshold ||
      !before ||
      !after ||
      !this.trustedAt(before) ||
      !this.trustedAt(after) ||
      before.unavailable ||
      after.unavailable ||
      after.observedAt < before.observedAt
    )
      return {
        status: 'unknown' as const,
        reason: 'Comparable trusted measurements or policy missing.',
      };
    const delta = after.value - before.value;
    const regression = metrics[rule.metric].direction === 'min' ? -delta : delta;
    return {
      status:
        regression > threshold.maxRegression
          ? ('regressed' as const)
          : ('within-threshold' as const),
      delta,
      unit: metrics[rule.metric].unit,
      baseline: before,
      current: after,
      policyRevision: policy!.revision,
      maxRegression: threshold.maxRegression,
    };
  }
  checklist(
    actor: Actor,
    project: string,
    environment: string,
    commit: unknown,
    head?: ReleaseHead,
  ) {
    const report = this.report(actor, project, environment, commit, undefined, head);
    const { requiredGates, requiredGateStatus } = projectReleaseChecklist(
      requiredReleaseGates(),
      report.rows,
      head,
      report.generatedAt,
      (e) => !!this.trustedAt(e),
    );
    return {
      project,
      environment,
      commit: report.commit,
      head: head ?? null,
      requiredGates,
      requiredGateStatus,
      policyRevision: report.policy?.revision ?? null,
      status: report.status,
      advisoryOnly: true,
      certification: 'not-established',
      gates: report.rows.map((row) => ({
        metric: row.rule.metric,
        source: row.rule.source,
        context: row.rule.context,
        status: row.status,
        evidenceId: row.evidence?.id ?? null,
      })),
      requiresIndependentCurrentHeadVerification: true,
    };
  }
  export(actor: Actor, project: string, environment: string, commit: unknown) {
    const report = this.report(actor, project, environment, commit);
    return { schema: 'saplings-scorecard-v1', report, digest: hash(JSON.stringify(report)) };
  }
}
