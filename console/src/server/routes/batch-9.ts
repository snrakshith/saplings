import {
  snapshotEvidence,
  reviewEvidence,
  verifyReviewEvidence,
  eligibleReviewedVersion,
} from '../../../template-governance/review-evidence.mjs';
import { trackRequest } from '../hosting-security.js';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Router } from 'express';
import { createConsoleToolRunner, createSourceArchive, loadSnapshot } from '@saplings/mcp';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import {
  type Template,
  type Version,
  type Plan,
  type Actor,
  type Package,
  schemaForTemplate,
  generationRequest,
  searchTemplates,
  documentation,
  compatibility,
  dependencyGraph,
  registerVersion,
  transitionVersion,
  migrationGuidance,
  telemetryEvent,
  createOperationBudget,
  untrustedPreview,
} from '../../../template-governance/core.mjs';

const digest = (plan: Plan) => createHash('sha256').update(JSON.stringify(plan)).digest('hex');
const versionKey = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;
const idKey = /^[a-z][a-z0-9-]{0,63}$/;
const invalid = () => new InputError('Invalid template operation or unavailable result.');
function keys(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((k) => !allowed.includes(k))) throw invalid();
}

export function batch9Registry(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS batch9_template_versions (
      id TEXT NOT NULL, version TEXT NOT NULL, revision INTEGER NOT NULL,
      data TEXT NOT NULL, PRIMARY KEY(id,version)
    );
    CREATE TABLE IF NOT EXISTS batch9_template_usage (
      id TEXT NOT NULL, version TEXT NOT NULL, action TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(id,version,action)
    );
  `);
  const list = () => {
    const rows = db.prepare('SELECT data FROM batch9_template_versions ORDER BY id,version').all();
    return rows.map((row) => JSON.parse(String(row.data)) as Version);
  };
  function get(id: unknown, version: unknown) {
    if (
      typeof id !== 'string' ||
      !idKey.test(id) ||
      typeof version !== 'string' ||
      !versionKey.test(version)
    )
      throw invalid();
    const row = db
      .prepare('SELECT data FROM batch9_template_versions WHERE id=? AND version=?')
      .get(id, version);
    if (!row) throw new InputError('Template version not found.', 404);
    const entry = JSON.parse(String(row.data)) as Version;
    if (digest(entry.plan) !== entry.digest)
      throw new InputError('Stored template digest mismatch.', 409);
    if (entry.evidence) verifyReviewEvidence(entry.plan, entry.id, entry.evidence);
    return entry;
  }
  function add(entry: Version, actor: Actor) {
    if (actor.role !== 'admin') throw new InputError('Console admin required.', 403);
    if (digest(entry.plan) !== entry.digest || !entry.evidence) throw invalid();
    verifyReviewEvidence(entry.plan, entry.id, entry.evidence);
    const result = db
      .prepare(
        'INSERT INTO batch9_template_versions VALUES(?,?,?,?) ON CONFLICT(id,version) DO NOTHING',
      )
      .run(entry.id, entry.version, entry.revision, JSON.stringify(entry));
    if (!result.changes) throw new InputError('Version already registered.', 409);
    return entry;
  }
  function transition(
    id: string,
    version: string,
    action: string,
    actor: Actor,
    revision: number,
    details: unknown,
  ) {
    if (actor.role !== 'admin') throw new InputError('Console admin required.', 403);
    db.exec('BEGIN IMMEDIATE');
    try {
      const old = get(id, version);
      if (old.revision !== revision) throw new InputError('Version changed. Reload.', 409);
      const review = object(details);
      if (action === 'approve') {
        if (
          !old.evidence?.sourceCommit ||
          review.reviewSha256 !== old.evidence.reviewSha256 ||
          Object.keys(review).length !== 1
        )
          throw new InputError('Exact review evidence and known source commit required.', 409);
      }
      const next = transitionVersion(old, action, actor, revision, Date.now(), details);
      if (action === 'approve') next.approvedReviewSha256 = old.evidence!.reviewSha256;
      if (
        action === 'deprecate' &&
        next.successor &&
        !eligibleReviewedVersion(get(id, next.successor))
      )
        throw new InputError('Replacement must be a reviewed approved version.', 409);
      if (
        action === 'deprecate' &&
        list().some((v) => v.id === id && v.state === 'deprecated' && v.successor === version)
      )
        throw new InputError('Retire or migrate dependent deprecated versions first.', 409);
      const result = db
        .prepare(
          'UPDATE batch9_template_versions SET revision=?,data=? WHERE id=? AND version=? AND revision=?',
        )
        .run(next.revision, JSON.stringify(next), id, version, revision);
      if (!result.changes) throw new InputError('Version changed. Reload.', 409);
      db.exec('COMMIT');
      return next;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function usage(id: string, version: string, action: string) {
    const event = telemetryEvent(id, version, action);
    db.prepare(
      'INSERT INTO batch9_template_usage VALUES(?,?,?,1) ON CONFLICT(id,version,action) DO UPDATE SET count=count+1',
    ).run(event.id, event.version, event.action);
  }
  return {
    list,
    get,
    add,
    transition,
    usage,
    counts: () =>
      db
        .prepare(
          'SELECT id,version,action,count FROM batch9_template_usage ORDER BY id,version,action',
        )
        .all(),
  };
}

export function batch9Routes(
  registry: ReturnType<typeof batch9Registry>,
  snapshot?: ReturnType<typeof loadSnapshot>,
) {
  const router = Router();
  let runner: ReturnType<typeof createConsoleToolRunner> | undefined;
  const source = () => (snapshot ??= loadSnapshot());
  const run = (name: string, args: unknown) =>
    (runner ??= createConsoleToolRunner(source()))(name, args);
  const packages = (): Package[] => source().packages;
  const base = '/batch-9';
  const admin = (actor: Actor) => {
    if (actor.role !== 'admin') throw new InputError('Console admin required.', 403);
  };
  type Scaffold = {
    id: string;
    description: string;
    references: string[];
    packages: { name: string; version: string }[];
  };
  type Category = { id: string; scope: string; layout: string; foundations: string[] };
  let cached: Template[] | undefined;
  async function catalog() {
    if (cached) return cached;
    const [scaffolds, categories] = (await Promise.all([
      run('list_scaffolds', {}),
      run('list_category_templates', {}),
    ])) as [Scaffold[], Category[]];
    const result: Template[] = [
      ...scaffolds.map((s) => ({
        id: s.id,
        category: false,
        description: s.description,
        tags: ['scaffold', s.id, ...s.references, ...s.packages.map((p) => p.name)],
        references: s.references,
        foundations: [],
        requiredPackages: s.packages,
      })),
      ...categories.map((c) => ({
        id: c.id,
        category: true,
        description: c.scope,
        tags: ['category', c.layout, c.id],
        references: [],
        foundations: c.foundations,
      })),
    ];
    if (new Set(result.map((t) => t.id)).size !== result.length) throw invalid();
    cached = result;
    return result;
  }
  const find = async (id: unknown) => {
    const t = (await catalog()).find((t) => t.id === id);
    if (!t) throw new InputError('Template not found.', 404);
    return t;
  };
  let sourceIdentity: ReturnType<typeof snapshotEvidence> | undefined;
  const evidenceFor = (plan: Plan, profile: string) =>
    reviewEvidence(
      plan,
      profile,
      (sourceIdentity ??= snapshotEvidence(source())),
      compatibility(plan, packages()),
      dependencyGraph(plan, packages()),
    );
  const view = (plan: Plan, profile: string, saved?: Version['evidence']) => {
    const evidence = saved
      ? verifyReviewEvidence(plan, profile, saved)
      : evidenceFor(plan, profile);
    return {
      plan: untrustedPreview(plan),
      digest: digest(plan),
      docs: documentation(plan),
      compatibility: evidence.compatibility,
      graph: evidence.graph,
      evidence,
    };
  };
  const metadata = ({ plan: _plan, ...v }: Version) => v;
  const archive = (plan: Plan) => {
    const result = createSourceArchive(plan);
    return {
      filename: 'saplings-source.tar',
      sha256: result.sha256,
      manifest: result.manifest,
      base64: result.archive.toString('base64'),
    };
  };
  // A finite, per-request read-only budget. Disconnect cancels publication of a late result.
  async function generate(t: Template, input: unknown, signal: AbortSignal) {
    let req: ReturnType<typeof generationRequest>;
    try {
      req = generationRequest(t, input);
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      throw new InputError(
        [
          'Invalid application name',
          'Invalid foundation',
          'Invalid capabilities',
          'Unknown template parameter',
        ].includes(reason)
          ? reason
          : 'Invalid template parameters.',
      );
    }
    const budget = createOperationBudget({ maxOperations: 1, maxConcurrent: 1, durationMs: 15000 });
    const raw = (await budget.run(() => run(req.tool, req.arguments), signal)) as Plan;
    createSourceArchive(raw); // validate archive paths and bound payload before persistence
    // Pin the exact representation returned to the browser; generator object key order
    // and harmless extra file properties must not invalidate the reviewed archive digest.
    const { kind: _kind, ...plan } = untrustedPreview(raw);
    createSourceArchive(plan);
    return plan;
  }
  function wrap<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof InputError) throw e;
      throw invalid();
    }
  }
  const controlled = async <T>(
    res: import('express').Response,
    fn: (signal: AbortSignal) => Promise<T>,
  ) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const close = () => controller.abort();
    res.once('close', close);
    try {
      const result = await fn(controller.signal);
      if (controller.signal.aborted) throw new InputError('Template operation cancelled.', 408);
      return result;
    } catch (e) {
      if (e instanceof InputError) throw e;
      throw invalid();
    } finally {
      clearTimeout(timer);
      res.off('close', close);
    }
  };
  router.get(base + '/templates', async (req, res) =>
    trackRequest(req, async () => {
      const query = req.query.q ?? '';
      if (
        Object.keys(req.query).some((k) => !['q', 'tag'].includes(k)) ||
        (req.query.tag !== undefined && typeof req.query.tag !== 'string') ||
        typeof query !== 'string'
      )
        throw invalid();
      const tags = typeof req.query.tag === 'string' ? [req.query.tag] : [];
      const all = await catalog();
      res.json(
        wrap(() => searchTemplates(all, query, tags)).map((t) => ({
          ...t,
          schema: schemaForTemplate(t),
        })),
      );
    }),
  );
  router.get(base + '/versions', (req, res) => {
    if (
      Object.keys(req.query).some((k) => k !== 'purpose') ||
      (req.query.purpose !== undefined && req.query.purpose !== 'golden-path')
    )
      throw invalid();
    const rows = registry.list();
    res.json(
      (req.query.purpose === 'golden-path'
        ? rows.filter(eligibleReviewedVersion)
        : rows.filter(
            (v) =>
              currentOperator(res).role === 'admin' ||
              v.state === 'approved' ||
              v.state === 'deprecated',
          )
      ).map(metadata),
    );
  });
  router.get(base + '/usage', (_req, res) => {
    admin(currentOperator(res));
    res.json(registry.counts());
  });
  router.post(base + '/preview', async (req, res) =>
    trackRequest(req, async () => {
      const input = object(req.body);
      keys(input, ['id', 'parameters']);
      const t = await find(input.id);
      const plan = await controlled(res, (signal) => generate(t, input.parameters, signal));
      res.json(wrap(() => view(plan, t.id)));
    }),
  );
  // Download the exact displayed plan as data, never execute its commands or write host files.
  router.post(base + '/source', (req, res) => {
    const input = object(req.body);
    keys(input, ['plan', 'expectedDigest']);
    if (
      typeof input.expectedDigest !== 'string' ||
      !input.plan ||
      typeof input.plan !== 'object' ||
      Array.isArray(input.plan) ||
      digest(input.plan as Plan) !== input.expectedDigest
    )
      throw new InputError('Preview digest mismatch.', 409);
    res.json(wrap(() => archive(input.plan as Plan)));
  });
  router.post(base + '/versions', async (req, res) =>
    trackRequest(req, async () => {
      const actor = currentOperator(res);
      admin(actor);
      const input = object(req.body);
      keys(input, ['id', 'version', 'parameters', 'expectedDigest', 'expectedReviewSha256']);
      if (typeof input.version !== 'string' || typeof input.expectedDigest !== 'string')
        throw invalid();
      const t = await find(input.id);
      const plan = await controlled(res, (signal) => generate(t, input.parameters, signal));
      if (digest(plan) !== input.expectedDigest)
        throw new InputError('Preview changed. Review again.', 409);
      const evidence = wrap(() => evidenceFor(plan, t.id));
      if (evidence.reviewSha256 !== input.expectedReviewSha256)
        throw new InputError('Review evidence changed. Review again.', 409);
      const entry = wrap(() =>
        registerVersion(
          registry.list(),
          { id: t.id, version: input.version as string, digest: digest(plan), plan, evidence },
          actor,
          Date.now(),
        ),
      );
      res.status(201).json(metadata(registry.add(entry, actor)));
    }),
  );
  router.get(base + '/versions/:id/:version', (req, res) => {
    const entry = registry.get(req.params.id, req.params.version);
    if (entry.state === 'draft' || entry.state === 'retired') admin(currentOperator(res));
    const result = {
      ...metadata(entry),
      ...wrap(() => view(entry.plan, entry.id, entry.evidence)),
      legacyEvidence: !entry.evidence,
    };
    registry.usage(entry.id, entry.version, 'preview');
    res.json(result);
  });
  router.post(base + '/versions/:id/:version/source', (req, res) => {
    const entry = registry.get(req.params.id, req.params.version);
    if (entry.state === 'draft' || entry.state === 'retired') admin(currentOperator(res));
    const result = wrap(() => archive(entry.plan));
    registry.usage(entry.id, entry.version, 'download');
    res.json(result);
  });
  router.post(base + '/versions/:id/:version/lifecycle', (req, res) => {
    const actor = currentOperator(res);
    admin(actor);
    const input = object(req.body);
    const { id, version } = req.params;
    if (typeof id !== 'string' || typeof version !== 'string') throw invalid();
    keys(input, ['action', 'revision', 'details']);
    if (
      typeof input.action !== 'string' ||
      typeof input.revision !== 'number' ||
      !Number.isSafeInteger(input.revision)
    )
      throw invalid();
    res.json(
      metadata(
        wrap(() =>
          registry.transition(
            id,
            version,
            input.action as string,
            actor,
            input.revision as number,
            input.details ?? {},
          ),
        ),
      ),
    );
  });
  router.get(base + '/versions/:id/:version/migration/:target', (req, res) => {
    const from = registry.get(req.params.id, req.params.version),
      to = registry.get(req.params.id, req.params.target);
    if (
      from.state === 'draft' ||
      from.state === 'retired' ||
      to.state === 'draft' ||
      to.state === 'retired'
    )
      admin(currentOperator(res));
    res.json(wrap(() => migrationGuidance(from, to)));
  });
  return router;
}
