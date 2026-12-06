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

export type MockOutcome = 'success' | 'bounce' | 'timeout';
/** Transactional simulator only: no external network or recipient side effects. */
export class MockNotificationDelivery {
  constructor(private store: Store) {}
  async deliver(ctx: ActorContext, deliveryId: string, outcome: MockOutcome) {
    scope(ctx);
    text(deliveryId, 'delivery ID', 200);
    if (!['success', 'bounce', 'timeout'].includes(outcome)) return fail('Unknown mock outcome');
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await tx.get<Row>(ctx.tenantId, 'notification-mock-deliveries', deliveryId);
      if (old?.status === 'delivered' || old?.status === 'bounced') return old;
      const attempts = Number(old?.attempts ?? 0);
      if (attempts >= 5) return fail('Retry budget exhausted', 'CONFLICT', 409);
      const status =
        outcome === 'success'
          ? 'delivered'
          : outcome === 'bounce'
            ? 'bounced'
            : attempts === 4
              ? 'dead'
              : 'failed';
      const row = {
        id: deliveryId,
        status,
        attempts: attempts + 1,
        receipt: hash(JSON.stringify([ctx.tenantId, deliveryId])),
        updatedAt: now(),
        fixture: true,
      };
      await tx.put(ctx.tenantId, 'notification-mock-deliveries', row);
      if (status === 'delivered')
        await tx.put(ctx.tenantId, 'notification-mock-effects', {
          id: deliveryId,
          deliveredAt: now(),
        });
      if (status === 'dead' || status === 'bounced')
        await tx.put(ctx.tenantId, 'notification-mock-dead', row);
      return row;
    });
  }
  async inventory(ctx: ActorContext, dead: boolean, after?: string) {
    scope(ctx);
    if (!ctx.permissions?.includes('console:notification-deliveries:read') || ctx.impersonatorId)
      return fail('Delivery read permission required', 'FORBIDDEN', 403);
    return page(this.store, ctx, dead ? 'notification-mock-dead' : 'notification-mock-deliveries', {
      limit: 50,
      after,
    });
  }
  async detail(ctx: ActorContext, id: string) {
    scope(ctx);
    if (!ctx.permissions?.includes('console:notification-deliveries:read') || ctx.impersonatorId)
      return fail('Delivery read permission required', 'FORBIDDEN', 403);
    return read(this.store, ctx, 'notification-mock-deliveries', id);
  }
}
