import type { ActorContext, Store } from '../types.js';
import {
  atomic,
  fail,
  hash,
  now,
  page,
  read,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';

/** Host must deduplicate this key durably, including ambiguous timeout outcomes. */
export type NotificationRetryDriver = (
  input: {
    tenantId: string;
    originalProviderId: string;
    channel: string;
    idempotencyKey: string;
  },
  signal: AbortSignal,
) => Promise<{ id: string; status: 'queued' | 'sent' }>;

export const retryJobKey = (id: string) => 'notification-retry:' + hash(id);

export class NotificationRetry {
  constructor(
    private store: Store,
    private driver?: NotificationRetryDriver,
  ) {}
  async eligible(ctx: ActorContext, id: string) {
    scope(ctx);
    if (ctx.impersonatorId) return fail('Impersonated retry denied', 'FORBIDDEN', 403);
    await requireActiveTenant(this.store, ctx.tenantId);
    const row = await read(this.store, ctx, 'notification-deliveries', id);
    if (row.status !== 'failed' && row.retryStatus !== 'accepted')
      return fail('Only failed deliveries can be retried', 'CONFLICT', 409);
    return row;
  }
  async execute(ctx: ActorContext, id: string, signal: AbortSignal) {
    scope(ctx);
    if (!this.driver) return fail('Idempotent retry driver required', 'CONFIG_REQUIRED', 503);
    const key = retryJobKey(id);
    const row = await atomic<Row>(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await read(tx, ctx, 'notification-deliveries', id);
      if (old.retryStatus === 'accepted' || old.status === 'delivered') return old;
      if (old.status !== 'failed') return fail('Delivery no longer retryable', 'CONFLICT', 409);
      const channel = text(old.channel, 'channel');
      const subjectId = text(old.subjectId, 'subject ID');
      const pref = await tx.get<Row>(
        ctx.tenantId,
        'notification-preferences',
        hash(subjectId + ':' + channel),
      );
      if (pref?.enabled === false) return fail('Recipient opted out', 'FORBIDDEN', 403);
      const attempts = Number(old.retryAttempts ?? 0) + 1;
      const next: Row = {
        ...old,
        retryStatus: 'pending',
        retryAttempts: attempts,
        retryUpdatedAt: now(),
      };
      await tx.put(ctx.tenantId, 'notification-deliveries', next);
      return next;
    });
    if (row.retryStatus === 'accepted' || row.status === 'delivered') return { duplicate: true };
    const originalProviderId = text(row.providerId, 'provider ID', 200);
    let result: Awaited<ReturnType<NotificationRetryDriver>>;
    try {
      result = await this.driver(
        {
          tenantId: ctx.tenantId,
          originalProviderId,
          channel: text(row.channel),
          idempotencyKey: hash(JSON.stringify([ctx.tenantId, key])),
        },
        signal,
      );
      text(result.id, 'provider ID', 200);
      if (!['queued', 'sent'].includes(result.status)) return fail('Invalid retry receipt');
    } catch (error) {
      await atomic(this.store, ctx.tenantId, async (tx) => {
        const current = await read(tx, ctx, 'notification-deliveries', id);
        if (current.retryStatus !== 'accepted' && current.retryAttempts === row.retryAttempts)
          await tx.put(ctx.tenantId, 'notification-deliveries', {
            ...current,
            retryStatus: 'pending-reconciliation',
            retryUpdatedAt: now(),
          });
      });
      throw error;
    }
    return atomic(this.store, ctx.tenantId, async (tx) => {
      const current = await read(tx, ctx, 'notification-deliveries', id);
      if (current.retryStatus === 'accepted') {
        if (current.retryProviderId !== result.id)
          return fail('Conflicting retry receipt', 'CONFLICT', 409);
        return { duplicate: true };
      }
      await tx.put(ctx.tenantId, 'notification-deliveries', {
        ...current,
        originalProviderId,
        providerId: result.id,
        retryProviderId: result.id,
        retryStatus: 'accepted',
        status: current.status === 'delivered' ? 'delivered' : result.status,
        retryUpdatedAt: now(),
      });
      return { accepted: true };
    });
  }
  async detail(ctx: ActorContext, id: string) {
    this.authorize(ctx);
    const row = await read(this.store, ctx, 'notification-deliveries', id);
    const job = await this.store.get<Row>(ctx.tenantId, 'durable-jobs', retryJobKey(id));
    return {
      id: row.id,
      channel: row.channel,
      status: row.status,
      createdAt: row.createdAt,
      receipt: typeof row.providerId === 'string' ? hash(row.providerId).slice(0, 16) : null,
      retryStatus: row.retryStatus ?? null,
      retryAttempts: row.retryAttempts ?? 0,
      retryUpdatedAt: row.retryUpdatedAt ?? null,
      jobStatus: job?.status ?? null,
      jobAttempts: job?.attempts ?? 0,
      nextAttemptAt: job?.dueAt ?? null,
    };
  }
  async dead(ctx: ActorContext, after?: string) {
    this.authorize(ctx);
    const result = await page(this.store, ctx, 'durable-jobs', { limit: 50, after });
    return {
      next: result.next,
      items: result.items
        .filter((row) => row.type === 'notification.retry' && row.status === 'dead')
        .map((row) => ({
          id: row.id,
          status: row.status,
          attempts: row.attempts,
          updatedAt: row.updatedAt,
        })),
    };
  }
  private authorize(ctx: ActorContext) {
    scope(ctx);
    if (ctx.impersonatorId || !ctx.permissions?.includes('console:notification-deliveries:read'))
      return fail('Delivery permission required', 'FORBIDDEN', 403);
  }
}
