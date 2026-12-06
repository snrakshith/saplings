import { randomUUID } from 'node:crypto';
import type { SaplingSDK } from '../index.js';
import type { ActorContext, JsonRecord } from '../types.js';
import {
  atomic,
  fail,
  hash,
  integer,
  now,
  requireActiveTenant,
  text,
} from '../runtime/primitives.js';

import { timeout } from '../runtime/reliability.js';

/** Trusted deployment policy. External inspectors must cover all accounts bound to the
 * tenant and coordinate external mapping writes with this registry. No browser input can
 * declare an external inventory complete. Local mode is for SDK-owned plans only. */
export type PlanReferencePolicy =
  | { mode: 'local' }
  | {
      mode: 'external';
      inspect: (
        scope: { tenantId: string; planId: string; version: number },
        signal: AbortSignal,
      ) => Promise<{
        tenantId: string;
        planId: string;
        version: number;
        complete: boolean;
        references: number;
      }>;
    };

async function providerPlanReferences(
  sdk: SaplingSDK,
  ctx: ActorContext,
  id: string,
  version: number,
) {
  const policy = sdk.config.services?.planReferences;
  if (policy?.mode === 'local' || (!policy && sdk.config.app.environment !== 'production'))
    return { providerReferenceStatus: 'local' as const, externalReferences: 0 };
  if (policy?.mode !== 'external')
    return { providerReferenceStatus: 'unverified' as const, externalReferences: null };
  try {
    const scope = { tenantId: ctx.tenantId, planId: id, version };
    const result = await timeout((signal) => policy.inspect(scope, signal), 1000);
    if (
      result.tenantId !== scope.tenantId ||
      result.planId !== id ||
      result.version !== version ||
      result.complete !== true ||
      !Number.isSafeInteger(result.references) ||
      result.references < 0
    )
      return { providerReferenceStatus: 'unverified' as const, externalReferences: null };
    return { providerReferenceStatus: 'verified' as const, externalReferences: result.references };
  } catch {
    return { providerReferenceStatus: 'unverified' as const, externalReferences: null };
  }
}

/** Fixed metadata projections for trusted management hosts. Never accept a collection from a caller. */
const inventories = {
  'notification-templates': {
    collection: 'notification-templates',
    fields: ['id', 'name', 'createdAt', 'updatedAt', 'revision'],
    domain: true,
  },
  'notification-deliveries': {
    collection: 'notification-deliveries',
    fields: ['id', 'channel', 'status', 'createdAt', 'updatedAt'],
  },
  'webhook-receipts': {
    collection: 'webhook-inbox',
    fields: ['id', 'source', 'receivedAt'],
  },
  coupons: {
    collection: 'coupons',
    fields: [
      'id',
      'discountBps',
      'maxUses',
      'uses',
      'perCustomerLimit',
      'expiresAt',
      'availability',
    ],
  },
  refunds: {
    collection: 'provider-refunds',
    fields: ['id', 'provider', 'amountMinor', 'status', 'reconciled'],
  },
  'security-findings': {
    collection: 'vulnerabilities',
    fields: ['id', 'title', 'severity', 'status', 'createdAt', 'updatedAt'],
    domain: true,
  },
  'integration-inventory': {
    collection: 'integration-settings',
    fields: ['id', 'name', 'provider', 'createdAt', 'updatedAt', 'revision'],
    domain: true,
  },
} as const;
export type ManagementInventory = keyof typeof inventories;

export function isManagementInventory(name: string): name is ManagementInventory {
  return Object.hasOwn(inventories, name);
}

function project(row: JsonRecord, fields: readonly string[]) {
  return Object.fromEntries(
    fields.map((key) => {
      const value = row[key];
      return [
        key,
        typeof value === 'string'
          ? value.slice(0, 512)
          : typeof value === 'boolean' || typeof value === 'number'
            ? value
            : null,
      ];
    }),
  );
}

