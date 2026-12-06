import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { validateGatewayConfig, type GatewayConfig } from '@saplings/harbor';
import { InputError } from './input.js';
import type { TenantRuntimeTarget } from './runtime-tenant.js';

type Scope = TenantRuntimeTarget;
type Actor = { id: string; role: string };
const key = (s: Scope) => JSON.stringify([s.projectId, s.tenantId, s.environment]);
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
const slug = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(v);
const revision = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
type Accepted = { revision: number; digest: string; config: string; actor: string };
type Review = {
  digest: string;
  revision: number;
  config: string;
  requestedBy: string;
  rollback: number | null;
};
export interface HarborRuntimeProvider {
  readonly mode: 'mock' | 'live';
  inventory(s: Scope, actor: Actor): unknown | Promise<unknown>;
  preview(s: Scope, actor: Actor, expected: number, config: unknown): unknown | Promise<unknown>;
  propose(
    s: Scope,
    actor: Actor,
    expected: number,
    config: unknown,
    reviewDigest: string,
  ): unknown | Promise<unknown>;
  rollback(s: Scope, actor: Actor, expected: number, prior: number): unknown | Promise<unknown>;
  approve(s: Scope, actor: Actor, expected: number, digest: string): unknown | Promise<unknown>;
}
/** Local logical fixture, never activates a real listener or forwards traffic. */
export class HarborRuntimeFixture implements HarborRuntimeProvider {
  readonly mode = 'mock' as const;
  constructor(
    private db: DatabaseSync,
    private now = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS harbor_fixture_revisions(scope TEXT NOT NULL,revision INTEGER NOT NULL,digest TEXT NOT NULL,config TEXT NOT NULL,actor TEXT NOT NULL,at INTEGER NOT NULL,rollback INTEGER,PRIMARY KEY(scope,revision)) STRICT;
CREATE TABLE IF NOT EXISTS harbor_fixture_review(scope TEXT PRIMARY KEY,revision INTEGER NOT NULL,digest TEXT NOT NULL,config TEXT NOT NULL,requestedBy TEXT NOT NULL,rollback INTEGER) STRICT;
CREATE TABLE IF NOT EXISTS harbor_fixture_metrics(scope TEXT NOT NULL,revision INTEGER NOT NULL,route TEXT NOT NULL,bucket INTEGER NOT NULL,count INTEGER NOT NULL,errors INTEGER NOT NULL,latency INTEGER NOT NULL,PRIMARY KEY(scope,revision,route,bucket)) STRICT;
CREATE TRIGGER IF NOT EXISTS harbor_fixture_revision_update BEFORE UPDATE ON harbor_fixture_revisions BEGIN SELECT RAISE(ABORT,'Immutable Harbor acceptance'); END;
CREATE TRIGGER IF NOT EXISTS harbor_fixture_revision_delete BEFORE DELETE ON harbor_fixture_revisions BEGIN SELECT RAISE(ABORT,'Immutable Harbor acceptance'); END;`);
  }
  private scoped(s: Scope) {
    if (!['development', 'test'].includes(s.environment))
      throw new InputError('Harbor fixture only supports development and test.', 503);
    return key(s);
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
  private current(k: string) {
    return this.db
      .prepare(
        'SELECT revision,digest,config,actor FROM harbor_fixture_revisions WHERE scope=? ORDER BY revision DESC LIMIT 1',
      )
      .get(k) as Accepted | undefined;
  }
  private review(k: string) {
    return this.db
      .prepare(
        'SELECT revision,digest,config,requestedBy,rollback FROM harbor_fixture_review WHERE scope=?',
      )
      .get(k) as Review | undefined;
  }
  private validate(s: Scope, input: unknown) {
    const raw = JSON.stringify(input);
    if (!raw || Buffer.byteLength(raw) > 262144)
      throw new InputError('Invalid bounded Harbor policy.');
    let config: GatewayConfig;
    try {
      config = validateGatewayConfig(JSON.parse(raw));
    } catch {
      throw new InputError('Harbor policy validation failed.');
    }
    if (
      config.metadata.workspace !== s.projectId ||
      config.metadata.name !== s.projectId + '-' + s.tenantId ||
      config.metadata.environment !== s.environment
    )
      throw new InputError('Harbor config scope mismatch.', 409);
    const routes = config.spec.services.flatMap((service) =>
      service.routes.map((route) => ({
        service: service.name,
        route: route.name,
        methods: route.methods ?? [],
        paths: route.paths,
        policies: [
          ...(config.spec.plugins ?? []),
          ...(service.plugins ?? []),
          ...(route.plugins ?? []),
        ].map((p) => ({ name: p.name, enabled: p.enabled !== false })),
      })),
    );
    if (
      routes.length > 200 ||
      routes.some(
        (x) =>
          !slug(x.service) ||
          !slug(x.route) ||
          x.methods.length > 20 ||
          x.methods.some((m) => typeof m !== 'string' || !/^[A-Z]{1,12}$/.test(m)) ||
          x.paths.length > 30 ||
          x.paths.some((p) => typeof p !== 'string' || p.length > 500) ||
          x.policies.length > 50,
      )
    )
      throw new InputError('Harbor route inventory exceeds limits.');
    return { raw, routes };
  }
  private check(k: string, expected: number) {
    if (!revision(expected) || (this.current(k)?.revision ?? 0) !== expected)
      throw new InputError('Harbor revision changed. Reload and review.', 409);
  }
  inventory(s: Scope, _actor: Actor) {
    const k = this.scoped(s),
      current = this.current(k),
      review = this.review(k);
    const metrics = current
      ? this.db
          .prepare(
            'SELECT route,SUM(count) AS requests,SUM(errors) AS errors,SUM(latency) AS latencyTotalMs FROM harbor_fixture_metrics WHERE scope=? AND revision=? AND bucket>=? GROUP BY route ORDER BY route LIMIT 200',
          )
          .all(k, current.revision, Math.floor(this.now() / 60000) - 59)
      : [];
    const history = this.db
      .prepare(
        'SELECT revision,digest,actor,at,rollback FROM harbor_fixture_revisions WHERE scope=? ORDER BY revision DESC LIMIT 20',
      )
      .all(k);
    return {
      mode: this.mode,
      revision: current?.revision ?? 0,
      digest: current?.digest ?? null,
      routes: current ? this.validate(s, JSON.parse(current.config)).routes : [],
      review: review
        ? {
            revision: review.revision,
            digest: review.digest,
            requestedBy: review.requestedBy,
            rollback: review.rollback,
            routes: this.validate(s, JSON.parse(review.config)).routes,
          }
        : null,
      history,
      metrics,
    };
  }
  preview(s: Scope, _actor: Actor, expected: number, config: unknown) {
    const k = this.scoped(s);
    this.check(k, expected);
    const v = this.validate(s, config);
    return {
      revision: expected,
      digest: hash(JSON.stringify([k, expected, v.raw, null])),
      routes: v.routes,
      applied: false,
      mode: this.mode,
    };
  }
  propose(s: Scope, actor: Actor, expected: number, config: unknown, reviewDigest: string) {
    if (!['admin', 'editor'].includes(actor.role))
      throw new InputError('Harbor editor required.', 403);
    return this.tx(() => {
      const k = this.scoped(s),
        v = this.validate(s, config),
        preview = this.preview(s, actor, expected, config);
      if (preview.digest !== reviewDigest)
        throw new InputError('Policy changed; repeat dry run.', 409);
      if (this.review(k)) throw new InputError('Review already pending.', 409);
      this.db
        .prepare('INSERT INTO harbor_fixture_review VALUES(?,?,?,?,?,NULL)')
        .run(k, expected, preview.digest, v.raw, actor.id);
      return this.inventory(s, actor);
    });
  }
  rollback(s: Scope, actor: Actor, expected: number, prior: number) {
    if (!['admin', 'editor'].includes(actor.role))
      throw new InputError('Harbor editor required.', 403);
    return this.tx(() => {
      const k = this.scoped(s);
      this.check(k, expected);
      if (!revision(prior) || prior < 1 || prior >= expected || this.review(k))
        throw new InputError('Invalid rollback or pending review.', 409);
      const old = this.db
        .prepare('SELECT config FROM harbor_fixture_revisions WHERE scope=? AND revision=?')
        .get(k, prior);
      if (!old) throw new InputError('Prior accepted revision not found.', 404);
      const v = this.validate(s, JSON.parse(String(old.config)));
      const digest = hash(JSON.stringify([k, expected, v.raw, prior]));
      this.db
        .prepare('INSERT INTO harbor_fixture_review VALUES(?,?,?,?,?,?)')
        .run(k, expected, digest, v.raw, actor.id, prior);
      return this.inventory(s, actor);
    });
  }
  approve(s: Scope, actor: Actor, expected: number, digest: string) {
    if (!['admin', 'operator'].includes(actor.role))
      throw new InputError('Harbor approver required.', 403);
    return this.tx(() => {
      const k = this.scoped(s);
      this.check(k, expected);
      const review = this.review(k);
      if (!review || review.revision !== expected || review.digest !== digest)
        throw new InputError('Exact review required.', 409);
      if (review.requestedBy === actor.id)
        throw new InputError('Independent approver required.', 403);
      const v = this.validate(s, JSON.parse(review.config));
      if (hash(JSON.stringify([k, expected, v.raw, review.rollback])) !== digest)
        throw new InputError('Review integrity mismatch.', 409);
      this.db
        .prepare('INSERT INTO harbor_fixture_revisions VALUES(?,?,?,?,?,?,?)')
        .run(k, expected + 1, hash(v.raw), v.raw, actor.id, this.now(), review.rollback);
      this.db.prepare('DELETE FROM harbor_fixture_review WHERE scope=?').run(k);
      return this.inventory(s, actor);
    });
  }
  /** Trusted callback for canonical Harbor gateway.request events; no raw headers, IPs, URLs or bodies stored. */
  recordEvent(s: Scope, observedRevision: number, event: Record<string, unknown>) {
    const k = this.scoped(s),
      current = this.current(k);
    if (
      !current ||
      current.revision !== observedRevision ||
      event.type !== 'gateway.request' ||
      !slug(event.route) ||
      typeof event.status !== 'number' ||
      !Number.isInteger(event.status) ||
      event.status < 100 ||
      event.status > 599 ||
      typeof event.latencyMs !== 'number' ||
      !Number.isSafeInteger(event.latencyMs) ||
      event.latencyMs < 0 ||
      event.latencyMs > 600000
    )
      return;
    if (!this.validate(s, JSON.parse(current.config)).routes.some((r) => r.route === event.route))
      return;
    const { route, status, latencyMs } = event;
    const bucket = Math.floor(this.now() / 60000);
    this.tx(() => {
      this.db
        .prepare('DELETE FROM harbor_fixture_metrics WHERE scope=? AND (bucket<? OR revision<>?)')
        .run(k, bucket - 59, current.revision);
      this.db
        .prepare(
          'INSERT INTO harbor_fixture_metrics VALUES(?,?,?,?,1,?,?) ON CONFLICT(scope,revision,route,bucket) DO UPDATE SET count=MIN(count+1,1000000),errors=MIN(errors+excluded.errors,1000000),latency=MIN(latency+excluded.latency,600000000000)',
        )
        .run(
          k,
          current.revision,
          route,
          bucket,
          status >= 400 ? 1 : 0,
          latencyMs,
        );
    });
  }
}
