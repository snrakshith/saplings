import { createHash, randomUUID } from 'node:crypto';

// Bounded recipient-specific collections; no cross-recipient scans or external delivery.
const capacity = 100;
function collection(recipient) {
  if (typeof recipient !== 'string' || !recipient.trim() || recipient.length > 200)
    throw new Error('Invalid notification recipient');
  return 'project-inbox:' + createHash('sha256').update(recipient).digest('hex');
}

export function createProjectInbox(store, { externalDelivery = false } = {}) {
  if (typeof store?.transaction !== 'function' || typeof store.page !== 'function')
    throw new Error('Transactional paginated inbox store required');
  return {
    notifications: {
      async send(message) {
        if (
          message.channel !== 'inapp' ||
          typeof message.body !== 'string' ||
          Buffer.byteLength(message.body) > 8192
        )
          throw new Error('Only bounded in-app notifications supported');
        const bucket = collection(message.to);
        const id = randomUUID();
        await store.transaction(message.tenantId, async (tx) => {
          const { items, next } = await tx.page(message.tenantId, bucket, capacity + 1);
          if (next || items.length > capacity) throw new Error('Inbox capacity invariant violated');
          if (items.some((item) => !Number.isSafeInteger(item.sequence) || item.sequence < 1))
            throw new Error('Invalid inbox sequence');
          // Allocate the insertion order under the tenant lock, even if clocks tie or drift.
          items.sort((a, b) => a.sequence - b.sequence);
          const sequence = (items.at(-1)?.sequence ?? 0) + 1;
          if (!Number.isSafeInteger(sequence)) throw new Error('Inbox sequence exhausted');
          if (items.length === capacity) await tx.delete(message.tenantId, bucket, items[0].id);
          await tx.put(message.tenantId, bucket, {
            id,
            body: message.body,
            sequence,
            createdAt: new Date().toISOString(),
          });
          if (externalDelivery) {
            const at = new Date().toISOString();
            await tx.put(message.tenantId, 'outbox', {
              id: 'project-notification:' + id,
              type: 'project.notification',
              payload: { recipient: message.to, body: message.body, notificationId: id },
              status: 'pending',
              createdAt: at,
              updatedAt: at,
            });
          }
        });
        return { id, status: 'sent' };
      },
    },
    async inboxForActor(actor) {
      const { items, next } = await store.page(
        actor.tenantId,
        collection(actor.actorId),
        capacity + 1,
      );
      if (next || items.length > capacity) throw new Error('Inbox capacity invariant violated');
      return items.sort((a, b) => b.sequence - a.sequence).map(({ id, body }) => ({ id, body }));
    },
  };
}