export async function managementInventory(
  sdk: SaplingSDK,
  ctx: ActorContext,
  name: ManagementInventory,
  input: { after?: string; limit?: number } = {},
) {
  if (!isManagementInventory(name)) return fail('Unknown management inventory', 'NOT_FOUND', 404);
  await sdk.access.requireService(ctx, 'console:' + name + ':read');
  const view = inventories[name];
  const limit = integer(input.limit ?? 50, 'limit', 1, 100);
  const after = input.after === undefined ? undefined : text(input.after, 'cursor', 512);
  const policy = sdk.domains.hasPolicy(view.collection);
  if ('domain' in view && sdk.config.app.environment === 'production' && !policy)
    return fail('Explicit domain policy required', 'FORBIDDEN', 403);
  if (!sdk.store.page && !policy)
    return fail('Cursor pagination unavailable', 'CONFIG_REQUIRED', 503);
  const page = policy
    ? await sdk.domains.list(ctx, view.collection, { limit, after })
    : await sdk.store.page!<JsonRecord>(ctx.tenantId, view.collection, limit, after);
  return {
    columns: view.fields,
    items: await Promise.all(
      page.items.map(async (row) => ({
        ...project(
          name === 'coupons'
            ? { ...row, availability: row.availability ?? 'active' }
            : name === 'notification-templates' || name === 'integration-inventory'
              ? { ...row, revision: row.revision ?? 0 }
              : row,
          view.fields,
        ),
        ...(name === 'webhook-receipts' &&
          typeof row.id === 'string' &&
          (await sdk.operations.webhookDeliveryMetadata(ctx, row.id))),
      })),
    ),
    next: page.next,
  };
}

/** Inventory without object contents, metadata or presigned links. */
export async function managementStorageInventory(
  sdk: SaplingSDK,
  ctx: ActorContext,
  after?: string,
  prefix = '',
) {
  await sdk.access.requireService(ctx, 'console:storage-inventory:read');
  const page = await sdk.storage.page(ctx, prefix, 50, after);
  return { columns: ['key', 'version', 'size'], ...page };
}

/** Explicit support management uses the canonical ticket capability and its requester/manager policy. */
export async function managementSupportTickets(sdk: SaplingSDK, ctx: ActorContext, after?: string) {
  await sdk.access.requireService(ctx, 'console:support-tickets:read');
  const result = (await sdk.invokeCapability(ctx, 'SAAS-178', 'list', {
    limit: 50,
    ...(after === undefined ? {} : { after: text(after, 'cursor', 512) }),
  })) as { items: JsonRecord[]; next?: string };
  const columns = ['id', 'subject', 'status', 'assigneeId', 'revision', 'createdAt', 'updatedAt'];
  return {
    columns,
    items: result.items.map((row) => project({ ...row, revision: row.revision ?? 0 }, columns)),
    next: result.next,
  };
}

/** Record remediation state, not proof that a vulnerability has been fixed. */
export async function managementFindingTransition(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: { id: string; expectedStatus: string; status: string },
) {
  await sdk.access.requireService(ctx, 'console:security-findings:write');
  const id = text(input.id, 'finding id', 200);
  const transitions: Record<string, readonly string[]> = {
    open: ['in_progress', 'resolved'],
    in_progress: ['open', 'resolved'],
    resolved: ['open'],
  };
  const { expectedStatus, status } = input;
  if (!Object.hasOwn(transitions, expectedStatus) || !transitions[expectedStatus].includes(status))
    return fail('Invalid finding transition');
  const collection = 'vulnerabilities';
  const policy = sdk.domains.hasPolicy(collection);
  if (sdk.config.app.environment === 'production' && !policy)
    return fail('Explicit domain policy required', 'FORBIDDEN', 403);
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const current = await tx.get<JsonRecord>(ctx.tenantId, collection, id);
    if (!current) return fail('Finding not found', 'NOT_FOUND', 404);
    if (current.status !== expectedStatus)
      return fail('Finding changed; reload before editing', 'CONFLICT', 409);
    if (policy) {
      await sdk.domains.mutate(ctx, collection, id, 'update', { status }, tx);
    } else {
      await tx.put(ctx.tenantId, collection, { ...current, id, status, updatedAt: now() });
    }
    await sdk.audit.record(
      ctx,
      'finding.status.updated',
      collection,
      id,
      { from: expectedStatus, to: status },
      tx,
    );
    const previous = await tx.get<{
      id: string;
      events: { from: string; to: string; actor: string; at: string }[];
      total: number;
    }>(ctx.tenantId, 'finding-transition-history', id);
    const events = [
      ...(previous?.events ?? []),
      { from: expectedStatus, to: status, actor: ctx.actorId, at: now() },
    ].slice(-50);
    await tx.put(ctx.tenantId, 'finding-transition-history', {
      id,
      events,
      total: (previous?.total ?? 0) + 1,
    });
    return { id, status };
  });
}

