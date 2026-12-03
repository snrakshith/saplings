import { createHash, randomUUID } from 'node:crypto';

const fail = (status, message) => Object.assign(Error(message), { status });
const validId = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const collection = 'mock-push-devices';

/** Transaction-backed simulation; never accepts real device tokens or sends notifications. */
export function createMockPush(store) {
  if (!store?.transaction) throw Error('Transactional push store required');
  return {
    async execute(actor, input) {
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        !validId(input.deviceId) ||
        !['register', 'test', 'revoke'].includes(input.action) ||
        Object.keys(input).length !== (input.action === 'test' ? 3 : 2) ||
        (input.action === 'test' && !validId(input.operationId))
      )
        throw fail(400, 'Invalid mock push operation');
      const id = createHash('sha256')
        .update(JSON.stringify([actor.actorId, input.deviceId]))
        .digest('hex');
      return store.transaction(actor.tenantId, async (tx) => {
        const profile = await tx.get(actor.tenantId, 'tenant-profile', 'profile');
        if (profile && profile.status !== 'active') throw fail(403, 'Tenant inactive');
        const previous = await tx.get(actor.tenantId, collection, id);
        if (input.action === 'register') {
          if (!previous) {
            const existing = await tx.list(actor.tenantId, collection);
            if (existing.length >= 100) throw fail(429, 'Mock device capacity reached');
          }
          await tx.put(actor.tenantId, collection, {
            id,
            active: true,
            receipts: previous?.receipts ?? [],
          });
          return { simulated: true, status: 'registered' };
        }
        if (input.action === 'revoke') {
          if (previous)
            await tx.put(actor.tenantId, collection, { ...previous, active: false });
          return { simulated: true, status: 'revoked' };
        }
        if (!previous?.active) throw fail(404, 'Mock device not registered');
        const replay = previous.receipts.find((entry) => entry.operationId === input.operationId);
        if (replay) return replay.receipt;
        if (previous.receipts.length >= 20) throw fail(429, 'Mock message capacity reached');
        const receipt = { simulated: true, status: 'simulated_delivery', id: randomUUID() };
        await tx.put(actor.tenantId, collection, {
          ...previous,
          receipts: [...previous.receipts, { operationId: input.operationId, receipt }],
        });
        return receipt;
      });
    },
  };
}
