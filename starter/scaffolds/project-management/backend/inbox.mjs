import { createHash, randomUUID } from 'node:crypto';

// Bounded recipient-specific collections; no cross-recipient scans or external delivery.
const capacity = 100;
function collection(recipient) {
  if (typeof recipient !== 'string' || !recipient.trim() || recipient.length > 200)
    throw new Error('Invalid notification recipient');
  return 'project-inbox:' + createHash('sha256').update(recipient).digest('hex');
}

export function createProjectInbox(store) {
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
          if (items.length === capacity) {
            const oldest = items.sort(
              (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
            )[0];
            await tx.delete(message.tenantId, bucket, oldest.id);
          }
          await tx.put(message.tenantId, bucket, {
            id,
            body: message.body,
            createdAt: new Date().toISOString(),
          });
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
      return items
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
        .map(({ id, body }) => ({ id, body }));
    },
  };
}
