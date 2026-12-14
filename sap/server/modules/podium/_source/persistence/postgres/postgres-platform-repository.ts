import { createHash } from 'node:crypto';
import { pgTransaction, type PgPool, type PgQuery } from './postgres-repository.js';
import { validatePair } from '../../tenants/platform-config.js';
import { InputError } from '../../input.js';
import { isEnvironment, type Environment } from '../../../environments.js';
import type { ConfigPair, EnvironmentPlatformDraft } from '../../../contracts.js';
type Scope = { projectId: string; tenantId: string; environment: Environment };
type Review = {
  revision: number;
  digest: string;
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy: string | null;
  decidedAt: string | null;
};
type State = {
  draft: EnvironmentPlatformDraft | null;
  digest: string | null;
  review: Review | null;
};
export interface PlatformRepository {
  read(scope: Scope): Promise<State>;
  promotion(scope: Scope): Promise<Record<string, unknown> | null>;
  save(scope: Scope, expected: number, config: unknown): Promise<EnvironmentPlatformDraft>;
  review(
    scope: Scope,
    actor: string,
    digest: string,
    action: 'request' | 'approve' | 'reject',
  ): Promise<State>;
  promote(
    scope: Scope,
    source: Environment,
    sourceDigest: string,
    expected: number,
    config: unknown,
    actor: string,
  ): Promise<
    EnvironmentPlatformDraft & { source: Environment; sourceDigest: string; applied: false }
  >;
}
const identifier = /^[a-z0-9][a-z0-9-]{0,63}$/;
const digest = (s: Scope, d: EnvironmentPlatformDraft) =>
  createHash('sha256')
    .update(JSON.stringify([s.projectId, s.tenantId, s.environment, d]))
    .digest('hex');
const args = (s: Scope) => [s.projectId, s.tenantId, s.environment];
function validateScope(s: Scope) {
  if (
    !identifier.test(s.projectId) ||
    !identifier.test(s.tenantId) ||
    !isEnvironment(s.environment)
  )
    throw new InputError('Invalid platform scope.');
}
function revision(n: number, zero = false) {
  if (!Number.isSafeInteger(n) || n < (zero ? 0 : 1) || n >= Number.MAX_SAFE_INTEGER)
    throw new InputError('Invalid expected platform revision.');
  return n;
}
function actorId(actor: string) {
  if (typeof actor !== 'string' || !actor || actor.length > 256 || /[\x00-\x1f\x7f]/.test(actor))
    throw new InputError('Invalid platform actor.');
}
function pair(s: Scope, raw: unknown): ConfigPair {
  const config = validatePair(raw);
  if (
    config.kingsman.metadata.environment !== s.environment ||
    config.harbor.metadata.environment !== s.environment
  )
    throw new InputError('Native documents must match environment.');
  const serialized = JSON.stringify(config);
  if (Buffer.byteLength(serialized) > 2_000_000)
    throw new InputError('Platform config exceeds bound.');
  return config;
}
/** Offline-tested repository boundary for future runtime selection. One tenant row lock
 * serializes all platform writes across connections, including cross-environment promotion.
 * It must not be used alongside the active SQLite writer for the same tenant. Caller owns
 * operator/project/environment authorization; no live runtime application is implied. */