export const managementStorageDomains = [
  'all',
  'documents',
  'reports',
  'attachments',
  'exports',
] as const;

export const managementExportDomains = [
  'organizations',
  'workspaces',
  'projects',
  'teams',
] as const;
type ExportCheckpoint = {
  id: string;
  actorId: string;
  collection: string;
  after?: string;
  exportId: string;
  sequence: number;
  previousDigest: string | null;
  expiresAt: number;
  receipt?: { digest: string; next?: string; rawNext?: string };
};
const checkpointCollection = 'console-domain-export-checkpoints';

/** One independently downloadable, authorized metadata batch. No total record ceiling. */
export async function managementDomainExport(
  sdk: SaplingSDK,
  ctx: ActorContext,
  collection: string,
  cursor?: string,
  startId?: string,
) {
  if (!managementExportDomains.some((name) => name === collection))
    return fail('Invalid domain export collection');
  await sdk.access.require(ctx, 'console:domain-export');
  await sdk.access.require(ctx, 'data:export');
  await sdk.access.require(ctx, collection + ':read');
  if (!sdk.store.page) return fail('Cursor pagination unavailable', 'CONFIG_REQUIRED', 503);
  const policy = sdk.domains.hasPolicy(collection);
  if (sdk.config.app.environment === 'production' && !policy)
    return fail('Explicit domain export policy required', 'FORBIDDEN', 403);
  if (startId !== undefined && (cursor !== undefined || !/^[a-f0-9-]{36}$/.test(startId)))
    return fail('Invalid export start identifier');
  const checkpointId =
    cursor ??
    (startId ? hash(JSON.stringify(['start', ctx.actorId, collection, startId])) : undefined);
  let checkpoint: ExportCheckpoint | undefined;
  if (startId && checkpointId) {
    checkpoint = await atomic(sdk.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      await sdk.access.require(ctx, 'console:domain-export', undefined, tx);
      await sdk.access.require(ctx, 'data:export', undefined, tx);
      await sdk.access.require(ctx, collection + ':read', undefined, tx);
      const old = await tx.get<ExportCheckpoint>(ctx.tenantId, checkpointCollection, checkpointId);
      if (old) {
        if (
          old.actorId !== ctx.actorId ||
          old.collection !== collection ||
          old.expiresAt <= Date.now()
        )
          return fail('Invalid or expired export start');
        return old;
      }
      const created: ExportCheckpoint = {
        id: checkpointId,
        actorId: ctx.actorId,
        collection,
        exportId: randomUUID(),
        sequence: 1,
        previousDigest: null,
        expiresAt: Date.now() + 86400000,
      };
      await tx.put(ctx.tenantId, checkpointCollection, created);
      return created;
    });
  }
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^[a-f0-9-]{36}$/.test(cursor))
      return fail('Invalid or expired domain export cursor');
    checkpoint = await sdk.store.get<ExportCheckpoint>(ctx.tenantId, checkpointCollection, cursor);
    if (
      !checkpoint ||
      checkpoint.actorId !== ctx.actorId ||
      checkpoint.collection !== collection ||
      checkpoint.expiresAt <= Date.now()
    )
      return fail('Invalid or expired domain export cursor');
  }
  const after = checkpoint?.after;
  const exportId = checkpoint?.exportId ?? randomUUID();
  const sequence = checkpoint?.sequence ?? 1;
  const previousDigest = checkpoint?.previousDigest ?? null;
  const limit = 100;
  const result = policy
    ? await sdk.domains.list(ctx, collection, { limit, after })
    : await sdk.store.page<JsonRecord>(ctx.tenantId, collection, limit, after);
  if (result.items.length > limit || (result.next && after && result.next <= after))
    return fail('Invalid export page', 'PROVIDER_INVALID', 502);
  const items = [];
  for (const row of result.items) {
    if (policy || (await sdk.access.has(ctx, collection + ':read', row)))
      items.push(project(row, ['id', 'name', 'status', 'createdAt', 'updatedAt']));
  }
  const digest = hash(JSON.stringify([exportId, sequence, previousDigest, collection, items]));
  const next = await atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    await sdk.access.require(ctx, 'console:domain-export', undefined, tx);
    await sdk.access.require(ctx, 'data:export', undefined, tx);
    await sdk.access.require(ctx, collection + ':read', undefined, tx);
    const current = checkpointId
      ? await tx.get<ExportCheckpoint>(ctx.tenantId, checkpointCollection, checkpointId)
      : undefined;
    if (
      checkpointId &&
      (!current ||
        current.actorId !== ctx.actorId ||
        current.collection !== collection ||
        current.expiresAt <= Date.now())
    )
      return fail('Invalid or expired domain export cursor');
    if (current?.receipt) {
      if (current.receipt.digest !== digest || current.receipt.rawNext !== result.next)
        return fail('Export page changed; restart export', 'CONFLICT', 409);
      return current.receipt.next;
    }
    let next: string | undefined;
    if (result.next) {
      next = randomUUID();
      await tx.put(ctx.tenantId, checkpointCollection, {
        id: next,
        actorId: ctx.actorId,
        collection,
        after: result.next,
        exportId,
        sequence: sequence + 1,
        previousDigest: digest,
        expiresAt: checkpoint?.expiresAt ?? Date.now() + 86400000,
      } satisfies ExportCheckpoint);
    }
    if (current)
      await tx.put(ctx.tenantId, checkpointCollection, {
        ...current,
        receipt: { digest, ...(next && { next }), ...(result.next && { rawNext: result.next }) },
      });
    await sdk.audit.record(
      ctx,
      'tenant.export.page',
      'data',
      undefined,
      { collection, rowCount: items.length },
      tx,
    );
    return next;
  });
  return { items, next, manifest: { exportId, sequence, previousDigest, digest, complete: !next } };
}

