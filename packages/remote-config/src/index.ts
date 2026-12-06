import { createHash, randomUUID } from 'node:crypto';
import type {
  Actor,
  ConfigStore,
  Definition,
  Revision,
  ReviewPolicy,
  Scope,
  Records,
  Document,
  RuntimeSnapshot,
} from './types.js';
import { ConfigError, document, scopedKey } from './validation.js';
import {
  normalizeSchema,
  schemaChanges,
  validateTyped,
  rejectSecretLike,
  searchConfigKeys,
  exportConfig,
  inspectImport,
  previewTargeting,
} from './governance.js';
import type { ConfigSchema } from './governance.js';

export { ConfigError };
export type * from './types.js';
export type { ConfigSchema, Field, TargetRule } from './governance.js';
export { previewTargeting };

const heads = 'remote-config-heads';
const revisions = 'remote-config-revisions';
const releaseJobs = 'remote-config-release-jobs';
const releaseEvents = 'remote-config-release-events';
const timelineCollection = 'remote-config-timeline';
const safeCollection = 'remote-config-safe-revisions';
const referenceCollection = 'remote-config-flag-references';
type Timeline = {
  id: string;
  sequence: number;
  revision: number;
  actorId: string;
  action: string;
  digest: string;
  at: string;
  scope: Scope;
  key: string;
  restoredFrom?: number;
};
type Safe = {
  id: string;
  revision: number;
  digest: string;
  reviewer: string;
  at: string;
  revoked: boolean;
};
type References = { id: string; consumers: string[] };
const timelineId = (id: string, n: number) => JSON.stringify([id, n]);
type Stage = { at: number; percentage: number };
type Job = {
  id: string;
  requestId: string;
  revision: number;
  expectedLatest: number;
  expectedPublished: number | null;
  reviewer: string;
  author: string;
  digest: string;
  due: number;
  stages: Stage[];
  nextStage: number;
  state: 'pending' | 'completed' | 'cancelled' | 'halted' | 'blocked';
  lease?: { token: string; until: number };
  reason?: string;
};
export type CohortReference = (scope: Scope, id: string, records: Records) => Promise<boolean>;
export type CohortMembership = (scope: Scope, id: string, subject: string) => Promise<boolean>;
export type FlagReferences = (
  scope: Scope,
  key: string,
  records: Records,
) => Promise<readonly string[]>;
export type ReleaseAuthorization = (
  scope: Scope,
  reviewer: string,
  key: string,
) => Promise<boolean>;
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const revisionDigest = (revision: Revision) =>
  digest([
    revision.number,
    revision.base,
    revision.value,
    revision.schema ?? null,
    revision.author,
  ]);
const activeJob = (job: Job | undefined): job is Job => job?.state === 'pending';
const jobView = (job: Job) => {
  const { lease, ...view } = job;
  return { ...view, leasedUntil: lease?.until ?? null };
};
function normalizeStages(input: unknown, due: number, value: Document): Stage[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length < 1 || input.length > 20)
    throw new ConfigError('Choose between one and twenty rollout stages.');
  let previousAt = due;
  let previousPercent = value.percentage;
  if (
    typeof previousPercent !== 'number' ||
    !Number.isSafeInteger(previousPercent) ||
    previousPercent < 0 ||
    previousPercent > 100 ||
    value.enabled !== true
  )
    throw new ConfigError('Staged rollout requires an enabled percentage policy.');
  return input.map((entry) => {
    const stage = document(entry);
    const { at, percentage } = stage;
    if (
      Object.keys(stage).length !== 2 ||
      typeof at !== 'number' ||
      !Number.isSafeInteger(at) ||
      at <= previousAt ||
      at - due > 90 * 86400000 ||
      typeof percentage !== 'number' ||
      !Number.isSafeInteger(percentage) ||
      percentage <= (previousPercent as number) ||
      percentage > 100
    )
      throw new ConfigError('Rollout stages require increasing times and percentages.');
    previousAt = at;
    previousPercent = percentage;
    return { at, percentage };
  });
}
type Head = { id: string; latest: number; published: number | null; archived?: boolean };
const initial = (id: string): Head => ({ id, latest: 0, published: null });
const revisionId = (id: string, number: number) => JSON.stringify([id, number]);
const defaultPolicy = {
  development: 'operator',
  staging: 'distinct-reviewer',
  production: 'distinct-reviewer',
} as const;

