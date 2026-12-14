import { createHash, randomUUID } from 'node:crypto';
import type { ActorContext, Store } from '@saplings/sdk';
import { assertStoragePolicy, storageQuotaDigest } from './storage-policy.js';

const domains = ['all', 'documents', 'reports', 'attachments', 'exports'] as const;
type Domain = (typeof domains)[number];
type Limits = Record<Domain, { bytes: number; count: number }>;
type Usage = {
  id: string;
  bytes: number;
  count: number;
  reservedBytes: number;
  reservedCount: number;
};
type Binding = { id: string; identity: string; quotaDigest?: string; createdAt: number };
type Proposal = {
  tenantId: string;
  identity: string;
  fromDigest: string;
  toDigest: string;
  usage: Usage[];
  requestedBy: string;
  expiresAt: number;
};
type Review = Proposal & { reviewDigest: string };
const reviewCollection = 'storage-governed-quota-reviews';
type StoredReview = {
  id: string;
  review: Review;
  status: 'pending' | 'applied';
  approvedBy?: string;
  appliedAt?: number;
};
const digest = (value: Proposal) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        tenantId: value.tenantId,
        identity: value.identity,
        fromDigest: value.fromDigest,
        toDigest: value.toDigest,
        usage: value.usage.map((r) => ({
          id: r.id,
          bytes: r.bytes,
          count: r.count,
          reservedBytes: r.reservedBytes,
          reservedCount: r.reservedCount,
        })),
        requestedBy: value.requestedBy,
        expiresAt: value.expiresAt,
      }),
    )
    .digest('hex');
const fail = (message: string): never => {
  throw Error(message);
};
const natural = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
function authority(ctx: ActorContext, permission: string) {
  if (
    !ctx.tenantId ||
    ctx.tenantId.startsWith('__sapling_') ||
    !ctx.actorId ||
    ctx.impersonatorId ||
    !ctx.permissions?.includes(permission)
  )
    fail('Quota migration authority required');
}
function canonicalLimits(input: Limits): Limits {
  storageQuotaDigest(input);
  return Object.fromEntries(
    domains.map((d) => [d, { bytes: input[d].bytes, count: input[d].count }]),
  ) as Limits;
}
async function reviewedUsage(tx: Store, tenantId: string, limits: Limits): Promise<Usage[]> {
  const rows: Usage[] = [];
  for (const id of domains) {
    const stored = await tx.get<Usage>(tenantId, 'storage-governed-usage', id);
    const row = stored ?? { id, bytes: 0, count: 0, reservedBytes: 0, reservedCount: 0 };
    if (
      row.id !== id ||
      ![row.bytes, row.count, row.reservedBytes, row.reservedCount].every(natural)
    )
      fail('Invalid quota ledger');
    if (row.reservedBytes !== 0 || row.reservedCount !== 0)
      fail('Outstanding reservations must settle before quota migration');
    if (row.bytes > limits[id].bytes || row.count > limits[id].count)
      fail('Proposed quota below committed usage');
    rows.push({ id, bytes: row.bytes, count: row.count, reservedBytes: 0, reservedCount: 0 });
  }
  const aggregate = rows[0]!,
    parts = rows.slice(1);
  const bytes = parts.reduce((n, r) => n + r.bytes, 0),
    count = parts.reduce((n, r) => n + r.count, 0);
  if (!natural(bytes) || !natural(count) || bytes !== aggregate.bytes || count !== aggregate.count)
    fail('Quota ledger aggregate mismatch');
  return rows;
}
async function assertNoUncertainDeletes(tx: Store, tenantId: string) {
  if (!tx.page) fail('Paged transactional store required');
  let after: string | undefined;
  // Deliberately bounded: large historical ledgers require an offline inventory
  // reconciliation rather than holding an unbounded tenant transaction.
  for (let pageNumber = 0; pageNumber < 40; pageNumber++) {
    const page = await tx.page!<{ id: string; status: string }>(
      tenantId,
      'storage-governed-deletes',
      100,
      after,
    );
    if (!Array.isArray(page.items) || page.items.length > 100) fail('Invalid deletion ledger page');
    const seen = new Set<string>();
    for (const row of page.items) {
      if (
        !row ||
        typeof row.id !== 'string' ||
        !row.id ||
        row.id === after ||
        seen.has(row.id) ||
        typeof row.status !== 'string'
      )
        fail('Invalid deletion ledger row');
      seen.add(row.id);
      if (row.status === 'executing' || row.status === 'reconciling')
        fail('Uncertain deletions must settle before quota migration');
    }
    if (page.next === undefined) return;
    if (
      page.items.length !== 100 ||
      page.next !== page.items[page.items.length - 1]?.id ||
      page.next === after
    )
      fail('Invalid deletion ledger continuation');
    after = page.next;
  }
  fail('Deletion ledger exceeds migration scan bound; offline reconciliation required');
}
async function snapshot(
  tx: Store,
  ctx: ActorContext,
  identity: string,
  fromDigest: string,
  next: Limits,
) {
  const binding = await tx.get<Binding>(ctx.tenantId, 'storage-governed-binding', 'binding');
  assertStoragePolicy(binding, identity, fromDigest);
  await assertNoUncertainDeletes(tx, ctx.tenantId);
  return { binding: binding!, usage: await reviewedUsage(tx, ctx.tenantId, next) };
}
/** Trusted host-only maintenance operation. Stop writers and recovery workers, reconcile
 * the exclusive native namespace against the ledger, and retain the old config until
 * this exact review is applied. Does not import historical objects or infer provider evidence. */