/** Explicit bounded cleanup; scheduler/host can advance the returned cursor. Legal holds prevent deletion. */
export async function cleanupManagementExportCheckpoints(
  sdk: SaplingSDK,
  ctx: ActorContext,
  after?: string,
) {
  await sdk.access.require(ctx, 'console:domain-export:cleanup');
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    if (!tx.page) return fail('Cursor pagination unavailable', 'CONFIG_REQUIRED', 503);
    if ((await tx.get<{ active: boolean }>(ctx.tenantId, 'legal-holds', 'current'))?.active)
      return fail('Legal hold active', 'LEGAL_HOLD', 409);
    const page = await tx.page<ExportCheckpoint>(ctx.tenantId, checkpointCollection, 100, after);
    let deleted = 0;
    for (const row of page.items)
      if (
        row.expiresAt <= Date.now() &&
        (await tx.delete(ctx.tenantId, checkpointCollection, row.id))
      )
        deleted++;
    return { deleted, next: page.next };
  });
}

/** Availability only: existing purchases and redemptions remain immutable. */
export async function managementCommerceAvailability(
  sdk: SaplingSDK,
  ctx: ActorContext,
  kind: 'plans' | 'coupons',
  input: { id: string; expected: string; availability: string },
) {
  await sdk.access.requireService(ctx, 'console:' + kind + ':write');
  await sdk.access.requireService(
    ctx,
    'capabilities:' + (kind === 'plans' ? 'SAAS-034' : 'SAAS-045') + ':create',
  );
  if (kind === 'plans') await sdk.access.requireService(ctx, 'plans:write');
  const id = text(input.id, 'record id', 200);
  if (
    !['active', 'inactive'].includes(input.expected) ||
    !['active', 'inactive'].includes(input.availability) ||
    input.expected === input.availability
  )
    return fail('Invalid availability transition');
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const row = await tx.get<JsonRecord>(ctx.tenantId, kind, id);
    if (!row) return fail('Commerce record not found', 'NOT_FOUND', 404);
    if ((row.availability ?? 'active') !== input.expected)
      return fail('Commerce record changed', 'CONFLICT', 409);
    if (kind === 'plans' && row.supersededBy && input.availability === 'active')
      return fail('Superseded plan cannot be reactivated', 'CONFLICT', 409);
    if (
      kind === 'coupons' &&
      input.availability === 'active' &&
      (Number(row.uses) >= Number(row.maxUses) ||
        (row.expiresAt &&
          (!Number.isFinite(Date.parse(String(row.expiresAt))) ||
            Date.parse(String(row.expiresAt)) <= Date.now())))
    )
      return fail('Expired or exhausted coupon cannot be reactivated', 'CONFLICT', 409);
    await tx.put(ctx.tenantId, kind, {
      ...row,
      id,
      availability: input.availability,
      updatedAt: now(),
    });
    await sdk.audit.record(
      ctx,
      kind + '.availability.changed',
      kind,
      id,
      { from: input.expected, to: input.availability },
      tx,
    );
    return { id, availability: input.availability };
  });
}

