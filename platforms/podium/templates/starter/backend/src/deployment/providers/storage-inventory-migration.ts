import { createHash, randomUUID } from 'node:crypto';
import type { ActorContext, Store } from '@saplings/sdk';
import { storageQuotaDigest } from './storage-policy.js';

const domains = ['all', 'documents', 'reports', 'attachments', 'exports'] as const;
type Domain = (typeof domains)[number];
type Limits = Record<Domain, { bytes: number; count: number }>;
type Scope = { projectId: string; tenantId: string; environment: string };
type NativeObject = {
  key: string;
  domain: string;
  version: string;
  bytes: number;
  contentType: string;
  sha256: string;
  legalHold: boolean;
  retainedUntil: number;
};
type Usage = {
  id: string;
  bytes: number;
  count: number;
  reservedBytes: number;
  reservedCount: number;
};
type Inventory = {
  schema: 'saplings-native-inventory-v1';
  scope: Scope;
  namespace: string;
  freezeId: string;
  quotaDigest: string;
  objects: NativeObject[];
  usage: Usage[];
  digest: string;
};
type Binding = { id: string; identity: string; quotaDigest?: string; createdAt: number };
type Target = {
  scope: Scope;
  namespace: string;
  endpoint: string;
  uploadOrigin: string;
  downloadOrigin: string;
  limits: Limits;
};
type ReadInventory = () => Inventory | Promise<Inventory>;
type LedgerObject = {
  id: string;
  key: string;
  domain: string;
  version: string;
  bytes: number;
  status: string;
  metadata: Record<string, unknown>;
  revision: number;
};
type Proposal = {
  tenantId: string;
  identity: string;
  nativeDigest: string;
  quotaDigest: string;
  ledgerDigest: string;
  requestedBy: string;
  expiresAt: number;
};
type Review = Proposal & { reviewDigest: string };
type StoredReview = {
  id: string;
  review: Review;
  status: 'pending' | 'applied';
  approvedBy?: string;
};
const reviews = 'storage-governed-inventory-reviews';
const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail = (message: string): never => {
  throw Error(message);
};
const natural = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
function authority(ctx: ActorContext, permission: string) {
  if (
    !ctx.tenantId ||
    ctx.tenantId.startsWith('__sapling_') ||
    !ctx.actorId ||
    ctx.impersonatorId ||
    !ctx.permissions?.includes(permission)
  )
    fail('Inventory migration authority required');
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
const ledgerHash = (v: unknown) => sha(canonical(v));
function targetIdentity(target: Target) {
  const endpoint = new URL(target.endpoint),
    upload = new URL(target.uploadOrigin),
    download = new URL(target.downloadOrigin);
  for (const [url, originOnly] of [
    [endpoint, false],
    [upload, true],
    [download, true],
  ] as const) {
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (originOnly && url.pathname !== '/')
    )
      fail('Invalid storage migration HTTPS binding');
  }
  return JSON.stringify([
    target.scope.projectId,
    target.scope.tenantId,
    target.scope.environment,
    endpoint.href,
    target.namespace,
    upload.origin,
    download.origin,
  ]);
}
function checkedInventory(raw: Inventory, target: Target, tenantId: string) {
  const quotaDigest = storageQuotaDigest(target.limits),
    scope = target.scope;
  if (
    !raw ||
    raw.schema !== 'saplings-native-inventory-v1' ||
    scope.tenantId !== tenantId ||
    raw.scope?.tenantId !== scope.tenantId ||
    raw.scope?.projectId !== scope.projectId ||
    raw.scope?.environment !== scope.environment ||
    raw.namespace !== target.namespace ||
    !raw.freezeId ||
    raw.quotaDigest !== quotaDigest ||
    !Array.isArray(raw.objects) ||
    raw.objects.length > 1000 ||
    !Array.isArray(raw.usage)
  )
    fail('Native inventory scope or policy mismatch');
  const objects = raw.objects.map((r) => {
    if (
      !r ||
      typeof r.key !== 'string' ||
      r.key.length > 512 ||
      !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(r.key) ||
      !r.key.includes('/') ||
      r.key.split('/').some((p) => !p || p === '.' || p === '..') ||
      r.domain !== r.key.split('/')[0] ||
      !domains.slice(1).includes(r.domain as Domain) ||
      typeof r.version !== 'string' ||
      !r.version ||
      r.version.length > 512 ||
      /[\x00-\x1f\x7f]/.test(r.version) ||
      !natural(r.bytes) ||
      r.bytes < 1 ||
      r.bytes > 10 * 1024 * 1024 ||
      !['application/pdf', 'application/json', 'text/plain', 'image/png', 'image/jpeg'].includes(
        r.contentType,
      ) ||
      typeof r.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(r.sha256) ||
      typeof r.legalHold !== 'boolean' ||
      !natural(r.retainedUntil)
    )
      fail('Invalid native inventory object');
    return {
      key: r.key,
      domain: r.domain,
      version: r.version,
      bytes: r.bytes,
      contentType: r.contentType,
      sha256: r.sha256,
      legalHold: r.legalHold,
      retainedUntil: r.retainedUntil,
    };
  });
  if (
    objects.some((r, i) => i > 0 && objects[i - 1]!.key >= r.key) ||
    new Set(objects.map((r) => r.version)).size !== objects.length
  )
    fail('Invalid native inventory order or duplicate version');
  const usage = domains.map((id) => {
    const rows = objects.filter((r) => id === 'all' || r.domain === id);
    const bytes = rows.reduce((n, r) => n + r.bytes, 0),
      count = rows.length;
    if (!natural(bytes) || bytes > target.limits[id].bytes || count > target.limits[id].count)
      fail('Native inventory exceeds approved quota');
    return { id, bytes, count, reservedBytes: 0, reservedCount: 0 };
  });
  if (ledgerHash(raw.usage) !== ledgerHash(usage)) fail('Native inventory accounting mismatch');
  const evidence = {
    schema: 'saplings-native-inventory-v1',
    scope: { projectId: scope.projectId, tenantId: scope.tenantId, environment: scope.environment },
    namespace: target.namespace,
    freezeId: raw.freezeId,
    quotaDigest,
    objects,
    usage,
  };
  // Native broker emits a fixed field order; accept only that reviewed digest.
  if (sha(evidence) !== raw.digest) fail('Native inventory digest mismatch');
  return { ...evidence, digest: raw.digest };
}
async function pageAll<T extends { id: string }>(tx: Store, tenant: string, collection: string) {
  if (!tx.page) return fail('Paged transactional store required');
  const rows: T[] = [];
  let after: string | undefined;
  for (let i = 0; i < 40; i++) {
    const page = await tx.page<T>(tenant, collection, 100, after);
    if (!Array.isArray(page.items) || page.items.length > 100) fail('Invalid migration page');
    for (const row of page.items) {
      if (!row || typeof row.id !== 'string' || !row.id || (after !== undefined && row.id <= after))
        fail('Invalid migration continuation');
      rows.push(row);
      after = row.id;
    }
    if (page.next === undefined) return rows;
    if (page.items.length !== 100 || page.next !== after) fail('Invalid migration continuation');
  }
  return fail('Historical ledger exceeds bounded migration scan');
}
async function ledger(
  tx: Store,
  tenant: string,
  identity: string,
  quotaDigest: string,
  inventory: ReturnType<typeof checkedInventory>,
) {
  const binding = await tx.get<Binding>(tenant, 'storage-governed-binding', 'binding');
  if (
    binding &&
    (binding.identity !== identity ||
      (binding.quotaDigest !== undefined && binding.quotaDigest !== quotaDigest))
  )
    fail('Existing storage binding changed');
  const objects = await pageAll<LedgerObject>(tx, tenant, 'storage-governed-objects');
  const uploads = await pageAll<{ id: string; status: string }>(
    tx,
    tenant,
    'storage-governed-uploads',
  );
  const deletes = await pageAll<{ id: string; status: string }>(
    tx,
    tenant,
    'storage-governed-deletes',
  );
  if (
    uploads.some((r) => !['complete', 'failed'].includes(r.status)) ||
    deletes.some((r) => !['complete', 'failed'].includes(r.status))
  )
    fail('Outstanding storage operations must settle before inventory migration');
  if (
    (await pageAll(tx, tenant, 'storage-governed-pending-uploads')).length ||
    (await pageAll(tx, tenant, 'storage-governed-pending-deletes')).length
  )
    fail('Pending recovery indexes must settle before inventory migration');
  const byKey = new Map(inventory.objects.map((r) => [r.key, r]));
  for (const row of objects) {
    const native = byKey.get(row.id);
    if (
      !native ||
      row.status !== 'ready' ||
      row.key !== row.id ||
      row.domain !== native.domain ||
      row.version !== native.version ||
      row.bytes !== native.bytes ||
      !natural(row.revision) ||
      row.revision < 1
    )
      fail(
        'Existing ledger object conflicts with native inventory; manual reconciliation required',
      );
  }
  const usage = await pageAll<Usage>(tx, tenant, 'storage-governed-usage');
  if (
    usage.some(
      (r) =>
        !domains.includes(r.id as Domain) ||
        ![r.bytes, r.count, r.reservedBytes, r.reservedCount].every(natural) ||
        r.reservedBytes !== 0 ||
        r.reservedCount !== 0,
    )
  )
    fail('Invalid or reserved historical usage');
  // Existing objects and operation history are never deleted or rewritten.
  return {
    binding,
    objects,
    usage,
    ledgerDigest: ledgerHash({ binding: binding ?? null, objects, usage, uploads, deletes }),
  };
}
function reviewHash(p: Proposal) {
  return ledgerHash({
    tenantId: p.tenantId,
    identity: p.identity,
    nativeDigest: p.nativeDigest,
    quotaDigest: p.quotaDigest,
    ledgerDigest: p.ledgerDigest,
    requestedBy: p.requestedBy,
    expiresAt: p.expiresAt,
  });
}