export async function reviewStorageQuotaMigration(
  store: Store,
  ctx: ActorContext,
  identity: string,
  current: Limits,
  next: Limits,
  now = Date.now(),
): Promise<Review> {
  authority(ctx, 'storage:quota:propose');
  if (!store.transaction || !natural(now) || !natural(now + 300000))
    return fail('Transactional quota migration required');
  const fromDigest = storageQuotaDigest(canonicalLimits(current)),
    toDigest = storageQuotaDigest(canonicalLimits(next));
  if (fromDigest === toDigest) return fail('Quota policy unchanged');
  const nextPolicy = canonicalLimits(next);
  return store.transaction(ctx.tenantId, async (tx) => {
    const { usage } = await snapshot(tx, ctx, identity, fromDigest, nextPolicy);
    const proposal: Proposal = {
      tenantId: ctx.tenantId,
      identity,
      fromDigest,
      toDigest,
      usage,
      requestedBy: ctx.actorId,
      expiresAt: now + 300000,
    };
    const review = { ...proposal, reviewDigest: digest(proposal) };
    const existing = await tx.get<StoredReview>(
      ctx.tenantId,
      reviewCollection,
      review.reviewDigest,
    );
    if (existing) return fail('Quota review already exists; use the original review');
    await tx.put(ctx.tenantId, reviewCollection, {
      id: review.reviewDigest,
      review,
      status: 'pending',
    });
    return review;
  });
}
/** Independent approval and compare-and-swap in the same tenant transaction. Old
 * replicas fail their existing quotaDigest fence; restart with the reviewed limits.
 * No counter or object is modified. Missing legacy policy digests are not migrated. */
export async function applyStorageQuotaMigration(
  store: Store,
  ctx: ActorContext,
  review: Review,
  expectedReviewDigest: string,
  next: Limits,
  now = Date.now(),
) {
  authority(ctx, 'storage:quota:approve');
  if (!store.transaction || !natural(now)) return fail('Transactional quota migration required');
  const nextPolicy = canonicalLimits(next),
    toDigest = storageQuotaDigest(nextPolicy);
  const { reviewDigest, ...proposal } = review;
  if (
    proposal.tenantId !== ctx.tenantId ||
    proposal.requestedBy === ctx.actorId ||
    !proposal.requestedBy ||
    !natural(proposal.expiresAt) ||
    proposal.expiresAt <= now ||
    proposal.expiresAt > now + 300000 ||
    proposal.toDigest !== toDigest ||
    proposal.fromDigest === toDigest ||
    reviewDigest !== expectedReviewDigest ||
    digest(proposal) !== reviewDigest
  )
    return fail('Exact independent quota review required');
  // Copy the reviewed input before the asynchronous transaction.
  const reviewed = JSON.parse(JSON.stringify(proposal)) as Proposal;
  return store.transaction(ctx.tenantId, async (tx) => {
    const stored = await tx.get<StoredReview>(ctx.tenantId, reviewCollection, reviewDigest);
    if (
      !stored ||
      stored.id !== reviewDigest ||
      stored.status !== 'pending' ||
      stored.review.reviewDigest !== reviewDigest ||
      digest(stored.review) !== reviewDigest
    )
      return fail('Persisted pending quota review required');
    const { binding, usage } = await snapshot(
      tx,
      ctx,
      reviewed.identity,
      reviewed.fromDigest,
      nextPolicy,
    );
    if (digest({ ...reviewed, usage }) !== reviewDigest)
      return fail('Usage changed; new quota review required');
    await tx.put(ctx.tenantId, 'storage-governed-binding', { ...binding, quotaDigest: toDigest });
    await tx.put(ctx.tenantId, reviewCollection, {
      ...stored,
      status: 'applied',
      approvedBy: ctx.actorId,
      appliedAt: now,
    });
    await tx.put(ctx.tenantId, 'audit', {
      id: randomUUID(),
      tenantId: ctx.tenantId,
      actorId: ctx.actorId,
      action: 'storage.quota.migrated',
      resourceType: 'governed-storage',
      resourceId: 'binding',
      at: new Date(now).toISOString(),
      reviewDigest,
      fromDigest: reviewed.fromDigest,
      toDigest,
      requestedBy: reviewed.requestedBy,
    });
    return { quotaDigest: toDigest, reviewDigest };
  });
}