export function createRemoteConfig(options: {
  store: ConfigStore;
  now?: () => number;
  definitions: Readonly<Record<string, Definition>>;
  publicTenantId: string;
  reviewPolicy?: ReviewPolicy;
  releaseAuthorization?: ReleaseAuthorization;
  cohortReference?: CohortReference;
  cohortMembership?: CohortMembership;
  flagReferences?: FlagReferences;
  /** Host uses the canonical SDK durable outbox with a registered event handler. */
  canonicalOutbox?: boolean;
}) {
  const { store, publicTenantId, definitions, reviewPolicy = defaultPolicy } = options;
  const now = options.now ?? Date.now;
  const clock = options.now ?? Date.now;
  const schedules = 'remote-config-publish-requests';
  const schemas = new Map<string, ConfigSchema>();
  for (const [key, entry] of Object.entries(definitions)) {
    if (entry.schema) schemas.set(key, normalizeSchema(entry.schema, entry.audience));
  }
  const definition = (key: string) => {
    if (!Object.hasOwn(definitions, key)) throw new ConfigError('Unknown config document.', 404);
    return definitions[key];
  };
  function authorize(actor: Actor, key: string, permission: string) {
    if (!actor.actorId || !actor.permissions.includes(permission))
      throw new ConfigError('Config permission denied.', 403);
    if (definition(key).audience === 'public' && actor.tenantId !== publicTenantId)
      throw new ConfigError('Public config requires project-level access.', 403);
    return scopedKey(actor, key);
  }
  async function load(tx: Records, tenant: string, id: string, number: number) {
    const stored = await tx.get<Revision>(tenant, revisions, revisionId(id, number));
    if (!stored) throw new ConfigError('Config revision missing.', 404);
    return stored;
  }
  function validateValue(key: string, value: ReturnType<typeof document>) {
    rejectSecretLike(value);
    const schema = schemas.get(key);
    if (schema) validateTyped(value, schema);
    const attributes = definition(key).targetAttributes;
    if (attributes) {
      if (!Array.isArray(value.rules) || value.rules.length > 20)
        throw new ConfigError('Invalid targeting rules.');
      for (const rule of value.rules) {
        if (
          !rule ||
          typeof rule !== 'object' ||
          Array.isArray(rule) ||
          Object.keys(rule).length !== 3 ||
          typeof rule.attribute !== 'string' ||
          !Object.hasOwn(attributes, rule.attribute) ||
          typeof rule.equals !== attributes[rule.attribute] ||
          (rule.effect !== 'allow' && rule.effect !== 'deny')
        )
          throw new ConfigError('Unsupported targeting attribute, equality value or effect.');
      }
    }
    if (!definition(key).validate(value))
      throw new ConfigError('Config does not match its registered schema.');
  }
  async function checkCohort(tx: Records, scope: Scope, key: string, value: Document) {
    if (!definition(key).flag || !Object.hasOwn(value, 'cohort')) return;
    if (
      definition(key).audience !== 'signed-in' ||
      typeof value.enabled !== 'boolean' ||
      typeof value.cohort !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value.cohort)
    )
      throw new ConfigError('Invalid private rollout cohort binding.');
    if (!options.cohortReference || !(await options.cohortReference(scope, value.cohort, tx)))
      throw new ConfigError('Canonical cohort reference is unavailable.', 409);
  }
  async function checkSchema(
    tx: Records,
    actor: Actor,
    key: string,
    head: Head,
    currentSchema?: ConfigSchema,
  ) {
    const registered = schemas.get(key);
    if (JSON.stringify(currentSchema ?? null) !== JSON.stringify(registered ?? null))
      throw new ConfigError('Registered schema changed. Create a new draft.', 409);
    if (!head.published) return;
    const previous = (await load(tx, actor.tenantId, head.id, head.published)).schema;
    if (previous && !registered) throw new ConfigError('Cannot remove the registered schema.', 409);
    if (previous && registered) {
      const issues = schemaChanges(previous, registered);
      if (issues.length) throw new ConfigError(issues.join(' '), 409);
    }
  }
  async function audit(
    tx: Records,
    actor: Actor,
    action: string,
    key: string,
    number: number,
    restoredFrom?: number,
  ) {
    const id = scopedKey(actor, key);
    const cursor = await tx.get<{ id: string; sequence: number }>(
      actor.tenantId,
      timelineCollection,
      id,
    );
    const sequence = (cursor?.sequence ?? 0) + 1;
    const revision = await load(tx, actor.tenantId, id, number);
    const at = new Date(now()).toISOString();
    const event: Timeline = {
      id: timelineId(id, sequence),
      sequence,
      revision: number,
      actorId: actor.actorId,
      action,
      digest: revisionDigest(revision),
      at,
      key,
      scope: {
        tenantId: actor.tenantId,
        projectId: actor.projectId,
        environment: actor.environment,
      },
      ...(restoredFrom === undefined ? {} : { restoredFrom }),
    };
    await tx.put(actor.tenantId, timelineCollection, event);
    await tx.put(actor.tenantId, timelineCollection, { id, sequence });
    await tx.put(actor.tenantId, 'audit', {
      id: randomUUID(),
      at,
      tenantId: actor.tenantId,
      actorId: actor.actorId,
      resourceType: 'remote-config',
      resourceId: key,
      action: 'config.' + action,
      detail: {
        projectId: actor.projectId,
        environment: actor.environment,
        revision: number,
        restoredFrom,
      },
    });
  }
  async function recordRelease(
    tx: Records,
    actor: Actor,
    key: string,
    revision: Revision,
    action: string,
  ) {
    const id = revisionId(scopedKey(actor, key), revision.number);
    // A durable, deterministic outbox row, written atomically with each publication.
    const event = {
      id,
      type: 'config.published',
      scope: {
        tenantId: actor.tenantId,
        projectId: actor.projectId,
        environment: actor.environment,
      },
      key,
      revision: revision.number,
      actorId: actor.actorId,
      recipientId: revision.author,
      action,
      digest: revisionDigest(revision),
      at: new Date(now()).toISOString(),
    };
    await tx.put(actor.tenantId, releaseEvents, event);
    if (options.canonicalOutbox) {
      const outboxId = 'config-published:' + digest([actor.tenantId, id]);
      if (!(await tx.get(actor.tenantId, 'outbox', outboxId)))
        await tx.put(actor.tenantId, 'outbox', {
          id: outboxId,
          type: event.type,
          payload: event,
          status: 'pending',
          tenantId: actor.tenantId,
          actorId: actor.actorId,
          createdAt: event.at,
          updatedAt: event.at,
        });
    }
  }
  async function stopJob(
    tx: Records,
    actor: Actor,
    key: string,
    id: string,
    state: 'cancelled' | 'halted' | 'blocked',
    reason: string,
  ) {
    const job = await tx.get<Job>(actor.tenantId, releaseJobs, id);
    if (!activeJob(job)) return;
    const next: Job = { ...job, state, reason, lease: undefined };
    await tx.put(actor.tenantId, releaseJobs, next);
    await audit(tx, actor, 'release.' + state, key, job.expectedLatest);
    return next;
  }
  function distinctReviewer(actor: Actor, current: Revision) {
    const policy =
      typeof reviewPolicy === 'string' ? reviewPolicy : reviewPolicy[actor.environment];
    if (policy !== 'operator' && policy !== 'distinct-reviewer')
      throw new ConfigError('Config review policy is invalid.', 500);
    if ((policy === 'distinct-reviewer' || current.promotion) && current.author === actor.actorId)
      throw new ConfigError('A reviewer distinct from the author is required.', 403);
  }
  async function schedule(
    actor: Actor,
    key: string,
    number: number,
    due: unknown,
    stages?: unknown,
  ) {
    const id = authorize(actor, key, 'config:review');
    if (!options.releaseAuthorization)
      throw new ConfigError('Scheduled publishing requires a host authorization resolver.', 503);
    if (
      typeof due !== 'number' ||
      !Number.isSafeInteger(due) ||
      due <= now() ||
      due - now() > 90 * 86400000
    )
      throw new ConfigError('Choose a future publication time within 90 days.');
    return store.transaction(actor.tenantId, async (tx) => {
      const head = await tx.get<Head>(actor.tenantId, heads, id);
      if (!head || head.latest !== number)
        throw new ConfigError('Config changed. Reload the revision.', 409);
      const current = await load(tx, actor.tenantId, id, number);
      if (current.state !== 'submitted' || current.base !== head.published)
        throw new ConfigError('Only a current submitted revision can be scheduled.', 409);
      distinctReviewer(actor, current);
      await checkSchema(tx, actor, key, head, current.schema);
      validateValue(key, current.value);
      await checkCohort(tx, actor, key, current.value);
      const plan = normalizeStages(stages, due, current.value);
      for (const stage of plan)
        validateValue(key, { ...current.value, percentage: stage.percentage });
      if (activeJob(await tx.get<Job>(actor.tenantId, releaseJobs, id)))
        throw new ConfigError('A release is already scheduled.', 409);
      if (!(await options.releaseAuthorization!(actor, actor.actorId, key)))
        throw new ConfigError('Scheduled release authorization denied.', 403);
      const job: Job = {
        id,
        requestId: randomUUID(),
        revision: number,
        expectedLatest: number,
        expectedPublished: head.published,
        reviewer: actor.actorId,
        author: current.author,
        digest: revisionDigest(current),
        due,
        stages: plan,
        nextStage: 0,
        state: 'pending',
      };
      await tx.put(actor.tenantId, releaseJobs, job);
      await audit(tx, actor, 'release.scheduled', key, number);
      return jobView(job);
    });
  }
  // Invoked only by a trusted host worker; never expose lease tokens to browser clients.
  async function claimRelease(scope: Scope, key: string, requestId: string) {
    const id = scopedKey(scope, key);
    definition(key);
    return store.transaction(scope.tenantId, async (tx) => {
      const job = await tx.get<Job>(scope.tenantId, releaseJobs, id);
      const time = now();
      if (
        !activeJob(job) ||
        job.requestId !== requestId ||
        job.due > time ||
        (job.lease && job.lease.until > time)
      )
        return null;
      const lease = { token: randomUUID(), until: time + 30000 };
      await tx.put(scope.tenantId, releaseJobs, { ...job, lease });
      return lease;
    });
  }
  async function executeRelease(scope: Scope, key: string, requestId: string, token: string) {
    const id = scopedKey(scope, key);
    return store.transaction(scope.tenantId, async (tx) => {
      const job = await tx.get<Job>(scope.tenantId, releaseJobs, id);
      if (
        !activeJob(job) ||
        job.requestId !== requestId ||
        !job.lease ||
        job.lease.token !== token ||
        job.lease.until <= now() ||
        job.due > now()
      )
        throw new ConfigError('Release lease is no longer valid.', 409);
      const actor: Actor = { ...scope, actorId: job.reviewer, permissions: ['config:review'] };
      const head = await tx.get<Head>(scope.tenantId, heads, id);
      let next: Revision;
      try {
        authorize(actor, key, 'config:review');
        if (
          !options.releaseAuthorization ||
          !(await options.releaseAuthorization(scope, job.reviewer, key))
        )
          throw new ConfigError('Release approval was revoked.', 403);
        if (!head || head.latest !== job.expectedLatest || head.published !== job.expectedPublished)
          throw new ConfigError('Release revision drift.', 409);
        const original = await load(tx, scope.tenantId, id, job.revision);
        distinctReviewer(actor, original);
        if (revisionDigest(original) !== job.digest)
          throw new ConfigError('Release digest drift.', 409);
        const first = job.expectedLatest === job.revision && original.state === 'submitted';
        if (first) {
          if (original.base !== head.published) throw new ConfigError('Release base drift.', 409);
          await checkSchema(tx, actor, key, head, original.schema);
          validateValue(key, original.value);
          await checkCohort(tx, scope, key, original.value);
          next = { ...original, state: 'published', reviewer: job.reviewer };
        } else {
          const stage = job.stages[job.nextStage];
          if (!stage || original.state !== 'published' || head.latest !== head.published)
            throw new ConfigError('Rollout stage drift.', 409);
          const previous = await load(tx, scope.tenantId, id, head.latest);
          await checkSchema(tx, actor, key, head, original.schema);
          const value = document({ ...original.value, percentage: stage.percentage });
          validateValue(key, value);
          await checkCohort(tx, scope, key, value);
          next = {
            ...original,
            id: revisionId(id, head.latest + 1),
            number: head.latest + 1,
            base: head.published,
            value,
            state: 'published',
            reviewer: job.reviewer,
            at: new Date(now()).toISOString(),
          };
          if (previous.state !== 'published') throw new ConfigError('Rollout state drift.', 409);
        }
        if (job.lease.until <= now()) throw new ConfigError('Release lease expired.', 409);
      } catch (error) {
        // Authorization lookup failures and validation failures never publish.
        const reason = error instanceof ConfigError ? 'preflight-denied' : 'preflight-unavailable';
        return jobView((await stopJob(tx, actor, key, id, 'blocked', reason))!);
      }
      const first = next.number === job.revision;
      const nextStage = job.nextStage + (first ? 0 : 1);
      const upcoming = job.stages[nextStage];
      await tx.put(scope.tenantId, revisions, next);
      await tx.put(scope.tenantId, heads, {
        ...head!,
        latest: next.number,
        published: next.number,
      });
      await recordRelease(tx, actor, key, next, first ? 'scheduled' : 'rollout-stage');
      await audit(tx, actor, first ? 'release.executed' : 'release.stage', key, next.number);
      const updated: Job = {
        ...job,
        expectedLatest: next.number,
        expectedPublished: next.number,
        nextStage,
        due: upcoming?.at ?? job.due,
        state: upcoming ? 'pending' : 'completed',
        lease: undefined,
      };
      await tx.put(scope.tenantId, releaseJobs, updated);
      return jobView(updated);
    });
  }
  async function emergency(
    actor: Actor,
    key: string,
    expected: number,
    expectedPublished: number,
    from?: number,
  ) {
    const id = authorize(actor, key, 'config:review');
    authorize(actor, key, 'config:edit');
    return store.transaction(actor.tenantId, async (tx) => {
      const head = await tx.get<Head>(actor.tenantId, heads, id);
      if (
        !head ||
        head.archived ||
        head.latest !== expected ||
        head.published !== expectedPublished ||
        !head.published
      )
        throw new ConfigError('Emergency action requires current revision and publication.', 409);
      const published = await load(tx, actor.tenantId, id, head.published);
      if (from !== undefined && (!Number.isSafeInteger(from) || from < 1 || from >= head.published))
        throw new ConfigError('Select an earlier published revision.');
      const source = from === undefined ? published : await load(tx, actor.tenantId, id, from);
      if (source.state !== 'published')
        throw new ConfigError('Rollback requires a published revision.', 409);
      if (from !== undefined) {
        const safe = await tx.get<Safe>(actor.tenantId, safeCollection, revisionId(id, from));
        if (!safe || safe.revoked || safe.digest !== revisionDigest(source))
          throw new ConfigError('Rollback requires an independently certified safe revision.', 409);
      }
      if (from === undefined && typeof source.value.enabled !== 'boolean')
        throw new ConfigError('Kill switch requires an enabled boolean.');
      const value = document(
        from === undefined ? { ...source.value, enabled: false } : source.value,
      );
      const schema = schemas.get(key);
      await checkSchema(tx, actor, key, head, schema);
      validateValue(key, value);
      if (from !== undefined) await checkCohort(tx, actor, key, value);
      const latest = await load(tx, actor.tenantId, id, head.latest);
      if (latest.state === 'submitted' || latest.state === 'draft') {
        await tx.put(actor.tenantId, revisions, {
          ...latest,
          state: 'rejected',
          reviewer: actor.actorId,
        });
        await audit(tx, actor, 'emergency.superseded', key, latest.number);
      }
      await stopJob(tx, actor, key, id, 'halted', 'emergency');
      const next: Revision = {
        id: revisionId(id, head.latest + 1),
        number: head.latest + 1,
        base: head.published,
        state: 'published',
        value,
        ...(schema && { schema: structuredClone(schema) }),
        author: actor.actorId,
        reviewer: actor.actorId,
        at: new Date(now()).toISOString(),
      };
      await tx.put(actor.tenantId, revisions, next);
      await tx.put(actor.tenantId, heads, { ...head, latest: next.number, published: next.number });
      const action = from === undefined ? 'emergency.disable' : 'emergency.rollback';
      await recordRelease(tx, actor, key, next, action);
      await audit(tx, actor, action, key, next.number, from);
      return next;
    });
  }
  async function draft(
    actor: Actor,
    key: string,
    input: unknown,
    expected: number,
    restoredFrom?: number,
    expectedPublished?: number | null,
  ) {
    const id = authorize(actor, key, 'config:edit');
    const value = document(input);
    validateValue(key, value);
    const schema = schemas.get(key);
    return store.transaction(actor.tenantId, async (tx) => {
      const head = (await tx.get<Head>(actor.tenantId, heads, id)) ?? initial(id);
      if (head.archived) throw new ConfigError('Archived flag cannot be edited.', 409);
      await checkCohort(tx, actor, key, value);
      if (activeJob(await tx.get<Job>(actor.tenantId, releaseJobs, id)))
        throw new ConfigError('Cancel or halt the active release before editing.', 409);
      if (
        expected !== head.latest ||
        (expectedPublished !== undefined && expectedPublished !== head.published)
      )
        throw new ConfigError('Config changed. Reload the revision.', 409);
      if (head.latest && (await load(tx, actor.tenantId, id, head.latest)).state === 'submitted')
        throw new ConfigError('Resolve the submitted revision before creating another draft.', 409);
      await checkSchema(tx, actor, key, head, schema);
      const number = head.latest + 1;
      const draft: Revision = {
        id: revisionId(id, number),
        number,
        base: head.published,
        state: 'draft',
        value,
        ...(schema && { schema: structuredClone(schema) }),
        author: actor.actorId,
        at: new Date().toISOString(),
      };
      await tx.put(actor.tenantId, revisions, draft);
      await tx.put(actor.tenantId, heads, { ...head, latest: number });
      await audit(
        tx,
        actor,
        restoredFrom === undefined ? 'drafted' : 'restored',
        key,
        number,
        restoredFrom,
      );
      return draft;
    });
  }
  async function transition(
    actor: Actor,
    key: string,
    number: number,
    action: 'submit' | 'approve' | 'reject',
  ) {
    const id = authorize(actor, key, action === 'submit' ? 'config:edit' : 'config:review');
    return store.transaction(actor.tenantId, async (tx) => {
      const head = await tx.get<Head>(actor.tenantId, heads, id);
      if (!head || head.latest !== number)
        throw new ConfigError('Config changed. Reload the revision.', 409);
      const current = await load(tx, actor.tenantId, id, number);
      if (
        current.base !== head.published ||
        current.state !== (action === 'submit' ? 'draft' : 'submitted')
      )
        throw new ConfigError('Revision is no longer eligible for this transition.', 409);
      if (action === 'approve' && activeJob(await tx.get<Job>(actor.tenantId, releaseJobs, id)))
        throw new ConfigError('Cancel the scheduled release before immediate approval.', 409);
      const policy =
        typeof reviewPolicy === 'string' ? reviewPolicy : reviewPolicy[actor.environment];
      if (policy !== 'operator' && policy !== 'distinct-reviewer')
        throw new ConfigError('Config review policy is invalid.', 500);
      if (
        action === 'approve' &&
        (policy === 'distinct-reviewer' || Boolean(current.promotion)) &&
        current.author === actor.actorId
      )
        throw new ConfigError('A reviewer distinct from the author is required.', 403);
      if (action !== 'reject') {
        await checkSchema(tx, actor, key, head, current.schema);
        await checkCohort(tx, actor, key, current.value);
        try {
          validateValue(key, current.value);
        } catch (error) {
          if (error instanceof ConfigError) throw new ConfigError(error.message, 409);
          throw error;
        }
      }
      const next: Revision = {
        ...current,
        state: action === 'submit' ? 'submitted' : action === 'approve' ? 'published' : 'rejected',
        ...(action !== 'submit' && { reviewer: actor.actorId }),
      };
      await tx.put(actor.tenantId, revisions, next);
      if (action === 'approve') {
        await tx.put(actor.tenantId, heads, { ...head, published: number });
        await recordRelease(tx, actor, key, next, 'approve');
      }
      if (action === 'reject') await stopJob(tx, actor, key, id, 'cancelled', 'revision-rejected');
      await audit(tx, actor, action, key, number);
      return next;
    });
  }
  function pair(source: Actor, target: Actor, key: string, write: boolean) {
    if (
      source.tenantId !== target.tenantId ||
      source.projectId !== target.projectId ||
      source.actorId !== target.actorId ||
      source.environment === target.environment
    )
      throw new ConfigError(
        'Distinct environments of the same authorized project are required.',
        403,
      );
    const from = authorize(source, key, 'config:read');
    const to = authorize(target, key, 'config:read');
    if (write) authorize(target, key, 'config:edit');
    return { from, to };
  }
  function promotionDigest(actor: Actor, key: string, revision: Revision) {
    return exportConfig(
      actor,
      key,
      revision.number,
      revision.value,
      revision.schema?.version ?? null,
    ).digest;
  }
  const upward = (a: Scope['environment'], b: Scope['environment']) =>
    ['development', 'staging', 'production'].indexOf(a) <
    ['development', 'staging', 'production'].indexOf(b);
  return {
    schedule,
    claimRelease,
    executeRelease,
    async runDueRelease(scope: Scope, key: string) {
      const id = scopedKey(scope, key);
      const job = await store.get<Job>(scope.tenantId, releaseJobs, id);
      if (!activeJob(job)) return null;
      const lease = await claimRelease(scope, key, job.requestId);
      return lease ? executeRelease(scope, key, job.requestId, lease.token) : null;
    },
    async certifySafe(
      actor: Actor,
      key: string,
      number: number,
      expectedDigest: string,
      revoke = false,
    ) {
      const id = authorize(actor, key, 'config:review');
      return store.transaction(actor.tenantId, async (tx) => {
        const current = await load(tx, actor.tenantId, id, number);
        if (current.state !== 'published' || revisionDigest(current) !== expectedDigest)
          throw new ConfigError('Safe revision digest changed.', 409);
        if (current.author === actor.actorId)
          throw new ConfigError('Independent safety reviewer required.', 403);
        const previous = await tx.get<Safe>(actor.tenantId, safeCollection, revisionId(id, number));
        if (revoke && (!previous || previous.revoked))
          throw new ConfigError('No active safety certification.', 409);
        const safe: Safe = {
          id: revisionId(id, number),
          revision: number,
          digest: expectedDigest,
          reviewer: actor.actorId,
          at: new Date(now()).toISOString(),
          revoked: revoke,
        };
        await tx.put(actor.tenantId, safeCollection, safe);
        await audit(tx, actor, revoke ? 'safe.revoked' : 'safe.certified', key, number);
        return safe;
      });
    },
    /** A trusted host registers consumers before using a managed flag; archived keys cannot acquire new consumers. */
    async setFlagReference(actor: Actor, key: string, consumer: string, present: boolean) {
      const id = authorize(actor, key, 'config:edit');
      authorize(actor, key, 'config:review');
      if (
        !definition(key).flag ||
        typeof consumer !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/.test(consumer) ||
        typeof present !== 'boolean'
      )
        throw new ConfigError('Invalid flag consumer.');
      return store.transaction(actor.tenantId, async (tx) => {
        const head = await tx.get<Head>(actor.tenantId, heads, id);
        if (present && head?.archived)
          throw new ConfigError('Archived flag cannot acquire new references.', 409);
        const prior = await tx.get<References>(actor.tenantId, referenceCollection, id);
        const next = new Set(prior?.consumers ?? []);
        if (present) next.add(consumer);
        else next.delete(consumer);
        if (next.size > 1000) throw new ConfigError('Flag reference limit exceeded.', 409);
        const consumers = [...next].sort();
        await tx.put(actor.tenantId, referenceCollection, { id, consumers });
        if (head?.latest)
          await audit(
            tx,
            actor,
            present ? 'flag.reference-added' : 'flag.reference-removed',
            key,
            head.latest,
          );
        return { consumers };
      });
    },
    async timeline(actor: Actor, key: string, before?: number) {
      const id = authorize(actor, key, 'config:read');
      if (before !== undefined && (!Number.isSafeInteger(before) || before < 1))
        throw new ConfigError('Invalid timeline cursor.');
      return store.transaction(actor.tenantId, async (tx) => {
        const cursor = await tx.get<{ id: string; sequence: number }>(
          actor.tenantId,
          timelineCollection,
          id,
        );
        const start = Math.min(cursor?.sequence ?? 0, (before ?? (cursor?.sequence ?? 0) + 1) - 1);
        const events: Timeline[] = [];
        for (let n = start; n > Math.max(0, start - 50); n--) {
          const event = await tx.get<Timeline>(
            actor.tenantId,
            timelineCollection,
            timelineId(id, n),
          );
          if (!event) throw new ConfigError('Timeline record missing.', 409);
          events.push(event);
        }
        return { events, next: start > 50 ? start - 49 : null };
      });
    },
    async archiveFlag(actor: Actor, key: string, expected: number) {
      const id = authorize(actor, key, 'config:review');
      authorize(actor, key, 'config:edit');
      if (!definition(key).flag)
        throw new ConfigError('Only registered feature flags may be archived.');
      if (!options.flagReferences)
        throw new ConfigError('Authoritative flag reference inventory is required.', 503);
      return store.transaction(actor.tenantId, async (tx) => {
        const head = await tx.get<Head>(actor.tenantId, heads, id);
        if (!head || head.archived || head.latest !== expected || head.published !== expected)
          throw new ConfigError('Archive requires the current published revision.', 409);
        const current = await load(tx, actor.tenantId, id, expected);
        if (
          current.state !== 'published' ||
          current.value.enabled !== false ||
          activeJob(await tx.get<Job>(actor.tenantId, releaseJobs, id))
        )
          throw new ConfigError('Disable the flag and stop active releases before archiving.', 409);
        const references = await options.flagReferences!(actor, key, tx);
        const registered = await tx.get<References>(actor.tenantId, referenceCollection, id);
        if (!Array.isArray(references) || references.length || registered?.consumers.length)
          throw new ConfigError('Flag is referenced or reference inventory is unavailable.', 409);
        // Preserve the published disabled document and history; never delete a key.
        await tx.put(actor.tenantId, heads, { ...head, archived: true });
        await audit(tx, actor, 'flag.archived', key, expected);
        return { archived: true, revision: expected };
      });
    },
    async releaseStatus(actor: Actor, key: string) {
      const id = authorize(actor, key, 'config:read');
      const job = await store.get<Job>(actor.tenantId, releaseJobs, id);
      return job ? jobView(job) : null;
    },
    async stopRelease(
      actor: Actor,
      key: string,
      requestId: string,
      action: 'cancelled' | 'halted',
    ) {
      const id = authorize(actor, key, 'config:review');
      if (action !== 'cancelled' && action !== 'halted')
        throw new ConfigError('Invalid release stop action.');
      return store.transaction(actor.tenantId, async (tx) => {
        const job = await tx.get<Job>(actor.tenantId, releaseJobs, id);
        if (
          !activeJob(job) ||
          job.requestId !== requestId ||
          (action === 'cancelled' &&
            (job.expectedLatest !== job.revision || job.expectedPublished === job.revision))
        )
          throw new ConfigError('Release is not eligible for this action.', 409);
        return jobView((await stopJob(tx, actor, key, id, action, 'operator'))!);
      });
    },
    emergencyDisable: (actor: Actor, key: string, expected: number, expectedPublished: number) =>
      emergency(actor, key, expected, expectedPublished),
    emergencyRollback: (
      actor: Actor,
      key: string,
      expected: number,
      expectedPublished: number,
      from: number,
    ) => emergency(actor, key, expected, expectedPublished, from),
    /** Host transport signs this point-in-time snapshot; no remote caller can
     * assert a source revision using only a digest or a target credential. */
    async runtimeSnapshot(
      actor: Actor,
      key: string,
      expected: number | null,
    ): Promise<RuntimeSnapshot> {
      const id = authorize(actor, key, 'config:read');
      return store.transaction(actor.tenantId, async (tx) => {
        const head = (await tx.get<Head>(actor.tenantId, heads, id)) ?? initial(id);
        if (head.archived || !head.published || (expected !== null && expected !== head.published))
          throw new ConfigError('Source published revision changed or unavailable.', 409);
        const row = await load(tx, actor.tenantId, id, head.published);
        if (row.state !== 'published') throw new ConfigError('Source is not published.', 409);
        const snapshot = exportConfig(
          actor,
          key,
          row.number,
          row.value,
          row.schema?.version ?? null,
        );
        return { ...snapshot, schema: row.schema ?? null, audience: definition(key).audience };
      });
    },
    /** TRUSTED HOST ONLY: caller must verify issuer signature, recipient, actor,
     * operation and expiry before invoking this method. No cross-database atomicity:
     * the imported immutable revision was current at the source observation. */
    async applyRuntimeSnapshot(
      actor: Actor,
      key: string,
      snapshot: RuntimeSnapshot,
      operation: 'compare' | 'promote',
      requestId: string,
      expectedTarget: number,
      expectedPublished: number | null,
    ) {
      const id = authorize(actor, key, 'config:read');
      if (operation === 'promote') authorize(actor, key, 'config:edit');
      if (
        !['compare', 'promote'].includes(operation) ||
        !snapshot ||
        snapshot.key !== key ||
        snapshot.scope.tenantId !== actor.tenantId ||
        snapshot.scope.projectId !== actor.projectId ||
        snapshot.scope.environment === actor.environment ||
        snapshot.audience !== definition(key).audience ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(requestId)
      )
        throw new ConfigError('Cross-runtime scope mismatch.', 403);
      scopedKey(snapshot.scope, key);
      const value = document(snapshot.value);
      const verified = exportConfig(
        snapshot.scope,
        key,
        snapshot.revision,
        value,
        snapshot.schemaVersion,
      );
      if (
        verified.digest !== snapshot.digest ||
        !Number.isSafeInteger(snapshot.revision) ||
        snapshot.revision < 1
      )
        throw new ConfigError('Source digest mismatch.', 409);
      if (operation === 'promote' && !upward(snapshot.scope.environment, actor.environment))
        throw new ConfigError('Promotion must target a higher environment.');
      if (
        operation === 'promote' &&
        (!Number.isSafeInteger(expectedTarget) ||
          expectedTarget < 0 ||
          (expectedPublished !== null &&
            (!Number.isSafeInteger(expectedPublished) || expectedPublished < 1)))
      )
        throw new ConfigError('Invalid target revision.');
      const receiptId = JSON.stringify([id, requestId]),
        receiptCollection = 'remote-config-runtime-promotions';
      return store.transaction(actor.tenantId, async (tx) => {
        const head = (await tx.get<Head>(actor.tenantId, heads, id)) ?? initial(id);
        if (operation === 'compare') {
          const target = head.published
            ? await load(tx, actor.tenantId, id, head.published)
            : undefined;
          if (target) rejectSecretLike(target.value);
          const keys = [
            ...new Set([...Object.keys(value), ...Object.keys(target?.value ?? {})]),
          ].sort();
          if (keys.length > 256)
            throw new ConfigError('Configuration comparison exceeds key budget.', 413);
          return {
            source: {
              environment: snapshot.scope.environment,
              published: snapshot.revision,
              digest: snapshot.digest,
            },
            target: {
              environment: actor.environment,
              latest: head.latest,
              published: head.published,
              archived: head.archived === true,
            },
            fields: keys.map((key) => ({
              key,
              state: !Object.hasOwn(value, key)
                ? 'target-only'
                : !Object.hasOwn(target?.value ?? {}, key)
                  ? 'source-only'
                  : JSON.stringify(value[key]) === JSON.stringify(target!.value[key])
                    ? 'same'
                    : 'changed',
            })),
          };
        }
        const fingerprint = digest([
          actor.actorId,
          snapshot.scope,
          snapshot.digest,
          expectedTarget,
          expectedPublished,
        ]);
        const prior = await tx.get<{ id: string; fingerprint: string; revision: number }>(
          actor.tenantId,
          receiptCollection,
          receiptId,
        );
        if (prior) {
          if (prior.fingerprint !== fingerprint)
            throw new ConfigError('Promotion request conflict.', 409);
          const row = await load(tx, actor.tenantId, id, prior.revision);
          return {
            revision: row.number,
            state: row.state,
            promotion: row.promotion,
            replayed: true,
          };
        }
        if (head.archived || head.latest !== expectedTarget || head.published !== expectedPublished)
          throw new ConfigError('Target revision changed or archived.', 409);
        if (activeJob(await tx.get<Job>(actor.tenantId, releaseJobs, id)))
          throw new ConfigError('A target release is already scheduled.', 409);
        if (head.latest && (await load(tx, actor.tenantId, id, head.latest)).state === 'submitted')
          throw new ConfigError('Resolve the submitted target revision first.', 409);
        const schema = schemas.get(key);
        if (
          JSON.stringify(snapshot.schema ?? null) !== JSON.stringify(schema ?? null) ||
          snapshot.schemaVersion !== (schema?.version ?? null)
        )
          throw new ConfigError('Source and target registered schemas differ.', 409);
        validateValue(key, value);
        await checkCohort(tx, actor, key, value);
        await checkSchema(tx, actor, key, head, schema);
        const number = head.latest + 1;
        const row: Revision = {
          id: revisionId(id, number),
          number,
          base: head.published,
          state: 'draft',
          value,
          ...(schema && { schema: structuredClone(schema) }),
          author: actor.actorId,
          at: new Date(clock()).toISOString(),
          promotion: {
            environment: snapshot.scope.environment,
            revision: snapshot.revision,
            digest: snapshot.digest,
          },
        };
        await tx.put(actor.tenantId, revisions, row);
        await tx.put(actor.tenantId, heads, { ...head, latest: number });
        await tx.put(actor.tenantId, receiptCollection, {
          id: receiptId,
          fingerprint,
          revision: number,
        });
        await audit(tx, actor, 'promotion-drafted', key, number);
        return { revision: number, state: row.state, promotion: row.promotion, replayed: false };
      });
    },
    /** Host supplies independently authorized actor contexts, never caller-supplied permissions. Values are not returned. */
    async compareEnvironments(source: Actor, target: Actor, key: string) {
      const { from, to } = pair(source, target, key, false);
      return store.transaction(source.tenantId, async (tx) => {
        const a = (await tx.get<Head>(source.tenantId, heads, from)) ?? initial(from);
        const b = (await tx.get<Head>(source.tenantId, heads, to)) ?? initial(to);
        const av = a.published ? await load(tx, source.tenantId, from, a.published) : undefined;
        const bv = b.published ? await load(tx, source.tenantId, to, b.published) : undefined;
        if (av) rejectSecretLike(av.value);
        if (bv) rejectSecretLike(bv.value);
        const keys = [
          ...new Set([...Object.keys(av?.value ?? {}), ...Object.keys(bv?.value ?? {})]),
        ].sort();
        if (keys.length > 256)
          throw new ConfigError('Configuration comparison exceeds key budget.', 413);
        return {
          source: { environment: source.environment, published: a.published },
          target: { environment: target.environment, latest: b.latest, published: b.published },
          fields: keys.map((key) => ({
            key,
            state: !Object.hasOwn(av?.value ?? {}, key)
              ? 'target-only'
              : !Object.hasOwn(bv?.value ?? {}, key)
                ? 'source-only'
                : JSON.stringify(av!.value[key]) === JSON.stringify(bv!.value[key])
                  ? 'same'
                  : 'changed',
          })),
        };
      });
    },
    async promoteEnvironment(
      source: Actor,
      target: Actor,
      key: string,
      expectedSource: number,
      expectedTarget: number,
      expectedPublished: number | null,
    ) {
      const { from, to } = pair(source, target, key, true);
      if (!upward(source.environment, target.environment))
        throw new ConfigError('Promotion must target a higher environment.');
      return store.transaction(source.tenantId, async (tx) => {
        const a = (await tx.get<Head>(source.tenantId, heads, from)) ?? initial(from);
        const b = (await tx.get<Head>(source.tenantId, heads, to)) ?? initial(to);
        if (
          a.archived ||
          b.archived ||
          !a.published ||
          a.published !== expectedSource ||
          b.latest !== expectedTarget ||
          b.published !== expectedPublished
        )
          throw new ConfigError('Source or target revision changed.', 409);
        if (activeJob(await tx.get<Job>(target.tenantId, releaseJobs, to)))
          throw new ConfigError('A target release is already scheduled.', 409);
        if (b.latest && (await load(tx, target.tenantId, to, b.latest)).state === 'submitted')
          throw new ConfigError('Resolve the submitted target revision first.', 409);
        const old = await load(tx, source.tenantId, from, a.published);
        const value = document(old.value);
        validateValue(key, value);
        const schema = schemas.get(key);
        await checkCohort(tx, target, key, value);
        await checkSchema(tx, target, key, b, schema);
        const number = b.latest + 1;
        const promoted: Revision = {
          id: revisionId(to, number),
          number,
          base: b.published,
          state: 'draft',
          value,
          ...(schema && { schema: structuredClone(schema) }),
          author: target.actorId,
          at: new Date(clock()).toISOString(),
          promotion: {
            environment: source.environment,
            revision: old.number,
            digest: promotionDigest(source, key, old),
          },
        };
        await tx.put(target.tenantId, revisions, promoted);
        await tx.put(target.tenantId, heads, { ...b, latest: number });
        await audit(tx, target, 'promotion-drafted', key, number);
        return promoted;
      });
    },
    /** A reviewed durable request only. No timer, worker, or automatic publication is implied. */
    async requestScheduledPublish(
      actor: Actor,
      key: string,
      number: number,
      dueAt: unknown,
      approvedDigest: unknown,
    ) {
      const id = authorize(actor, key, 'config:review');
      const due = typeof dueAt === 'string' ? Date.parse(dueAt) : NaN;
      const now = clock();
      if (
        typeof dueAt !== 'string' ||
        !Number.isFinite(due) ||
        new Date(due).toISOString() !== dueAt ||
        due <= now ||
        due > now + 30 * 86400000 ||
        typeof approvedDigest !== 'string' ||
        !/^[a-f0-9]{64}$/.test(approvedDigest)
      )
        throw new ConfigError(
          'Canonical UTC future time (within 30 days) and approved digest required.',
        );
      return store.transaction(actor.tenantId, async (tx) => {
        const head = await tx.get<Head>(actor.tenantId, heads, id);
        if (!head || head.archived || head.latest !== number)
          throw new ConfigError('Config changed or archived. Reload the revision.', 409);
        const current = await load(tx, actor.tenantId, id, number);
        if (
          current.state !== 'submitted' ||
          current.base !== head.published ||
          promotionDigest(actor, key, current) !== approvedDigest
        )
          throw new ConfigError('Submitted revision or digest changed.', 409);
        if (current.author === actor.actorId)
          throw new ConfigError('A distinct reviewer is required.', 403);
        await checkSchema(tx, actor, key, head, current.schema);
        await checkCohort(tx, actor, key, current.value);
        validateValue(key, current.value);
        const requestId = revisionId(id, number);
        const existing = await tx.get<{
          id: string;
          dueAt: string;
          digest: string;
          reviewer: string;
          state: string;
        }>(actor.tenantId, schedules, requestId);
        if (existing) {
          if (
            existing.dueAt !== dueAt ||
            existing.digest !== approvedDigest ||
            existing.reviewer !== actor.actorId
          )
            throw new ConfigError('Scheduled request already exists.', 409);
          return existing;
        }
        const request = {
          id: requestId,
          revision: number,
          dueAt,
          digest: approvedDigest,
          reviewer: actor.actorId,
          state: 'requested' as const,
        };
        await tx.put(actor.tenantId, schedules, request);
        await audit(tx, actor, 'schedule-requested', key, number);
        return request;
      });
    },
    describe(actor: Actor, key: string) {
      authorize(actor, key, 'config:read');
      return {
        key,
        audience: definition(key).audience,
        schema: structuredClone(schemas.get(key) ?? null),
        targetAttributes: structuredClone(definition(key).targetAttributes ?? {}),
      };
    },
    async search(actor: Actor, key: string, number: number, query: unknown) {
      const id = authorize(actor, key, 'config:read');
      return searchConfigKeys((await load(store, actor.tenantId, id, number)).value, query);
    },
    async exportRevision(actor: Actor, key: string, number: number) {
      const id = authorize(actor, key, 'config:read');
      const revision = await load(store, actor.tenantId, id, number);
      return exportConfig(
        actor,
        key,
        revision.number,
        revision.value,
        revision.schema?.version ?? null,
      );
    },
    reviewImport(actor: Actor, key: string, input: unknown) {
      authorize(actor, key, 'config:edit');
      const value = inspectImport(actor, key, input, schemas.get(key));
      validateValue(key, value);
      return { value, schemaVersion: schemas.get(key)?.version ?? null, requiresReview: true };
    },
    async previewRollout(
      actor: Actor,
      key: string,
      number: number,
      subject: unknown,
      version: unknown,
      traits: unknown,
    ) {
      const id = authorize(actor, key, 'config:read');
      const revision = await load(store, actor.tenantId, id, number);
      return previewTargeting(actor, key, revision.value, subject, version, traits);
    },
    async validateDraft(actor: Actor, key: string, input: unknown, expected: number) {
      const id = authorize(actor, key, 'config:edit');
      const value = document(input);
      validateValue(key, value);
      return store.transaction(actor.tenantId, async (tx) => {
        const head = (await tx.get<Head>(actor.tenantId, heads, id)) ?? initial(id);
        if (head.archived || head.latest !== expected)
          throw new ConfigError('Config changed or archived. Reload the revision.', 409);
        if (activeJob(await tx.get<Job>(actor.tenantId, releaseJobs, id)))
          throw new ConfigError('Cancel or halt the active release before editing.', 409);
        if (head.latest && (await load(tx, actor.tenantId, id, head.latest)).state === 'submitted')
          throw new ConfigError('Resolve the submitted revision before editing.', 409);
        await checkCohort(tx, actor, key, value);
        await checkSchema(tx, actor, key, head, schemas.get(key));
        return {
          valid: true,
          revision: head.latest,
          schemaVersion: schemas.get(key)?.version ?? null,
          requiresReview: true,
        };
      });
    },
    saveDraft: (actor: Actor, key: string, input: unknown, expected: number) =>
      draft(actor, key, input, expected),
    submit: (actor: Actor, key: string, number: number) => transition(actor, key, number, 'submit'),
    approve: (actor: Actor, key: string, number: number) =>
      transition(actor, key, number, 'approve'),
    reject: (actor: Actor, key: string, number: number) => transition(actor, key, number, 'reject'),
    async restore(
      actor: Actor,
      key: string,
      from: number,
      expected: number,
      expectedPublished?: number | null,
    ) {
      const id = authorize(actor, key, 'config:edit');
      const old = await load(store, actor.tenantId, id, from);
      if (old.state !== 'published')
        throw new ConfigError('Restore requires a previously published revision.', 409);
      return draft(actor, key, old.value, expected, from, expectedPublished);
    },
    async history(actor: Actor, key: string, before?: number) {
      const id = authorize(actor, key, 'config:read');
      if (before !== undefined && (!Number.isSafeInteger(before) || before < 1))
        throw new ConfigError('Invalid revision cursor.');
      return store.transaction(actor.tenantId, async (tx) => {
        const head = (await tx.get<Head>(actor.tenantId, heads, id)) ?? initial(id);
        const start = Math.min(head.latest, (before ?? head.latest + 1) - 1);
        const versions = [];
        for (let n = start; n > Math.max(0, start - 25); n--)
          versions.push(await load(tx, actor.tenantId, id, n));
        return {
          latest: head.latest,
          published: head.published,
          archived: head.archived === true,
          publishedRevision: head.published
            ? await load(tx, actor.tenantId, id, head.published)
            : undefined,
          versions,
          safety: await Promise.all(
            versions
              .filter((v) => v.state === 'published')
              .map(async (v) => ({
                revision: v.number,
                digest: revisionDigest(v),
                certified: Boolean(
                  (await tx.get<Safe>(actor.tenantId, safeCollection, revisionId(id, v.number)))
                    ?.revoked === false,
                ),
              })),
          ),
          releaseEvents: (
            await Promise.all(
              versions.map((version) =>
                tx.get(actor.tenantId, releaseEvents, revisionId(id, version.number)),
              ),
            )
          ).filter(Boolean),
          next: start > 25 ? start - 24 : null,
        };
      });
    },
    async read(scope: Scope, key: string, audience: Definition['audience'], subject?: string) {
      if (definition(key).audience !== audience)
        throw new ConfigError('Unknown config document.', 404);
      if (audience === 'public' && scope.tenantId !== publicTenantId)
        throw new ConfigError('Unknown config document.', 404);
      const id = scopedKey(scope, key);
      const head = await store.get<Head>(scope.tenantId, heads, id);
      if (!head?.published) return;
      const version = await load(store, scope.tenantId, id, head.published);
      let value = version.value;
      if (definition(key).flag && Object.hasOwn(value, 'cohort')) {
        let eligible = false;
        if (
          value.enabled === true &&
          typeof value.cohort === 'string' &&
          subject &&
          options.cohortMembership
        ) {
          try {
            eligible = await options.cohortMembership(scope, value.cohort, subject);
          } catch {
            /* No membership evidence: disabled. */
          }
        }
        if (!eligible) value = { ...value, enabled: false };
      }
      const etag =
        '"' +
        createHash('sha256')
          .update(JSON.stringify([scope.tenantId, id, version.number, value]))
          .digest('hex') +
        '"';
      return { revision: version.number, value, etag };
    },
  };
}
