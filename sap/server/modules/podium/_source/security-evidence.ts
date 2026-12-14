import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { InputError, object } from './input.js';
import {
  SecurityAttestations,
  type EvidenceKey,
  type SecurityStamp,
} from './security-attestation.js';
import type { ConsoleGrant } from './middleware/operator-policy.js';

const fail = (message: string, status = 400): never => {
  throw new InputError(message, status);
};
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const token = (value: unknown, pattern = /^[A-Za-z0-9_.:@/+\-]{1,180}$/): string =>
  typeof value === 'string' && pattern.test(value) ? value : fail('Invalid evidence identifier.');
const commitSha = (value: unknown) => token(value, /^[a-f0-9]{40}$/);
const digest = (value: unknown) => token(value, /^[a-f0-9]{64}$/);
const optional = (value: unknown) =>
  typeof value === 'string' && /^[A-Za-z0-9_.:@/+\-]{1,180}$/.test(value) ? value : null;
const severity = (value: unknown) => {
  const name = typeof value === 'string' ? value.toLowerCase() : '';
  const levels: Record<string, string> = {
    error: 'high',
    warning: 'medium',
    note: 'low',
    critical: 'critical',
    high: 'high',
    medium: 'medium',
    low: 'low',
    info: 'info',
    informational: 'info',
  };
  return Object.hasOwn(levels, name) ? levels[name] : 'unknown';
};
const kinds = ['sast', 'dependency', 'secret', 'container', 'iac', 'dast'] as const;
type Kind = (typeof kinds)[number];
type Projection = {
  kind: Kind;
  severity: string;
  rule: string;
  package?: string | null;
  advisory?: string | null;
  version?: string | null;
  remediation?: string | null;
  imageDigest?: string | null;
  resource?: string | null;
  endpoint?: string;
};
const array = (value: unknown): unknown[] =>
  Array.isArray(value) && value.length <= 500
    ? value
    : fail('Invalid or oversized scanner inventory.');
const scanner = (value: unknown): Kind =>
  kinds.includes(value as Kind) ? (value as Kind) : fail('Unsupported scanner category.');
