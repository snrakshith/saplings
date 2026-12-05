import { createHash, randomBytes } from 'node:crypto';
import {
  InMemoryStore,
  InMemoryStorage,
  commitVerifiedProviderCapture,
  createSapling,
} from '@saplings/sdk';
import { createFaultPlan, fixtureTenant } from './faults.mjs';

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Inject actual SDK provider contracts; no network access and no credentials from the host. */
export function createSdkFixture() {
  const faults = createFaultPlan();
  const storage = new InMemoryStorage();
  const orders = new Map();
  const refunds = new Map();
  const captures = new Map();
  const deliveries = [];
  const logs = [];
  const tokens = new Map();
  const blockedTenants = new Set();
  const store = new InMemoryStore();

  function reserve(records, kind, input, recover = false) {
    fixtureTenant(input.tenantId);
    const key = JSON.stringify([input.tenantId, input.idempotencyKey ?? input.reference]);
    const digest = hash(input);
    const old = records.get(key);
    if (old) {
      if (old.digest !== digest) throw Error('Fixture idempotency conflict');
      return { ...old.result };
    }
    if (recover) throw Error('Fixture operation not found');
    const result = {
      id: kind + '-' + hash([key, digest]).slice(0, 24),
      status: 'created',
      provider: 'custom',
    };
    records.set(key, { digest, result, input: structuredClone(input) });
    return { ...result };
  }

  const payments = {
    name: 'custom',
    async createOrder(input) {
      faults.checkpoint('payment.order', 'before');
      const result = reserve(orders, 'order', input);
      faults.checkpoint('payment.order', 'after');
      return result;
    },
    async recoverOrder(input) {
      return reserve(orders, 'order', input, true);
    },
    async refund(input) {
      faults.checkpoint('payment.refund', 'before');
      const result = reserve(refunds, 'refund', input);
      faults.checkpoint('payment.refund', 'after');
      return result;
    },
    async recoverRefund(input) {
      return reserve(refunds, 'refund', input, true);
    },
    async reconcilePayment(db, ctx, orderId, paymentId) {
      fixtureTenant(ctx.tenantId);
      faults.checkpoint('payment.reconcile', 'before');
      const proof = captures.get(JSON.stringify([ctx.tenantId, paymentId]));
      const order = await db.get(ctx.tenantId, 'payment-orders', orderId);
      if (
        !order ||
        !proof ||
        proof.orderId !== orderId ||
        proof.amountMinor !== order.amountMinor ||
        proof.currency !== order.currency
      )
        throw Error('Fixture capture mismatch');
      return commitVerifiedProviderCapture(db, ctx, 'custom', order, paymentId);
    },
  };
  const notifications = {
    async send(message) {
      fixtureTenant(message.tenantId);
      faults.checkpoint('notification.send', 'before');
      if (deliveries.length >= 1000) throw Error('Fixture delivery limit');
      const result = { id: 'delivery-' + (deliveries.length + 1), status: 'sent' };
      // Preserve receipt metadata only; no arbitrary payloads or real recipient addresses.
      deliveries.push({ tenantId: message.tenantId, channel: message.channel, ...result });
      faults.checkpoint('notification.send', 'after');
      return result;
    },
  };
  const authentication = {
    async verifyAccessToken(token) {
      faults.checkpoint('identity.verify', 'before');
      const principal = tokens.get(token);
      return principal && !blockedTenants.has(principal.tenantId)
        ? structuredClone(principal)
        : undefined;
    },
  };
  const telemetry = {
    log(event) {
      faults.checkpoint('telemetry.log', 'before');
      if (logs.length >= 1000) throw Error('Fixture telemetry limit');
      logs.push({ level: event.level, event: event.event, at: event.at });
    },
  };
  const storageProvider = {
    async put(tenant, key, bytes, metadata) {
      fixtureTenant(tenant);
      faults.checkpoint('storage.put', 'before');
      const result = await storage.put(tenant, key, bytes, metadata);
      faults.checkpoint('storage.put', 'after');
      return result;
    },
    async get(tenant, key, version) {
      fixtureTenant(tenant);
      faults.checkpoint('storage.get', 'before');
      return storage.get(tenant, key, version);
    },
    async list(tenant, prefix) {
      fixtureTenant(tenant);
      return storage.list(tenant, prefix);
    },
    async page(tenant, prefix, limit, after) {
      fixtureTenant(tenant);
      faults.checkpoint('storage.page', 'before');
      return storage.page(tenant, prefix, limit, after);
    },
    async delete(tenant, key) {
      fixtureTenant(tenant);
      faults.checkpoint('storage.delete', 'before');
      await storage.delete(tenant, key);
      faults.checkpoint('storage.delete', 'after');
    },
  };
  const providers = {
    store,
    payments,
    notifications,
    authentication,
    telemetry,
    storage: storageProvider,
  };
  const sdk = createSapling({
    app: { id: 'console-fixture', environment: 'test' },
    providers,
    payments: { provider: 'custom' },
  });
  return {
    mode: 'mock',
    sdk,
    providers,
    faults,
    context(tenantId = 'fixture-alpha', actorId = 'fixture-operator', permissions = []) {
      return { tenantId: fixtureTenant(tenantId), actorId, permissions: [...permissions] };
    },
    issueToken(principal) {
      fixtureTenant(principal.tenantId);
      if (blockedTenants.has(principal.tenantId)) throw Error('Fixture tenant suspended');
      const token = randomBytes(32).toString('base64url');
      tokens.set(token, structuredClone(principal));
      return token;
    },
    blockTenant(tenantId) {
      blockedTenants.add(fixtureTenant(tenantId));
      for (const [token, principal] of tokens)
        if (principal.tenantId === tenantId) tokens.delete(token);
    },
    unblockTenant(tenantId) {
      blockedTenants.delete(fixtureTenant(tenantId));
    },
    revokeToken(token) {
      tokens.delete(token);
    },
    capture(tenantId, orderId) {
      fixtureTenant(tenantId);
      const record = [...orders.values()].find(
        (row) => row.input.tenantId === tenantId && row.result.id === orderId,
      );
      if (!record) throw Error('Fixture order not found');
      const paymentId = 'capture-' + hash([tenantId, orderId]).slice(0, 24);
      captures.set(JSON.stringify([tenantId, paymentId]), {
        orderId,
        amountMinor: record.input.amountMinor,
        currency: record.input.currency,
      });
      return paymentId;
    },
    receipts(tenantId) {
      return structuredClone(deliveries.filter((row) => row.tenantId === fixtureTenant(tenantId)));
    },
    telemetryEvents() {
      return structuredClone(logs);
    },
    close() {
      return sdk.lifecycle.close();
    },
  };
}
