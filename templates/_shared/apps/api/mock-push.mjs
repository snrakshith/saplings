import { randomUUID } from 'node:crypto';

const fail = (status, message) => Object.assign(Error(message), { status });
const validId = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);

/** Process-local simulation. Never accepts real device tokens or sends external notifications. */
export function createMockPush() {
  const devices = new Map();
  return {
    execute(actor, input) {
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
      const key = JSON.stringify([actor.tenantId, actor.actorId, input.deviceId]);
      if (input.action === 'register') {
        if (!devices.has(key)) {
          if (devices.size >= 100) throw fail(429, 'Mock device capacity reached');
          devices.set(key, new Map());
        }
        return { simulated: true, status: 'registered' };
      }
      const messages = devices.get(key);
      if (input.action === 'revoke') {
        devices.delete(key);
        return { simulated: true, status: 'revoked' };
      }
      if (!messages) throw fail(404, 'Mock device not registered');
      if (messages.has(input.operationId)) return messages.get(input.operationId);
      if (messages.size >= 20) throw fail(429, 'Mock message capacity reached');
      const receipt = { simulated: true, status: 'simulated_delivery', id: randomUUID() };
      messages.set(input.operationId, receipt);
      return receipt;
    },
  };
}