/** Project only explicit fields. Secret rows intentionally ignore every provider-supplied value. */
export function projectScanner(kind: Kind, input: unknown): Projection[] {
  const out: Projection[] = [];
  const add = (value: Projection) => {
    if (out.length >= 500) fail('Scanner inventory exceeds 500 findings.');
    out.push(value);
  };
  if (kind === 'secret') {
    for (const _ of array(input)) add({ kind, severity: 'high', rule: 'secret-detected' });
    return out;
  }
  const report = object(input);
  if (kind === 'sast') {
    if (Array.isArray(report.runs)) {
      for (const run of array(report.runs))
        for (const result of array(object(run).results ?? [])) {
          const finding = object(result);
          add({
            kind,
            severity: severity(finding.level),
            rule: optional(finding.ruleId) ?? 'unknown-rule',
          });
        }
    } else
      for (const result of array(report.results)) {
        const finding = object(result);
        add({
          kind,
          severity: severity(object(finding.extra).severity),
          rule: optional(finding.check_id) ?? 'unknown-rule',
        });
      }
  } else if (kind === 'dependency' || kind === 'container') {
    for (const result of array(report.Results)) {
      const target = object(result);
      const imageDigest =
        kind === 'container'
          ? token(object(report.Metadata).ImageID, /^sha256:[a-f0-9]{64}$/)
          : null;
      for (const result of array(target.Vulnerabilities ?? [])) {
        const finding = object(result);
        add({
          kind,
          severity: severity(finding.Severity),
          rule: optional(finding.VulnerabilityID) ?? 'unknown-advisory',
          advisory: optional(finding.VulnerabilityID),
          package: optional(finding.PkgName),
          version: optional(finding.InstalledVersion),
          remediation: optional(finding.FixedVersion),
          ...(kind === 'container' ? { imageDigest } : {}),
        });
      }
    }
  } else if (kind === 'iac') {
    for (const result of array(object(report.results).failed_checks)) {
      const finding = object(result);
      add({
        kind,
        severity: severity(finding.severity),
        rule: optional(finding.check_id) ?? 'unknown-rule',
        resource: optional(finding.resource),
      });
    }
  } else {
    for (const site of array(report.site))
      for (const result of array(object(site).alerts)) {
        const finding = object(result);
        const risk = String(finding.riskcode);
        add({
          kind,
          severity:
            ({ '0': 'info', '1': 'low', '2': 'medium', '3': 'high' } as Record<string, string>)[
              risk
            ] ?? 'unknown',
          rule: optional(finding.pluginid) ?? 'unknown-alert',
          endpoint: '[redacted endpoint]',
        });
      }
  }
  return out;
}
type Finding = Projection & {
  id: string;
  scanId: string;
  commit: string;
  status: 'open' | 'in-progress' | 'resolved';
  revision: number;
  proofEpoch?: number;
  owner: string | null;
  dueAt: number | null;
  proof: {
    scanId: string;
    commit: string;
    verified: boolean;
    binding?: unknown[];
    stamp?: SecurityStamp;
  } | null;
  exception: {
    reason: string;
    expiresAt: number;
    requestedBy: string;
    approvedBy: string | null;
  } | null;
  history: { action: string; actor: string; at: number }[];
};
function scope(actor: ConsoleGrant, project: string, environment: string, roles: string[]) {
  if (!['development', 'staging', 'production'].includes(environment))
    fail('Invalid security environment.');
  if (
    !roles.includes(actor.role) ||
    (actor.role !== 'admin' &&
      (!actor.projects.includes(project) ||
        (actor.environments && !actor.environments.includes(environment))))
  )
    fail('Security evidence permission denied.', 403);
}
const readRoles = ['admin', 'editor', 'operator', 'viewer'];
export class SecurityEvidence {
  private readonly attestations: SecurityAttestations;
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
    keys: readonly EvidenceKey[] = [],
  ) {
    this.attestations = new SecurityAttestations(keys);
    db.exec(`CREATE TABLE IF NOT EXISTS security_scan_inventory(project TEXT NOT NULL,environment TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,commit_sha TEXT NOT NULL,digest TEXT NOT NULL,created INTEGER NOT NULL,actor TEXT NOT NULL,PRIMARY KEY(project,environment,id)) STRICT;
CREATE TABLE IF NOT EXISTS security_finding_inventory(project TEXT NOT NULL,environment TEXT NOT NULL,id TEXT NOT NULL,record TEXT NOT NULL,PRIMARY KEY(project,environment,id)) STRICT;
CREATE TABLE IF NOT EXISTS security_release_evidence(project TEXT NOT NULL,environment TEXT NOT NULL,id TEXT NOT NULL,record TEXT NOT NULL,PRIMARY KEY(project,environment,id)) STRICT;`);
  }
  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  private finding(project: string, env: string, id: string): Finding {
    const result = this.db
      .prepare(
        'SELECT record FROM security_finding_inventory WHERE project=? AND environment=? AND id=?',
      )
      .get(project, env, id);
    if (!result) return fail('Finding not found.', 404);
    return JSON.parse(String(result.record)) as Finding;
  }
  private projectFinding(project: string, env: string, f: Finding) {
    const proof = f.proof
      ? {
          scanId: f.proof.scanId,
          commit: f.proof.commit,
          verified: this.attestations.current(
            'security-remediation',
            project,
            env,
            f.proof.binding ?? [],
            f.proof.stamp,
            this.now(),
          ),
        }
      : null;
    return {
      ...f,
      proof,
      proofEpoch: f.proofEpoch ?? 1,
      exceptionActive: !!f.exception?.approvedBy && f.exception.expiresAt > this.now(),
    };
  }
  list(actor: ConsoleGrant, project: string, env: string, after: unknown) {
    scope(actor, project, env, readRoles);
    const cursor = after === undefined ? '' : token(after, /^[a-f0-9-]{36}$/);
    const rows = this.db
      .prepare(
        'SELECT id,record FROM security_finding_inventory WHERE project=? AND environment=? AND id>? ORDER BY id LIMIT 51',
      )
      .all(project, env, cursor);
    const items = rows
      .slice(0, 50)
      .map((row) => this.projectFinding(project, env, JSON.parse(String(row.record)) as Finding));
    return { items, next: rows.length > 50 ? items[49].id : null, trust: 'unverified-import' };
  }
  scans(actor: ConsoleGrant, project: string, env: string) {
    scope(actor, project, env, readRoles);
    return this.db
      .prepare(
        'SELECT id,kind,commit_sha AS commit,digest,created FROM security_scan_inventory WHERE project=? AND environment=? ORDER BY created DESC,id DESC LIMIT 50',
      )
      .all(project, env);
  }
  ingest(actor: ConsoleGrant, project: string, env: string, input: unknown) {
    scope(actor, project, env, ['admin', 'operator']);
    const body = object(input),
      kind = scanner(body.kind),
      commit = commitSha(body.commit);
    if (typeof body.artifact !== 'string' || Buffer.byteLength(body.artifact) > 2 * 1024 * 1024)
      return fail('Invalid or oversized scan artifact.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.artifact);
    } catch {
      return fail('Invalid scanner JSON.');
    }
    const findings = projectScanner(kind, parsed);
    const artifactDigest = kind === 'secret' ? hash(randomUUID()) : hash(body.artifact);
    const scanId = randomUUID(),
      created = this.now();
    return this.transaction(() => {
      this.db
        .prepare('INSERT INTO security_scan_inventory VALUES(?,?,?,?,?,?,?,?)')
        .run(project, env, scanId, kind, commit, artifactDigest, created, actor.id);
      const insert = this.db.prepare('INSERT INTO security_finding_inventory VALUES(?,?,?,?)');
      for (const projection of findings) {
        const finding: Finding = {
          ...projection,
          id: randomUUID(),
          scanId,
          commit,
          status: 'open',
          revision: 1,
          proofEpoch: 1,
          owner: null,
          dueAt: null,
          proof: null,
          exception: null,
          history: [{ action: 'import', actor: actor.id, at: created }],
        };
        insert.run(project, env, finding.id, JSON.stringify(finding));
      }
      return { scanId, count: findings.length, trust: 'unverified-import' };
    });
  }
  change(actor: ConsoleGrant, project: string, env: string, action: string, input: unknown) {
    scope(
      actor,
      project,
      env,
      action === 'approve-exception' || action === 'proof'
        ? ['admin', 'operator']
        : ['admin', 'editor', 'operator'],
    );
    const body = object(input),
      id = token(body.id, /^[a-f0-9-]{36}$/),
      now = this.now();
    return this.transaction(() => {
      const f = this.finding(project, env, id);
      if (body.revision !== f.revision) fail('Finding revision changed.', 409);
      switch (action) {
        case 'assign': {
          const owner = token(body.owner, /^[a-z0-9][a-z0-9-]{0,63}$/);
          if (
            !this.db
              .prepare('SELECT 1 FROM developer_teams WHERE project_id=? AND id=?')
              .get(project, owner)
          )
            fail('Owner must be a team in this project.', 409);
          if (
            typeof body.dueAt !== 'number' ||
            !Number.isSafeInteger(body.dueAt) ||
            body.dueAt <= now ||
            body.dueAt > now + 366 * 86400000
          )
            return fail('Invalid due date.');
          f.owner = owner;
          f.dueAt = body.dueAt;
          break;
        }
        case 'transition': {
          const next = body.status;
          if (next !== 'open' && next !== 'in-progress' && next !== 'resolved')
            return fail('Invalid remediation status.');
          if (
            next === f.status ||
            (f.status === 'open' && next === 'resolved') ||
            (f.status === 'resolved' && next !== 'open')
          )
            fail('Invalid remediation transition.', 409);
          f.status = next;
          if (next === 'open') {
            f.proof = null;
            f.proofEpoch = f.revision + 1;
          }
          break;
        }
        case 'proof': {
          const scanId = token(body.scanId, /^[a-f0-9-]{36}$/);
          const scan = this.db
            .prepare(
              'SELECT kind,commit_sha,created,digest FROM security_scan_inventory WHERE project=? AND environment=? AND id=?',
            )
            .get(project, env, scanId);
          const original = this.db
            .prepare(
              'SELECT created,digest FROM security_scan_inventory WHERE project=? AND environment=? AND id=?',
            )
            .get(project, env, f.scanId);
          if (
            !scan ||
            !original ||
            scan.kind !== f.kind ||
            scan.commit_sha === f.commit ||
            Number(scan.created) <= Number(original.created)
          )
            return fail('Proof must reference a later same-category scan at another commit.', 409);
          const binding = [
            'fixed',
            f.id,
            f.proofEpoch ?? 1,
            f.kind,
            f.scanId,
            f.commit,
            String(original.digest),
            scanId,
            String(scan.commit_sha),
            String(scan.digest),
          ];
          const stamp =
            body.attestation === undefined
              ? undefined
              : this.attestations.verify(
                  'security-remediation',
                  project,
                  env,
                  binding,
                  body.attestation,
                  now,
                );
          if (stamp && stamp.observedAt < Number(scan.created))
            fail('Proof predates the remediation scan.', 409);
          if (f.proof?.stamp && (!stamp || stamp.observedAt < f.proof.stamp.observedAt))
            fail('Cannot downgrade signed remediation evidence.', 409);
          f.proof = { scanId, commit: String(scan.commit_sha), verified: !!stamp, binding, stamp };
          break;
        }
        case 'request-exception': {
          if (f.exception && f.exception.expiresAt > now)
            fail('An active exception request already exists.', 409);
          const reason = body.reason;
          if (
            typeof reason !== 'string' ||
            reason.trim().length < 10 ||
            reason.length > 500 ||
            /[\x00-\x1f\x7f]/.test(reason)
          )
            return fail('Provide a bounded exception reason.');
          if (
            typeof body.expiresAt !== 'number' ||
            !Number.isSafeInteger(body.expiresAt) ||
            body.expiresAt <= now ||
            body.expiresAt > now + 30 * 86400000
          )
            return fail('Exception must expire within 30 days.');
          f.exception = {
            reason: reason.trim(),
            expiresAt: body.expiresAt,
            requestedBy: actor.id,
            approvedBy: null,
          };
          break;
        }
        case 'approve-exception': {
          if (
            !f.exception ||
            f.exception.expiresAt <= now ||
            f.exception.approvedBy ||
            f.exception.requestedBy === actor.id
          )
            return fail('Independent approval of an unexpired request required.', 409);
          f.exception.approvedBy = actor.id;
          break;
        }
        default:
          return fail('Unknown security action.', 404);
      }
      f.revision++;
      f.history = [...f.history, { action, actor: actor.id, at: now }].slice(-100);
      this.db
        .prepare(
          'UPDATE security_finding_inventory SET record=? WHERE project=? AND environment=? AND id=?',
        )
        .run(JSON.stringify(f), project, env, id);
      return this.projectFinding(project, env, f);
    });
  }
  releaseAssociation(
    actor: ConsoleGrant,
    project: string,
    env: string,
    input: {
      releaseId: unknown;
      repository: string;
      run: string;
      commit: string;
      artifactId: number;
      artifactDigest: string;
      attestation?: unknown;
    },
  ) {
    scope(actor, project, env, ['admin']);
    const releaseId = token(input.releaseId, /^[a-f0-9-]{36}$/),
      commit = commitSha(input.commit),
      artifactDigest = digest(input.artifactDigest);
    return this.transaction(() => {
      const release = this.db
        .prepare('SELECT revision,digest,status FROM software_releases WHERE project_id=? AND id=?')
        .get(project, releaseId);
      if (!release || release.status === 'archived') return fail('Active release not found.', 404);
      const binding = {
        releaseId,
        releaseRevision: release.revision,
        releaseSourceDigest: release.digest,
        repository: input.repository,
        run: input.run,
        commit,
        artifactId: input.artifactId,
        artifactDigest,
      };
      const signedBinding = [
        'release-source',
        releaseId,
        release.revision,
        release.digest,
        input.repository,
        input.run,
        commit,
        input.artifactId,
        artifactDigest,
      ];
      const stamp =
        input.attestation === undefined
          ? undefined
          : this.attestations.verify(
              'release-provenance',
              project,
              env,
              signedBinding,
              input.attestation,
              this.now(),
            );
      const id = hash(JSON.stringify(binding));
      const previous = this.db
        .prepare(
          'SELECT record FROM security_release_evidence WHERE project=? AND environment=? AND id=?',
        )
        .get(project, env, id);
      if (previous) {
        const old = JSON.parse(String(previous.record)) as { stamp?: SecurityStamp };
        if (old.stamp && (!stamp || stamp.observedAt < old.stamp.observedAt))
          fail('Cannot downgrade verified release evidence.', 409);
      }
      const record = {
        ...binding,
        id,
        actor: actor.id,
        associatedAt: this.now(),
        artifactContentsVerified: false,
        releaseSourceCommitVerified: !!stamp,
        signedBinding,
        stamp,
      };
      this.db
        .prepare(
          'INSERT INTO security_release_evidence VALUES(?,?,?,?) ON CONFLICT(project,environment,id) DO UPDATE SET record=excluded.record',
        )
        .run(project, env, id, JSON.stringify(record));
      return { ...record, stamp: undefined, signedBinding: undefined };
    });
  }
  releases(actor: ConsoleGrant, project: string, env: string) {
    scope(actor, project, env, readRoles);
    return this.db
      .prepare(
        'SELECT record FROM security_release_evidence WHERE project=? AND environment=? ORDER BY id LIMIT 50',
      )
      .all(project, env)
      .map((row) => {
        const record = JSON.parse(String(row.record)) as {
          releaseId: string;
          releaseRevision: number;
          releaseSourceDigest: string;
          stamp?: SecurityStamp;
          signedBinding?: unknown[];
        };
        const release = this.db
          .prepare(
            'SELECT revision,digest,status FROM software_releases WHERE project_id=? AND id=?',
          )
          .get(project, record.releaseId);
        const current =
          !!release &&
          release.revision === record.releaseRevision &&
          release.digest === record.releaseSourceDigest &&
          release.status !== 'archived';
        return {
          ...record,
          stamp: undefined,
          signedBinding: undefined,
          current,
          releaseSourceCommitVerified:
            current &&
            this.attestations.current(
              'release-provenance',
              project,
              env,
              record.signedBinding ?? [],
              record.stamp,
              this.now(),
            ),
        };
      });
  }
}