/** Bounded observation, not a billing-grade or transactionally consistent provider total. */
export async function managementStorageUsage(sdk: SaplingSDK, ctx: ActorContext, prefix: string) {
  await sdk.access.requireService(ctx, 'console:storage-inventory:read');
  const startedAt = new Date().toISOString();
  let count = 0,
    bytes = 0,
    next: string | undefined;
  const cursors = new Set<string>();
  for (let n = 0; n < 4; n++) {
    const page = await sdk.storage.page(ctx, prefix, 50, next);
    for (const item of page.items) {
      if (
        !Number.isSafeInteger(item.size) ||
        item.size < 0 ||
        !Number.isSafeInteger(bytes + item.size)
      )
        return fail('Invalid storage size', 'PROVIDER_INVALID', 502);
      count++;
      bytes += item.size;
    }
    next = page.next;
    if (!next) break;
    if (cursors.has(next)) return fail('Invalid storage continuation', 'PROVIDER_INVALID', 502);
    cursors.add(next);
  }
  return {
    count,
    bytes,
    complete: !next,
    maxObjects: 200,
    startedAt,
    checkedAt: new Date().toISOString(),
  };
}

/** Bounded recent remediation history; canonical audit remains the durable audit trail. */
export async function managementFindingHistory(sdk: SaplingSDK, ctx: ActorContext, id: string) {
  await sdk.access.requireService(ctx, 'console:security-findings:read');
  text(id, 'finding id', 200);
  const row = await sdk.store.get<JsonRecord>(ctx.tenantId, 'vulnerabilities', id);
  if (!row) return fail('Finding not found', 'NOT_FOUND', 404);
  if (sdk.domains.hasPolicy('vulnerabilities'))
    await sdk.domains.authorizeRecord(ctx, 'vulnerabilities', 'read', row);
  else if (sdk.config.app.environment === 'production')
    return fail('Explicit domain policy required', 'FORBIDDEN', 403);
  const history = await sdk.store.get<{
    id: string;
    events: { from: string; to: string; actor: string; at: string }[];
    total: number;
  }>(ctx.tenantId, 'finding-transition-history', id);
  return { id, events: history?.events ?? [], truncated: (history?.total ?? 0) > 50 };
}

