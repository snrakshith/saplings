import { createHash } from 'node:crypto';
import { tenantIsActive, type ActorContext, type SaplingSDK, type Store } from '@saplings/sdk';
import { RequestError } from './auth.js';

export type ReportTarget = { projectId: string; tenantId: string; environment: string };
type Destination = { id: string; kind: 'snapshot' | 'webhook' };
type Definition = {
  id: 'starter.report';
  version: number;
  label: string;
  inputSchema: { type: 'object'; properties: Record<string, never>; additionalProperties: false };
  steps: { id: 'generate-report'; type: 'starter.report'; destinationRef: string }[];
};
type Version = { id: string; definition: Definition; digest: string; approvedBy: string };
type Review = {
  definition: Definition;
  digest: string;
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy?: string;
  decidedAt?: string;
};
type Registry = {
  id: string;
  revision: number;
  activeVersion: number;
  lastVersion: number;
  draft: Review | null;
  lastReview: Review | null;
};
type Delivery = { id: string; revision: number; destinationRef: string };

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const scopeId = (scope: ReportTarget, ctx: ActorContext) => {
  if (!ctx.actorId || ctx.tenantId !== scope.tenantId)
    throw new RequestError('Report target mismatch.', 403);
  return digest([scope.projectId, scope.tenantId, scope.environment]);
};
const registryCollection = 'starter-workflow-registry';
const versionsCollection = 'starter-workflow-versions';
const deliveryCollection = 'starter-report-delivery';
const initial = (id: string): Registry => ({
  id,
  revision: 0,
  activeVersion: 1,
  lastVersion: 1,
  draft: null,
  lastReview: null,
});
const definition = (version: number, label: string, destinationRef: string): Definition => ({
  id: 'starter.report',
  version,
  label,
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  steps: [{ id: 'generate-report', type: 'starter.report', destinationRef }],
});
const versionDigest = (id: string, value: Definition) => digest([id, value]);
const baseline = (id: string): Version => {
  const value = definition(1, 'Starter report', 'snapshot');
  return { id: id + ':1', definition: value, digest: versionDigest(id, value), approvedBy: 'host' };
};
const allowedRevision = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const permission = (ctx: ActorContext, value: string) => ctx.permissions?.includes(value) === true;