export function createPostgresPlatformRepository(
  pool: PgPool,
  clock = Date.now,
): PlatformRepository {
  async function lock(c: PgQuery, s: Scope) {
    validateScope(s);
    if (
      !(
        await c.query(
          'SELECT id FROM console_pg_tenants WHERE project_id=$1 AND id=$2 FOR UPDATE',
          args(s).slice(0, 2),
        )
      ).rows.length
    )
      throw new InputError('Tenant not found.', 404);
  }
  async function state(c: PgQuery, s: Scope): Promise<State> {
    const row = (
      await c.query(
        'SELECT revision,config FROM console_pg_environment_platform WHERE project_id=$1 AND tenant_id=$2 AND environment=$3',
        args(s),
      )
    ).rows[0];
    if (!row) return { draft: null, digest: null, review: null };
    const draft = {
      revision: revision(Number(row.revision)),
      config: pair(s, JSON.parse(String(row.config))),
    };
    const hash = digest(s, draft);
    const r = (
      await c.query(
        'SELECT revision,digest,requested_by,requested_at,status,decided_by,decided_at FROM console_pg_platform_reviews WHERE project_id=$1 AND tenant_id=$2 AND environment=$3 AND digest=$4',
        [...args(s), hash],
      )
    ).rows[0];
    let review: Review | null = null;
    if (r) {
      if (
        Number(r.revision) !== draft.revision ||
        r.digest !== hash ||
        !['pending', 'approved', 'rejected'].includes(String(r.status)) ||
        typeof r.requested_by !== 'string' ||
        typeof r.requested_at !== 'string' ||
        !(r.decided_by === null || typeof r.decided_by === 'string') ||
        !(r.decided_at === null || typeof r.decided_at === 'string')
      )
        throw Error('Platform review integrity mismatch.');
      if (
        r.status === 'pending'
          ? r.decided_by !== null || r.decided_at !== null
          : !r.decided_by || !r.decided_at || r.decided_by === r.requested_by
      )
        throw Error('Platform review decision integrity mismatch.');
      review = {
        revision: draft.revision,
        digest: hash,
        requestedBy: r.requested_by,
        requestedAt: r.requested_at,
        status: r.status as Review['status'],
        decidedBy: r.decided_by,
        decidedAt: r.decided_at,
      };
    }
    return { draft, digest: hash, review };
  }
  async function save(c: PgQuery, s: Scope, expected: number, config: ConfigPair) {
    revision(expected, true);
    const raw = JSON.stringify(config);
    const r =
      expected === 0
        ? await c.query(
            'INSERT INTO console_pg_environment_platform(project_id,tenant_id,environment,revision,config) VALUES($1,$2,$3,1,$4) ON CONFLICT DO NOTHING',
            [...args(s), raw],
          )
        : await c.query(
            'UPDATE console_pg_environment_platform SET revision=revision+1,config=$5 WHERE project_id=$1 AND tenant_id=$2 AND environment=$3 AND revision=$4',
            [...args(s), expected, raw],
          );
    if (r.rowCount !== 1)
      throw new InputError('Platform draft changed; reload before editing.', 409);
    return { revision: expected + 1, config };
  }
  return {
    async read(s) {
      return pgTransaction(pool, async (c) => {
        await lock(c, s);
        return state(c, s);
      });
    },
    async promotion(s) {
      return pgTransaction(pool, async (c) => {
        await lock(c, s);
        const current = await state(c, s);
        if (!current.draft) return null;
        const row = (
          await c.query(
            'SELECT source_environment AS "sourceEnvironment",source_revision AS "sourceRevision",source_digest AS "sourceDigest",target_revision AS "targetRevision",actor,created_at AS "createdAt" FROM console_pg_platform_promotions WHERE project_id=$1 AND tenant_id=$2 AND environment=$3 AND target_revision=$4',
            [...args(s), current.draft.revision],
          )
        ).rows[0];
        return row
          ? {
              ...row,
              sourceRevision: revision(Number(row.sourceRevision)),
              targetRevision: revision(Number(row.targetRevision)),
            }
          : null;
      });
    },
    async save(s, expected, raw) {
      const config = pair(s, raw);
      return pgTransaction(pool, async (c) => {
        await lock(c, s);
        return save(c, s, expected, config);
      });
    },
    async review(s, actor, hash, action) {
      actorId(actor);
      if (!/^[a-f0-9]{64}$/.test(hash) || !['request', 'approve', 'reject'].includes(action))
        throw new InputError('Invalid platform review.');
      return pgTransaction(pool, async (c) => {
        await lock(c, s);
        const old = await state(c, s);
        if (!old.draft || old.digest !== hash)
          throw new InputError('Platform revision changed.', 409);
        if (action === 'request') {
          if (old.review) throw new InputError('Review already exists.', 409);
          const r = await c.query(
            "INSERT INTO console_pg_platform_reviews(project_id,tenant_id,environment,digest,revision,requested_by,requested_at,status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending') ON CONFLICT DO NOTHING",
            [...args(s), hash, old.draft.revision, actor, new Date(clock()).toISOString()],
          );
          if (r.rowCount !== 1) throw new InputError('Review already exists.', 409);
        } else {
          if (!old.review || old.review.status !== 'pending')
            throw new InputError('Pending review required.', 409);
          if (old.review.requestedBy === actor)
            throw new InputError('Independent reviewer required.', 403);
          const r = await c.query(
            "UPDATE console_pg_platform_reviews SET status=$5,decided_by=$6,decided_at=$7 WHERE project_id=$1 AND tenant_id=$2 AND environment=$3 AND digest=$4 AND status='pending'",
            [
              ...args(s),
              hash,
              action === 'approve' ? 'approved' : 'rejected',
              actor,
              new Date(clock()).toISOString(),
            ],
          );
          if (r.rowCount !== 1) throw new InputError('Review changed.', 409);
        }
        return state(c, s);
      });
    },
    async promote(s, source, sourceDigest, expected, raw, actor) {
      actorId(actor);
      validateScope(s);
      if (
        !isEnvironment(source) ||
        source === s.environment ||
        !/^[a-f0-9]{64}$/.test(sourceDigest)
      )
        throw new InputError('Invalid promotion source.');
      const config = pair(s, raw);
      return pgTransaction(pool, async (c) => {
        await lock(c, s);
        const origin = await state(c, { ...s, environment: source });
        if (!origin.draft || origin.digest !== sourceDigest || origin.review?.status !== 'approved')
          throw new InputError('Approved source revision changed.', 409);
        const next = await save(c, s, expected, config);
        await c.query(
          'INSERT INTO console_pg_platform_promotions(project_id,tenant_id,environment,target_revision,source_environment,source_revision,source_digest,actor,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [
            ...args(s),
            next.revision,
            source,
            origin.draft.revision,
            sourceDigest,
            actor,
            new Date(clock()).toISOString(),
          ],
        );
        return { ...next, source, sourceDigest, applied: false as const };
      });
    },
  };
}