/** New commercial terms always receive a new plan ID; existing subscription references stay immutable. */
async function requirePlanManagement(sdk: SaplingSDK, ctx: ActorContext) {
  await sdk.access.requireService(ctx, 'console:plans:write');
  await sdk.access.requireService(ctx, 'capabilities:SAAS-034:create');
  await sdk.access.requireService(ctx, 'plans:write');
}
export async function managementPlanVersion(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: {
    id: unknown;
    expectedVersion: unknown;
    name: unknown;
    priceMinor: unknown;
    currency: unknown;
    features: unknown;
  },
) {
  await requirePlanManagement(sdk, ctx);
  const id = text(input.id, 'plan id', 200),
    expected = integer(input.expectedVersion, 'version', 1),
    name = text(input.name, 'plan name', 200),
    priceMinor = integer(input.priceMinor, 'price'),
    currency = text(input.currency, 'currency', 3);
  if (!/^[A-Z]{3}$/.test(currency) || !Array.isArray(input.features) || input.features.length > 100)
    return fail('Invalid plan terms');
  const features = [...new Set(input.features.map((value) => text(value, 'feature', 200)))];
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const old = await tx.get<JsonRecord>(ctx.tenantId, 'plans', id);
    if (!old) return fail('Plan not found', 'NOT_FOUND', 404);
    if (
      (old.version ?? 1) !== expected ||
      (old.availability ?? 'active') !== 'active' ||
      old.supersededBy
    )
      return fail('Plan changed or not active', 'CONFLICT', 409);
    const version = integer(expected + 1, 'new version', 2),
      nextId = randomUUID(),
      at = now();
    const next = {
      id: nextId,
      name,
      priceMinor,
      currency,
      features,
      version,
      previousPlanId: id,
      rootPlanId: old.rootPlanId ?? id,
      availability: 'active',
      createdAt: at,
    };
    await tx.put(ctx.tenantId, 'plans', next);
    await tx.put(ctx.tenantId, 'plans', {
      ...old,
      id,
      version: expected,
      availability: 'inactive',
      supersededBy: nextId,
      updatedAt: at,
    });
    await sdk.audit.record(
      ctx,
      'plans.version.created',
      'plans',
      nextId,
      { previousPlanId: id, version },
      tx,
    );
    return { id: nextId, previousPlanId: id, version, availability: 'active' };
  });
}
/** Canonical tenant-local dependency registry. SDK callers, not browser-supplied provider
 * evidence, own provider mappings. Binding an entitlement records a dependency, not a grant. */