/** Host-owned references only. No URL, secret, body or arbitrary destination is accepted from the console. */
export function reportDestinations(sdk: SaplingSDK): Destination[] {
  const list: Destination[] = [{ id: 'snapshot', kind: 'snapshot' }];
  const configured = sdk.config.services?.worker?.webhooks ?? {};
  for (const ref of new Set(sdk.config.services?.operations?.reportDeliveryDestinations ?? [])) {
    if (
      list.length >= 21 ||
      !/^[a-z][a-z0-9_-]{0,63}$/.test(ref) ||
      !Object.hasOwn(configured, ref)
    )
      continue;
    const target = configured[ref];
    try {
      const url = new URL(target.url);
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.hash &&
        typeof target.secret === 'string' &&
        target.secret.length >= 16
      )
        list.push({ id: 'webhook:' + ref, kind: 'webhook' });
    } catch {
      /* invalid host configuration is not offered */
    }
  }
  return list;
}
export function assertReportDestination(sdk: SaplingSDK, ref: unknown): asserts ref is string {
  if (typeof ref !== 'string' || !reportDestinations(sdk).some((d) => d.id === ref))
    throw new RequestError('Report destination is not approved or is unavailable.', 403);
}
async function activeTransaction<T>(
  sdk: SaplingSDK,
  ctx: ActorContext,
  fn: (tx: Store) => Promise<T>,
) {
  if (!sdk.store.transaction)
    throw new RequestError('Transactional report governance unavailable.', 503);
  return sdk.store.transaction(ctx.tenantId, async (tx) => {
    if (!(await tenantIsActive(tx, ctx.tenantId)))
      throw new RequestError('Tenant is not active.', 403);
    return fn(tx);
  });
}
async function readVersion(
  store: Store,
  ctx: ActorContext,
  id: string,
  version: number,
): Promise<Version> {
  const value =
    version === 1
      ? baseline(id)
      : await store.get<Version>(ctx.tenantId, versionsCollection, id + ':' + version);
  if (
    !value ||
    value.definition.version !== version ||
    value.digest !== versionDigest(id, value.definition)
  )
    throw new RequestError('Approved workflow version not found.', 409);
  return value;
}
export async function approvedWorkflow(
  sdk: SaplingSDK,
  ctx: ActorContext,
  scope: ReportTarget,
  version: unknown,
  expectedDigest?: unknown,
) {
  const id = scopeId(scope, ctx);
  if (!allowedRevision(version) || version < 1) throw new RequestError('Invalid workflow version.');
  const value = await readVersion(sdk.store, ctx, id, version);
  if (expectedDigest !== undefined && expectedDigest !== value.digest)
    throw new RequestError('Exact workflow version digest required.', 409);
  assertReportDestination(sdk, value.definition.steps[0].destinationRef);
  return value;
}
export async function workflowRegistry(sdk: SaplingSDK, ctx: ActorContext, scope: ReportTarget) {
  const id = scopeId(scope, ctx);
  if (!permission(ctx, 'console:jobs:read') && !permission(ctx, 'console:approvals:read'))
    throw new RequestError('Workflow inventory permission required.', 403);
  const row = (await sdk.store.get<Registry>(ctx.tenantId, registryCollection, id)) ?? initial(id);
  return {
    revision: row.revision,
    active: await readVersion(sdk.store, ctx, id, row.activeVersion),
    draft: row.draft,
    lastReview: row.lastReview,
    destinations: reportDestinations(sdk),
    canDraft:
      permission(ctx, 'console:jobs:submit') && permission(ctx, 'workflows:execute:starter.report'),
    canReview:
      !!row.draft &&
      row.draft.requestedBy !== ctx.actorId &&
      permission(ctx, 'console:approvals:decide'),
  };
}
export async function changeWorkflowRegistry(
  sdk: SaplingSDK,
  ctx: ActorContext,
  scope: ReportTarget,
  input: Record<string, unknown>,
) {
  const id = scopeId(scope, ctx);
  const { action, expectedRevision } = input;
  if (!allowedRevision(expectedRevision))
    throw new RequestError('Expected workflow registry revision required.');
  if (action === 'draft-workflow') {
    await sdk.access.requireService(ctx, 'console:jobs:submit');
    await sdk.access.requireService(ctx, 'workflows:execute:starter.report');
    if (
      Object.keys(input).length !== 4 ||
      typeof input.label !== 'string' ||
      !input.label.trim() ||
      input.label.length > 100
    )
      throw new RequestError('Invalid workflow draft.');
    assertReportDestination(sdk, input.destinationRef);
  } else if (action === 'approve-workflow' || action === 'reject-workflow') {
    await sdk.access.requireService(ctx, 'console:approvals:decide');
    if (
      Object.keys(input).length !== 4 ||
      !allowedRevision(input.version) ||
      typeof input.digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(input.digest)
    )
      throw new RequestError('Invalid workflow review.');
  } else throw new RequestError('Unknown workflow action.');
  return activeTransaction(sdk, ctx, async (tx) => {
    const row = (await tx.get<Registry>(ctx.tenantId, registryCollection, id)) ?? initial(id);
    if (row.revision !== expectedRevision)
      throw new RequestError('Workflow registry changed; reload.', 409);
    if (action === 'draft-workflow') {
      if (row.draft || row.lastVersion >= 1000)
        throw new RequestError('Pending workflow review or version limit.', 409);
      const value = definition(
        row.lastVersion + 1,
        String(input.label).trim(),
        String(input.destinationRef),
      );
      const draft: Review = {
        definition: value,
        digest: versionDigest(id, value),
        status: 'pending',
        requestedBy: ctx.actorId,
        requestedAt: new Date().toISOString(),
      };
      await tx.put(ctx.tenantId, registryCollection, {
        ...row,
        revision: row.revision + 1,
        lastVersion: value.version,
        draft,
      });
      await sdk.audit.record(
        ctx,
        'workflow.version.requested',
        registryCollection,
        id,
        { version: value.version, digest: draft.digest },
        tx,
      );
      return draft;
    }
    const draft = row.draft;
    if (
      !draft ||
      draft.definition.version !== input.version ||
      draft.digest !== input.digest ||
      draft.digest !== versionDigest(id, draft.definition)
    )
      throw new RequestError('Exact pending workflow version required.', 409);
    if (draft.requestedBy === ctx.actorId)
      throw new RequestError('Independent reviewer required.', 403);
    const status = action === 'approve-workflow' ? 'approved' : 'rejected';
    if (status === 'approved') {
      assertReportDestination(sdk, draft.definition.steps[0].destinationRef);
      const key = id + ':' + draft.definition.version;
      if (await tx.get(ctx.tenantId, versionsCollection, key))
        throw new RequestError('Workflow version already exists.', 409);
      await tx.put(ctx.tenantId, versionsCollection, {
        id: key,
        definition: draft.definition,
        digest: draft.digest,
        approvedBy: ctx.actorId,
      });
    }
    const review: Review = {
      ...draft,
      status,
      decidedBy: ctx.actorId,
      decidedAt: new Date().toISOString(),
    };
    await tx.put(ctx.tenantId, registryCollection, {
      ...row,
      revision: row.revision + 1,
      activeVersion: status === 'approved' ? draft.definition.version : row.activeVersion,
      draft: null,
      lastReview: review,
    });
    await sdk.audit.record(
      ctx,
      'workflow.version.' + status,
      registryCollection,
      id,
      { version: draft.definition.version, digest: draft.digest },
      tx,
    );
    return review;
  });
}
export async function reportDeliveryState(sdk: SaplingSDK, ctx: ActorContext, scope: ReportTarget) {
  const id = scopeId(scope, ctx);
  const value = (await sdk.store.get<Delivery>(ctx.tenantId, deliveryCollection, id)) ?? {
    id,
    revision: 0,
    destinationRef: 'snapshot',
  };
  return {
    revision: value.revision,
    destinationRef: value.destinationRef,
    destinations: reportDestinations(sdk),
    canWrite: permission(ctx, 'console:reports:delivery:write'),
  };
}
export async function changeReportDelivery(
  sdk: SaplingSDK,
  ctx: ActorContext,
  scope: ReportTarget,
  input: Record<string, unknown>,
) {
  const id = scopeId(scope, ctx);
  await sdk.access.requireService(ctx, 'console:reports:delivery:write');
  if (Object.keys(input).length !== 2 || !allowedRevision(input.expectedRevision))
    throw new RequestError('Invalid report delivery revision.');
  assertReportDestination(sdk, input.destinationRef);
  const destinationRef = input.destinationRef;
  return activeTransaction(sdk, ctx, async (tx) => {
    const previous = (await tx.get<Delivery>(ctx.tenantId, deliveryCollection, id)) ?? {
      id,
      revision: 0,
      destinationRef: 'snapshot',
    };
    if (previous.revision !== input.expectedRevision)
      throw new RequestError('Report delivery configuration changed.', 409);
    const next = { id, revision: previous.revision + 1, destinationRef };
    await tx.put(ctx.tenantId, deliveryCollection, next);
    await sdk.audit.record(
      ctx,
      'reports.delivery.configured',
      deliveryCollection,
      id,
      { revision: next.revision, destinationRef },
      tx,
    );
    return { revision: next.revision, destinationRef };
  });
}
