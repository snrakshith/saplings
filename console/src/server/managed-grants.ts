import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { issueManagedCredential, managedCredentialDigest } from '@saplings/kingsman';
import type { ManagedConsoleGrant, ManagedConsoleGrantInput } from '@saplings/types/console';
import { InputError } from './input.js';
import type { ConsoleGrant } from './middleware/operator-policy.js';

type Row = Omit<ManagedConsoleGrant, 'projects' | 'environments'> & {
  projects: string;
  environments: string;
};
const projection =
  'id, label, role, projects, environments, created_at AS createdAt, expires_at AS expiresAt, revoked_at AS revokedAt';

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
  ) {}

  list(): ManagedConsoleGrant[] {
    return (
      this.db
        .prepare('SELECT ' + projection + ' FROM console_operator_grants ORDER BY created_at DESC')
        .all() as unknown as Row[]
    ).map(decode);
  }

  issue(input: ManagedConsoleGrantInput) {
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
      this.db.exec('COMMIT');
      const { ttlHours: _ttlHours, ...metadata } = input;
      return { grant: { ...metadata, id, createdAt, expiresAt, revokedAt: null }, token };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  revoke(id: string) {
    const result = this.db
      .prepare(
        'UPDATE console_operator_grants SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL',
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
      id: 'managed:' + grant.id,
      role: grant.role,
      projects: grant.projects,
      environments: grant.environments,
    };
  }
}