export async function managementPlanMapping(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: {
    planId: unknown;
    kind: 'entitlement' | 'provider';
    reference: unknown;
    expectedRevision: unknown;
    active: boolean;
  },
) {
  await requirePlanManagement(sdk, ctx);
  if (input.kind !== 'entitlement' && input.kind !== 'provider')
    return fail('Invalid mapping kind');
  await sdk.access.requireService(
    ctx,
    input.kind === 'entitlement' ? 'billing:write' : 'plans:provider-mappings:write',
  );
  const planId = text(input.planId, 'plan id', 200),
    reference = text(input.reference, 'mapping reference', 200),
    expected = integer(input.expectedRevision, 'mapping revision');
  if (typeof input.active !== 'boolean' || !/^[a-zA-Z0-9_.:-]{1,200}$/.test(reference))
    return fail('Invalid mapping reference or state');
  const collection =
    input.kind === 'entitlement' ? 'plan-entitlement-mappings' : 'provider-plan-mappings';
  const id = hash(JSON.stringify([planId, reference]));
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const plan = await tx.get<JsonRecord>(ctx.tenantId, 'plans', planId);
    if (!plan) return fail('Plan not found', 'NOT_FOUND', 404);
    if (input.active && (plan.availability ?? 'active') !== 'active')
      return fail('Plan is not active', 'CONFLICT', 409);
    if (
      input.kind === 'entitlement' &&
      input.active &&
      (!Array.isArray(plan.features) || !plan.features.includes(reference))
    )
      return fail('Feature not in immutable plan terms');
    const old = await tx.get<JsonRecord>(ctx.tenantId, collection, id);
    if (
      (old?.revision ?? 0) !== expected ||
      (!old && !input.active) ||
      (old?.status === 'active') === input.active
    )
      return fail('Mapping changed or invalid transition', 'CONFLICT', 409);
    const revision = integer(expected + 1, 'mapping revision', 1);
    const record = {
      id,
      planId,
      reference,
      revision,
      status: input.active ? 'active' : 'archived',
      updatedAt: now(),
    };
    await tx.put(ctx.tenantId, collection, record);
    await sdk.audit.record(
      ctx,
      'plans.mapping.changed',
      'plans',
      planId,
      { kind: input.kind, mappingId: id, revision, status: record.status },
      tx,
    );
    return record;
  });
}

/** Local dependency snapshot and trusted external reference check; never delete old terms. */
export async function managementPlanArchive(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: { id: unknown; expectedVersion: unknown; apply: boolean },
) {
  await requirePlanManagement(sdk, ctx);
  const id = text(input.id, 'plan id', 200),
    expected = integer(input.expectedVersion, 'version', 1);
  if (typeof input.apply !== 'boolean') return fail('Invalid archive action');
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const row = await tx.get<JsonRecord>(ctx.tenantId, 'plans', id);
    if (!row) return fail('Plan not found', 'NOT_FOUND', 404);
    if ((row.version ?? 1) !== expected) return fail('Plan changed', 'CONFLICT', 409);
    const subscriptions = (await tx.list<JsonRecord>(ctx.tenantId, 'subscriptions')).filter(
      (x) => x.planId === id,
    );
    const activeSubscriptions = subscriptions.filter(
      (x) => !['cancelled', 'expired'].includes(String(x.status)),
    ).length;
    const subscriptionIds = new Set(subscriptions.map((x) => x.id));
    const activeSchedules = (await tx.list<JsonRecord>(ctx.tenantId, 'billing-schedules')).filter(
      (x) => subscriptionIds.has(x.subscriptionId) && x.status !== 'cancelled',
    ).length;
    const mappings = await Promise.all(
      ['plan-entitlement-mappings', 'provider-plan-mappings'].map((collection) =>
        tx.list<JsonRecord>(ctx.tenantId, collection),
      ),
    );
    const entitlementMappings = mappings[0].filter(
      (x) => x.planId === id && x.status !== 'archived',
    ).length;
    const providerMappings = mappings[1].filter(
      (x) => x.planId === id && x.status !== 'archived',
    ).length;
    const mappingCount = entitlementMappings + providerMappings;
    const provider = await providerPlanReferences(sdk, ctx, id, expected);
    const availability = String(row.availability ?? 'active');
    const canArchive =
      availability === 'inactive' &&
      activeSubscriptions === 0 &&
      activeSchedules === 0 &&
      mappingCount === 0 &&
      provider.externalReferences === 0;
    const result = {
      id,
      version: expected,
      availability,
      activeSubscriptions,
      activeSchedules,
      mappingCount,
      entitlementMappings,
      providerMappings,
      ...provider,
      canArchive,
    };
    if (!input.apply) return result;
    if (!canArchive) return fail('Plan archive preflight blocked', 'CONFLICT', 409);
    await tx.put(ctx.tenantId, 'plans', { ...row, id, availability: 'archived', updatedAt: now() });
    await sdk.audit.record(ctx, 'plans.archived', 'plans', id, { version: expected }, tx);
    return { ...result, availability: 'archived', canArchive: false };
  });
}
