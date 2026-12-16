import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { issueManagedCredential, managedCredentialDigest } from '@saplings/sdk/kingsman';
import type { ManagedConsoleGrant, ManagedConsoleGrantInput } from '@saplings/types/console';
import { InputError } from '../input.js';
import type { ConsoleGrant } from '../middleware/operator-policy.js';

type Row = Omit<ManagedConsoleGrant, 'projects' | 'environments'> & {
  projects: string;
  environments: string;
};
const projection =
  'id, label, role, projects, environments, created_at AS createdAt, expires_at AS expiresAt, revoked_at AS revokedAt, revision';

function decode(row: Row): ManagedConsoleGrant {
  return {
    ...row,
    projects: JSON.parse(row.projects) as string[],
    environments: JSON.parse(row.environments) as string[],
  };
}

export class ManagedGrants {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
  ) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS console_emergency_requests(id TEXT PRIMARY KEY,project TEXT NOT NULL,environment TEXT NOT NULL,requester TEXT NOT NULL,reason TEXT NOT NULL,expires INTEGER NOT NULL,approver TEXT,grant_id TEXT,revoked INTEGER) STRICT',
    );
  }

  list(): ManagedConsoleGrant[] {
    return (
      this.db
        .prepare('SELECT ' + projection + ' FROM console_operator_grants ORDER BY created_at DESC')
        .all() as unknown as Row[]
    ).map(decode);
  }

  issue(input: ManagedConsoleGrantInput, commitHook?: (id: string) => void) {
    const id = randomUUID();
    const createdAt = this.now();
    const expiresAt = createdAt + input.ttlHours * 3600000;
    const { token, digest } = issueManagedCredential();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const count = this.db.prepare('SELECT count(*) AS n FROM console_operator_grants').get();
      if (Number(count?.n) >= 1000) throw new InputError('Managed grant limit reached.', 429);
      for (const project of input.projects) {
        if (!this.db.prepare('SELECT 1 FROM projects WHERE id = ?').get(project))
          throw new InputError('Unknown project.');
      }
      this.db
        .prepare(
          'INSERT INTO console_operator_grants (id, label, role, projects, environments, digest, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          id,
          input.label,
          input.role,
          JSON.stringify(input.projects),
          JSON.stringify(input.environments),
          digest,
          createdAt,
          expiresAt,
        );
      commitHook?.(id);
      this.db.exec('COMMIT');
      const { ttlHours: _ttlHours, ...metadata } = input;
      return {
        grant: { ...metadata, id, createdAt, expiresAt, revokedAt: null, revision: 1 },
        token,
      };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  requestEmergency(actor: ConsoleGrant, project: string, environment: string, reason: string) {
    if (
      !actor.id.startsWith('sso:') ||
      !actor.projects.includes(project) ||
      !actor.environments?.includes(environment) ||
      !['development', 'staging', 'production', 'test'].includes(environment) ||
      typeof reason !== 'string' ||
      !reason.trim() ||
      reason.length > 500
    )
      throw new InputError('Explicit emergency scope and reason required.', 403);
    if (!this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(project))
      throw new InputError('Unknown project.', 404);
    const id = randomUUID(),
      expires = this.now() + 15 * 60000;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (
        Number(
          this.db
            .prepare(
              'SELECT COUNT(*) AS n FROM console_emergency_requests WHERE expires>? AND grant_id IS NULL',
            )
            .get(this.now())?.n,
        ) >= 200
      )
        throw new InputError('Emergency queue full.', 429);
      this.db
        .prepare(
          'INSERT INTO console_emergency_requests(id,project,environment,requester,reason,expires) VALUES(?,?,?,?,?,?)',
        )
        .run(id, project, environment, actor.id, reason, expires);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return { id, expires };
  }
  emergencyList(actor: ConsoleGrant, approvers: readonly string[]) {
    const rows = this.db
      .prepare(
        'SELECT id,project,environment,requester,reason,expires,approver,grant_id AS grantId,revoked FROM console_emergency_requests ORDER BY rowid DESC LIMIT 200',
      )
      .all();
    return rows.filter(
      (row) =>
        actor.projects.includes(String(row.project)) &&
        actor.environments?.includes(String(row.environment)) &&
        (row.requester === actor.id || approvers.includes(actor.id)),
    );
  }
  approveEmergency(actor: ConsoleGrant, id: string, approvers: readonly string[]) {
    if (actor.role !== 'operator' || !approvers.includes(actor.id))
      throw new InputError('Emergency approver required.', 403);
    const row = this.db.prepare('SELECT * FROM console_emergency_requests WHERE id=?').get(id);
    if (
      !row ||
      row.requester === actor.id ||
      !actor.projects.includes(String(row.project)) ||
      !actor.environments?.includes(String(row.environment))
    )
      throw new InputError('Independent scoped approver required.', 403);
    const result = this.db
      .prepare(
        'UPDATE console_emergency_requests SET approver=? WHERE id=? AND approver IS NULL AND expires>? AND grant_id IS NULL AND revoked IS NULL',
      )
      .run(actor.id, id, this.now());
    if (!result.changes) throw new InputError('Emergency request expired or decided.', 409);
    return { id, approved: true };
  }
  redeemEmergency(actor: ConsoleGrant, id: string) {
    const row = this.db.prepare('SELECT * FROM console_emergency_requests WHERE id=?').get(id);
    if (
      !row ||
      row.requester !== actor.id ||
      !actor.projects.includes(String(row.project)) ||
      !actor.environments?.includes(String(row.environment)) ||
      !row.approver
    )
      throw new InputError('Approved requester required.', 403);
    return this.issue(
      {
        label: 'Emergency ' + id,
        role: 'operator',
        projects: [String(row.project)],
        environments: [String(row.environment)],
        ttlHours: 1,
      },
      (grantId) => {
        const result = this.db
          .prepare(
            'UPDATE console_emergency_requests SET grant_id=? WHERE id=? AND requester=? AND approver IS NOT NULL AND grant_id IS NULL AND revoked IS NULL AND expires>?',
          )
          .run(grantId, id, actor.id, this.now());
        if (!result.changes) throw new InputError('Emergency request expired or redeemed.', 409);
      },
    );
  }
  revokeEmergency(actor: ConsoleGrant, id: string, approvers: readonly string[]) {
    const row = this.db.prepare('SELECT * FROM console_emergency_requests WHERE id=?').get(id);
    if (
      !row ||
      !(row.requester === actor.id || approvers.includes(actor.id)) ||
      !actor.projects.includes(String(row.project)) ||
      !actor.environments?.includes(String(row.environment))
    )
      throw new InputError('Emergency scope denied.', 403);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.db
        .prepare('SELECT grant_id FROM console_emergency_requests WHERE id=?')
        .get(id);
      if (current?.grant_id)
        this.db
          .prepare(
            'UPDATE console_operator_grants SET revoked_at=? WHERE id=? AND revoked_at IS NULL',
          )
          .run(this.now(), String(current.grant_id));
      this.db
        .prepare('UPDATE console_emergency_requests SET revoked=? WHERE id=?')
        .run(this.now(), id);
      this.db.exec('COMMIT');
      return { id, revoked: true };
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  rotate(id: string, revision: number) {
    if (!Number.isSafeInteger(revision) || revision < 1)
      throw new InputError('Invalid grant revision.');
    const { token, digest } = issueManagedCredential();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = this.db
        .prepare(
          'UPDATE console_operator_grants SET digest=?,revision=revision+1 WHERE id=? AND revision=? AND revoked_at IS NULL AND expires_at>? AND NOT EXISTS(SELECT 1 FROM console_emergency_requests WHERE grant_id=?)',
        )
        .run(digest, id, revision, this.now(), id);
      if (!result.changes) throw new InputError('Grant unavailable or changed.', 409);
      const row = this.db
        .prepare('SELECT ' + projection + ' FROM console_operator_grants WHERE id=?')
        .get(id) as Row;
      this.db.exec('COMMIT');
      return { grant: decode(row), token };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  revoke(id: string) {
    const result = this.db
      .prepare(
        'UPDATE console_operator_grants SET revoked_at = ?, revision=revision+1 WHERE id = ? AND revoked_at IS NULL',
      )
      .run(this.now(), id);
    if (!result.changes) throw new InputError('Grant not found or already revoked.', 409);
    return { id, revoked: true };
  }

  authenticate(header: string): ConsoleGrant | undefined {
    if (!header.startsWith('Bearer ')) return undefined;
    const digest = managedCredentialDigest(header.slice(7));
    if (!digest) return undefined;
    const row = this.db
      .prepare(
        'SELECT ' +
          projection +
          ' FROM console_operator_grants WHERE digest = ? AND revoked_at IS NULL AND expires_at > ?',
      )
      .get(digest, this.now()) as Row | undefined;
    if (!row) return undefined;
    const grant = decode(row);
    return {
      id:
        (this.db.prepare('SELECT 1 FROM console_emergency_requests WHERE grant_id=?').get(grant.id)
          ? 'emergency:'
          : 'managed:') + grant.id,
      role: grant.role,
      projects: grant.projects,
      environments: grant.environments,
    };
  }
}
