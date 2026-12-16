import { randomUUID } from 'node:crypto';
import { issueManagedCredential, managedCredentialDigest } from '@saplings/sdk/kingsman';
import type { ManagedConsoleGrant, ManagedConsoleGrantInput } from '@saplings/types/console';
import type { ConsoleGrant } from '../../middleware/operator-policy.js';
import type { ManagedGrantRepository } from '../../governance/managed-grant-repository.js';
import { pgTransaction, type PgPool, type PgQuery } from './postgres-repository.js';
import { InputError } from '../../input.js';
import { environments } from '../../../environments.js';

const allowed = [...environments, 'shared', 'default'];
const scope = (a: ConsoleGrant, p: unknown, e: unknown) =>
  a.id.startsWith('sso:') &&
  typeof p === 'string' &&
  typeof e === 'string' &&
  a.projects.includes(p) &&
  a.environments?.includes(e);
const fail = (message: string, status = 409): never => {
  throw new InputError(message, status);
};
function num(v: unknown) {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isSafeInteger(n) || n < 0)
    throw Error('Invalid persisted grant timestamp');
  return n;
}
function decode(row: Record<string, unknown>): ManagedConsoleGrant {
  const m = row.metadata as Record<string, unknown>;
  if (
    !m ||
    m.id !== row.id ||
    typeof m.label !== 'string' ||
    !['viewer', 'editor', 'operator'].includes(String(m.role)) ||
    !Array.isArray(m.projects) ||
    !m.projects.length ||
    m.projects.some((p) => typeof p !== 'string') ||
    !Array.isArray(m.environments) ||
    !m.environments.length ||
    m.environments.some((e) => typeof e !== 'string' || !allowed.includes(e))
  )
    throw Error('Invalid persisted grant metadata');
  return {
    id: String(row.id),
    revision: num(row.revision),
    label: m.label,
    role: m.role as ManagedConsoleGrant['role'],
    projects: m.projects as string[],
    environments: m.environments as string[],
    createdAt: num(m.createdAt),
    expiresAt: num(row.expires),
    revokedAt: row.revoked === null ? null : num(row.revoked),
  };
}
/** Bounded multi-host grant repository. All writers must use this adapter;
 * legacy generic grant methods are not a runtime cutover mechanism. */
