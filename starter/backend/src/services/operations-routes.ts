import { Router, type Request } from 'express';
import type { ActorContext, SaplingSDK } from '@saplings/sdk';
import { body, RequestError, type createServiceAuth } from './auth.js';
import type { starterScope } from './runtime.js';
import { setup } from '../config/sapling.js';

type Scope = Omit<typeof starterScope, 'environment'> & { environment: string };
type Row = Record<string, unknown>;
const scalar = (value: unknown) =>
  typeof value === 'string'
    ? value.slice(0, 512)
    : typeof value === 'number' || typeof value === 'boolean'
      ? value
      : null;

const views = {
  jobs: {
    collection: 'durable-jobs',
    fields: ['id', 'type', 'status', 'attempts', 'maxAttempts', 'dueAt', 'createdAt'],
  },
  outbox: { collection: 'outbox', fields: ['id', 'status', 'createdAt', 'updatedAt'] },
  notifications: {
    collection: 'delivery-receipts',
    fields: ['id', 'provider', 'state', 'occurredAt'],
  },
  subscriptions: {
    collection: 'subscriptions',
    fields: ['id', 'planId', 'status', 'createdAt', 'trialEndsAt'],
  },
  payments: {
    collection: 'payment-orders',
    fields: ['id', 'status', 'provider', 'amountMinor', 'currency'],
  },
  audit: { collection: 'audit', fields: ['id', 'at', 'action', 'resourceType'] },
  plans: { collection: 'plans', fields: ['id', 'name', 'priceMinor', 'currency', 'createdAt'] },
} as const;

export function operationRoutes(
  sdk: () => Promise<SaplingSDK>,
  auth: ReturnType<typeof createServiceAuth>,
  scope: Scope,
): Router {
  const router = Router();
  const prefix = '/api/services/operations';
  async function actor(req: Request, permission: string): Promise<ActorContext> {
    // Console operations are bearer-only and must address this exact application.
    if (!req.get('authorization')) throw new RequestError('Operator token required.', 401);
    if (
      req.get('origin') ||
      req.get('x-saplings-project') !== scope.projectId ||
      req.get('x-saplings-tenant') !== scope.tenantId
    )
      throw new RequestError('Target scope does not match the application.', 403);
    const environment = req.get('x-saplings-environment');
    if (environment && environment !== scope.environment)
      throw new RequestError('Target environment does not match the application.', 403);
    const user = await auth.identity(req, true);
    if (!user || user.tenantId !== scope.tenantId || !user.permissions.includes(permission))
      throw new RequestError('Operation permission required.', 403);
    return { tenantId: user.tenantId, actorId: user.userId, permissions: user.permissions };
  }

  // A closed set of projections; no caller-supplied collection or arbitrary SDK execution.
  for (const [name, view] of Object.entries(views)) {
    router.get(prefix + '/' + name, async (req, res) => {
      const ctx = await actor(req, 'console:' + name + ':read');
      const { store } = await sdk();
      const after = req.query.before;
      if (after !== undefined && (typeof after !== 'string' || !after || after.length > 512))
        throw new RequestError('Invalid page cursor.');
      if (!store.page) throw new RequestError('Cursor pagination unavailable.', 503);
      const page = await store.page<Row>(ctx.tenantId, view.collection, 50, after);
      res.json({
        environment: scope.environment,
        columns: view.fields,
        items: page.items.map((row) =>
          Object.fromEntries(view.fields.map((key) => [key, scalar(row[key])])),
        ),
        next: page.next,
      });
    });
  }

  router.get(prefix + '/health', async (req, res) => {
    await actor(req, 'console:health:read');
    const service = await sdk();
    const health = service.health();
    const readiness = await service.readiness();
    res.json({
      environment: scope.environment,
      health,
      readiness,
      providers: {
        notifications: Boolean(service.config.providers?.notifications),
        payments: Boolean(service.config.providers?.payments),
        storage: Boolean(service.config.providers?.storage),
      },
    });
  });

  router.get(prefix + '/billing', async (req, res) => {
    const ctx = await actor(req, 'billing:read');
    const service = await sdk();
    res.json({
      environment: scope.environment,
      ...(await service.billing.getUsage(ctx, setup.billing.metric)),
    });
  });
  router.post(prefix + '/billing', async (req, res) => {
    const ctx = await actor(req, 'billing:write');
    const input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.limit !== 'number' ||
      !Number.isSafeInteger(input.limit) ||
      input.limit < 0
    )
      throw new RequestError('Enter a nonnegative integer quota.');
    const service = await sdk();
    await service.billing.setQuota(ctx, setup.billing.metric, input.limit);
    res.json({
      environment: scope.environment,
      ...(await service.billing.getUsage(ctx, setup.billing.metric)),
    });
  });

  router.get(prefix + '/governance', async (req, res) => {
    const ctx = await actor(req, 'console:governance:read');
    const service = await sdk();
    const hold = await service.store.get<Row>(ctx.tenantId, 'legal-holds', 'current');
    res.json({
      environment: scope.environment,
      active: hold?.active === true,
      revision: typeof hold?.revision === 'number' ? hold.revision : null,
      policies: Object.entries(service.config.services?.retentionPolicies ?? {}).map(
        ([collection, rule]) => ({ collection, days: rule.days }),
      ),
    });
  });
  router.post(prefix + '/governance', async (req, res) => {
    const input = body(req);
    if (
      input.action === 'hold' &&
      Object.keys(input).length === 2 &&
      typeof input.reason === 'string' &&
      input.reason.trim() &&
      input.reason.length <= 500
    ) {
      const ctx = await actor(req, 'governance:hold');
      const row = await (await sdk()).governance.setHold(ctx, input.reason);
      res.json({ active: row.active === true, revision: row.revision });
    } else if (
      input.action === 'release' &&
      Object.keys(input).length === 2 &&
      typeof input.revision === 'number' &&
      Number.isSafeInteger(input.revision) &&
      input.revision > 0
    ) {
      const ctx = await actor(req, 'governance:release');
      const row = await (await sdk()).governance.releaseHold(ctx, input.revision);
      res.json({ active: row.active === true, revision: input.revision });
    } else {
      throw new RequestError('Invalid governance action.');
    }
  });
  return router;
}
