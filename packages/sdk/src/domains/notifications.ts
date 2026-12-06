export { NotificationService } from '../integrations/integrations.js';

import type { ActorContext, Store } from '../types.js';
import { atomic, fail, hash, insert, requireActiveTenant, text } from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';

/** Canonical inbox writer. Trusted event consumers may supply a stable idempotency key. */
export async function sendInAppNotification(
  store: Store,
  ctx: ActorContext,
  input: { to: unknown; body: unknown; eventKey?: string },
) {
  const to = text(input.to, 'recipient');
  const body = text(input.body, 'message');
  if (input.eventKey === undefined)
    return insert(store, ctx, 'inapp-notifications', { to, body, read: false });
  const id = 'event:' + hash(text(input.eventKey, 'event key', 512));
  return atomic(store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const old = await tx.get<Row>(ctx.tenantId, 'inapp-notifications', id);
    if (old) {
      if (old.to !== to || old.body !== body)
        return fail('Notification event identity conflict', 'CONFLICT', 409);
      return old;
    }
    return insert(tx, ctx, 'inapp-notifications', { to, body, read: false }, id);
  });
}

export { NotificationGovernance } from './notification-governance.js';