export function postgresManagedGrants(pool: PgPool, now = Date.now): ManagedGrantRepository {
  const write = <T>(fn: (c: PgQuery) => Promise<T>) =>
    pgTransaction(pool, async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(731942,1)');
      return fn(c);
    });
  const request = async (c: PgQuery, id: string) =>
    (await c.query('SELECT * FROM console_pg_emergency_requests WHERE id=$1 FOR UPDATE', [id]))
      .rows[0];
  async function issue(c: PgQuery, input: ManagedConsoleGrantInput, emergencyRequestId?: string) {
    if (
      typeof input.label !== 'string' ||
      !input.label.trim() ||
      input.label.length > 100 ||
      !['viewer', 'editor', 'operator'].includes(input.role) ||
      !Array.isArray(input.projects) ||
      !input.projects.length ||
      input.projects.length > 100 ||
      new Set(input.projects).size !== input.projects.length ||
      !Array.isArray(input.environments) ||
      !input.environments.length ||
      new Set(input.environments).size !== input.environments.length ||
      input.environments.some((e) => !allowed.includes(e)) ||
      !Number.isSafeInteger(input.ttlHours) ||
      input.ttlHours < 1 ||
      input.ttlHours > 2160
    )
      fail('Invalid grant.', 400);
    if (Number((await c.query('SELECT count(*) AS n FROM console_pg_grants')).rows[0]?.n) >= 1000)
      fail('Managed grant limit reached.', 429);
    const known = (
      await c.query('SELECT id FROM console_pg_projects WHERE id=ANY($1::text[]) FOR KEY SHARE', [
        input.projects,
      ])
    ).rows;
    if (known.length !== input.projects.length) fail('Unknown project.', 400);
    const id = randomUUID(),
      createdAt = now(),
      expiresAt = createdAt + input.ttlHours * 3600000,
      { token, digest } = issueManagedCredential();
    const { ttlHours, ...rest } = input;
    const metadata = { ...rest, id, createdAt, ...(emergencyRequestId && { emergencyRequestId }) };
    await c.query(
      'INSERT INTO console_pg_grants(id,metadata,digest,expires) VALUES($1,$2::jsonb,$3,$4)',
      [id, JSON.stringify(metadata), digest, expiresAt],
    );
    return { grant: { ...rest, id, createdAt, expiresAt, revokedAt: null, revision: 1 }, token };
  }
  return {
    async list() {
      const rows = (
        await pool.query(
          "SELECT id,metadata,expires,revoked,revision FROM console_pg_grants ORDER BY (metadata->>'createdAt')::bigint DESC NULLS LAST,id LIMIT 1001",
        )
      ).rows;
      if (rows.length > 1000) fail('Grant capacity exceeded.', 503);
      return rows.map(decode);
    },
    issue: (input) => write((c) => issue(c, input)),
    async rotate(id, revision) {
      if (!Number.isSafeInteger(revision) || revision < 1) fail('Invalid grant revision.', 400);
      const { token, digest } = issueManagedCredential();
      return write(async (c) => {
        const result = await c.query(
          'UPDATE console_pg_grants SET digest=$3,revision=revision+1 WHERE id=$1 AND revision=$2 AND revoked IS NULL AND expires>$4 AND NOT EXISTS(SELECT 1 FROM console_pg_emergency_requests WHERE grant_id=$1) RETURNING id,metadata,expires,revoked,revision',
          [id, revision, digest, now()],
        );
        if (result.rowCount !== 1) fail('Grant unavailable or changed.');
        return { grant: decode(result.rows[0]!), token };
      });
    },
    async revoke(id) {
      return write(async (c) => {
        const r = await c.query(
          'UPDATE console_pg_grants SET revoked=$2,revision=revision+1 WHERE id=$1 AND revoked IS NULL',
          [id, now()],
        );
        if (r.rowCount !== 1) fail('Grant not found or already revoked.');
        return { id, revoked: true };
      });
    },
    async authenticate(header) {
      if (!header.startsWith('Bearer ')) return undefined;
      const digest = managedCredentialDigest(header.slice(7));
      if (!digest) return undefined;
      const row = (
        await pool.query(
          `SELECT g.id,g.metadata,g.expires,g.revoked,g.revision,r.id AS emergency_id,r.project AS emergency_project,r.environment AS emergency_environment,
      r.requester AS emergency_requester,r.approver AS emergency_approver,r.revoked AS emergency_revoked
      FROM console_pg_grants g LEFT JOIN console_pg_emergency_requests r ON r.grant_id=g.id
      WHERE g.digest=$1 AND g.revoked IS NULL AND g.expires>$2 LIMIT 2`,
          [digest, now()],
        )
      ).rows;
      if (row.length !== 1) return undefined;
      const r = row[0],
        g = decode(r),
        m = r.metadata as Record<string, unknown>;
      if (r.emergency_id !== null) {
        // Imported legacy emergency grants lack the runtime issuance marker and stay disabled.
        if (
          m.emergencyRequestId !== r.emergency_id ||
          r.emergency_revoked !== null ||
          !r.emergency_approver ||
          r.emergency_approver === r.emergency_requester ||
          g.role !== 'operator' ||
          g.projects.length !== 1 ||
          g.environments.length !== 1 ||
          g.projects[0] !== r.emergency_project ||
          g.environments[0] !== r.emergency_environment
        )
          return undefined;
      } else if (m.emergencyRequestId !== undefined) return undefined;
      return {
        id: (r.emergency_id !== null ? 'emergency:' : 'managed:') + g.id,
        role: g.role,
        projects: g.projects,
        environments: g.environments,
      };
    },
    requestEmergency(actor, p, e, reason) {
      return write(async (c) => {
        if (
          !scope(actor, p, e) ||
          !environments.includes(e as (typeof environments)[number]) ||
          typeof reason !== 'string' ||
          !reason.trim() ||
          reason.length > 500
        )
          fail('Explicit emergency scope and reason required.', 403);
        if (
          !(await c.query('SELECT id FROM console_pg_projects WHERE id=$1 FOR KEY SHARE', [p])).rows
            .length
        )
          fail('Unknown project.', 404);
        if (
          Number(
            (
              await c.query(
                'SELECT count(*) AS n FROM console_pg_emergency_requests WHERE expires>$1 AND grant_id IS NULL AND revoked IS NULL',
                [now()],
              )
            ).rows[0]?.n,
          ) >= 200
        )
          fail('Emergency queue full.', 429);
        const id = randomUUID(),
          expires = now() + 15 * 60000;
        await c.query(
          'INSERT INTO console_pg_emergency_requests(id,project,environment,requester,reason,expires) VALUES($1,$2,$3,$4,$5,$6)',
          [id, p, e, actor.id, reason, expires],
        );
        return { id, expires };
      });
    },
    async emergencyList(actor, approvers) {
      if (!actor.id.startsWith('sso:')) return [];
      return (
        await pool.query(
          'SELECT id,project,environment,requester,reason,expires,approver,grant_id AS "grantId",revoked FROM console_pg_emergency_requests WHERE project=ANY($1::text[]) AND environment=ANY($2::text[]) AND (requester=$3 OR $4::boolean) ORDER BY expires DESC,id LIMIT 200',
          [
            [...actor.projects],
            [...(actor.environments ?? [])],
            actor.id,
            approvers.includes(actor.id),
          ],
        )
      ).rows.map((r) => ({
        ...r,
        expires: num(r.expires),
        revoked: r.revoked === null ? null : num(r.revoked),
      }));
    },
    approveEmergency(actor, id, approvers) {
      return write(async (c) => {
        const r = await request(c, id);
        if (
          !r ||
          actor.role !== 'operator' ||
          !approvers.includes(actor.id) ||
          r.requester === actor.id ||
          !scope(actor, r.project, r.environment)
        )
          fail('Independent scoped approver required.', 403);
        const changed = await c.query(
          'UPDATE console_pg_emergency_requests SET approver=$2 WHERE id=$1 AND approver IS NULL AND expires>$3 AND grant_id IS NULL AND revoked IS NULL',
          [id, actor.id, now()],
        );
        if (changed.rowCount !== 1) fail('Emergency request expired or decided.');
        return { id, approved: true };
      });
    },
    redeemEmergency(actor, id) {
      return write(async (c) => {
        const r = await request(c, id);
        if (
          !r ||
          r.requester !== actor.id ||
          !r.approver ||
          r.approver === actor.id ||
          !scope(actor, r.project, r.environment)
        )
          fail('Approved requester required.', 403);
        if (r.grant_id !== null || r.revoked !== null || num(r.expires) <= now())
          fail('Emergency request expired or redeemed.');
        const result = await issue(
          c,
          {
            label: 'Emergency ' + id,
            role: 'operator',
            projects: [String(r.project)],
            environments: [String(r.environment)],
            ttlHours: 1,
          },
          id,
        );
        if (
          (
            await c.query(
              'UPDATE console_pg_emergency_requests SET grant_id=$2 WHERE id=$1 AND grant_id IS NULL AND revoked IS NULL AND expires>$3',
              [id, result.grant.id, now()],
            )
          ).rowCount !== 1
        )
          fail('Emergency request changed.');
        return result;
      });
    },
    revokeEmergency(actor, id, approvers) {
      return write(async (c) => {
        const r = await request(c, id);
        if (
          !r ||
          !(r.requester === actor.id || approvers.includes(actor.id)) ||
          !scope(actor, r.project, r.environment)
        )
          fail('Emergency scope denied.', 403);
        if (r.grant_id !== null)
          await c.query(
            'UPDATE console_pg_grants SET revoked=$2,revision=revision+1 WHERE id=$1 AND revoked IS NULL',
            [r.grant_id, now()],
          );
        await c.query(
          'UPDATE console_pg_emergency_requests SET revoked=COALESCE(revoked,$2) WHERE id=$1',
          [id, now()],
        );
        return { id, revoked: true };
      });
    },
  };
}