/** Trusted maintenance host only. Stop all application writers/workers and freeze the
 * native broker first. readInventory must read that same live frozen broker, not user input.
 * No distributed transaction is claimed: keep the provider frozen until apply succeeds. */
export async function reviewNativeInventoryMigration(
  store: Store,
  ctx: ActorContext,
  target: Target,
  readInventory: ReadInventory,
  now = Date.now(),
): Promise<Review> {
  authority(ctx, 'storage:inventory:propose');
  if (!store.transaction || !natural(now) || !natural(now + 300000))
    return fail('Transactional inventory migration required');
  const native = checkedInventory(await readInventory(), target, ctx.tenantId),
    identity = targetIdentity(target);
  return store.transaction(ctx.tenantId, async (tx) => {
    const old = await ledger(tx, ctx.tenantId, identity, native.quotaDigest, native);
    const proposal: Proposal = {
      tenantId: ctx.tenantId,
      identity,
      nativeDigest: native.digest,
      quotaDigest: native.quotaDigest,
      ledgerDigest: old.ledgerDigest,
      requestedBy: ctx.actorId,
      expiresAt: now + 300000,
    };
    const review = { ...proposal, reviewDigest: reviewHash(proposal) };
    if (await tx.get(ctx.tenantId, reviews, review.reviewDigest))
      return fail('Inventory review already exists');
    await tx.put(ctx.tenantId, reviews, { id: review.reviewDigest, review, status: 'pending' });
    return review;
  });
}
export async function applyNativeInventoryMigration(
  store: Store,
  ctx: ActorContext,
  target: Target,
  readInventory: ReadInventory,
  review: Review,
  expectedDigest: string,
  now = Date.now(),
) {
  authority(ctx, 'storage:inventory:approve');
  if (
    !store.transaction ||
    !natural(now) ||
    !review ||
    review.tenantId !== ctx.tenantId ||
    review.requestedBy === ctx.actorId ||
    !natural(review.expiresAt) ||
    review.expiresAt <= now ||
    review.expiresAt > now + 300000 ||
    review.reviewDigest !== expectedDigest ||
    reviewHash(review) !== expectedDigest
  )
    return fail('Exact independent inventory review required');
  const reviewed = structuredClone(review),
    native = checkedInventory(await readInventory(), target, ctx.tenantId),
    identity = targetIdentity(target);
  if (
    reviewed.identity !== identity ||
    reviewed.nativeDigest !== native.digest ||
    reviewed.quotaDigest !== native.quotaDigest
  )
    return fail('Frozen inventory changed; review again');
  return store.transaction(ctx.tenantId, async (tx) => {
    const saved = await tx.get<StoredReview>(ctx.tenantId, reviews, expectedDigest);
    if (
      !saved ||
      saved.status !== 'pending' ||
      saved.review.reviewDigest !== expectedDigest ||
      reviewHash(saved.review) !== expectedDigest
    )
      return fail('Persisted pending inventory review required');
    const old = await ledger(tx, ctx.tenantId, identity, native.quotaDigest, native);
    if (old.ledgerDigest !== reviewed.ledgerDigest)
      return fail('Historical ledger changed; review again');
    const existing = new Set(old.objects.map((r) => r.id));
    let imported = 0;
    for (const row of native.objects) {
      if (existing.has(row.key)) continue;
      await tx.put(ctx.tenantId, 'storage-governed-objects', {
        id: row.key,
        key: row.key,
        domain: row.domain,
        version: row.version,
        bytes: row.bytes,
        status: 'ready',
        metadata: {},
        revision: 1,
      });
      imported++;
    }
    for (const row of native.usage) await tx.put(ctx.tenantId, 'storage-governed-usage', row);
    await tx.put(ctx.tenantId, 'storage-governed-binding', {
      id: 'binding',
      identity,
      quotaDigest: native.quotaDigest,
      createdAt: old.binding?.createdAt ?? now,
    });
    await tx.put(ctx.tenantId, reviews, { ...saved, status: 'applied', approvedBy: ctx.actorId });
    await tx.put(ctx.tenantId, 'audit', {
      id: randomUUID(),
      tenantId: ctx.tenantId,
      actorId: ctx.actorId,
      action: 'storage.inventory.migrated',
      resourceType: 'governed-storage',
      resourceId: 'binding',
      at: new Date(now).toISOString(),
      reviewDigest: expectedDigest,
      nativeDigest: native.digest,
      imported,
      requestedBy: reviewed.requestedBy,
    });
    return { imported, nativeDigest: native.digest, quotaDigest: native.quotaDigest };
  });
}
