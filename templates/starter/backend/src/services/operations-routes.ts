import {
  storageGovernanceRoutes,
  type GovernedStorageFactory,
} from './storage-governance-routes.js';
import { createHash } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import type { RateState } from '@saplings/security';
import { serviceRateLimit } from './service-rate-limit.js';
import {
  NotificationRetry,
  retryJobKey,
  NotificationGovernance,
  WebhookEndpointRegistry,
  MockNotificationDelivery,
  isManagementInventory,
  managementInventory,
  managementFindingTransition,
  managementFindingHistory,
  managementStorageInventory,
  managementStorageUsage,
  managementCommerceAvailability,
  managementPlanVersion,
  managementPlanArchive,
  managementStorageDomains,
  managementSupportTickets,
  supportTicketDetail,
  addSupportComment,
  requestSupportEscalation,
  type ActorContext,
  type SaplingSDK,
} from '@saplings/sdk';
import { body, RequestError, type createServiceAuth } from './auth.js';
import type { starterScope } from './runtime.js';
import type { consoleAI } from './console-ai.js';
import { objectPrefix } from '../deployment/providers/runtime.js';
import { providerDiagnostics } from './provider-diagnostics.js';
import { integrationBindings } from './integration-bindings.js';
import { reportDeliveryState, workflowRegistry } from './workflow-report-governance.js';

import { registerAdditionalOperationRoutes } from './additional-operation-routes.js';
import { runtimeOnboarding } from './onboarding-runtime.js';

type Scope = Omit<typeof starterScope, 'environment'> & { environment: string };
type Row = Record<string, unknown>;
const scalar = (value: unknown) =>
  typeof value === 'string'
    ? value.slice(0, 512)
    : typeof value === 'number' || typeof value === 'boolean'
      ? value
      : null;

const views = {
  usage: { collection: 'usage', fields: ['id', 'quantity', 'period', 'updatedAt'] },
  quotas: { collection: 'quotas', fields: ['id', 'limit', 'period', 'updatedAt', 'revision'] },
  entitlements: { collection: 'entitlements', fields: ['id', 'enabled', 'expiresAt', 'revision'] },
  'ai-reservations': {
    collection: 'console-ai-requests',
    fields: [
      'id',
      'period',
      'tokens',
      'status',
      'actual',
      'requestedBy',
      'createdAt',
      'settledAt',
      'reconciledBy',
    ],
  },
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
  plans: {
    collection: 'plans',
    fields: [
      'id',
      'name',
      'priceMinor',
      'currency',
      'createdAt',
      'availability',
      'version',
      'previousPlanId',
      'supersededBy',
    ],
  },
  'billing-schedules': {
    collection: 'billing-schedules',
    fields: [
      'id',
      'subscriptionId',
      'currency',
      'amountMinor',
      'intervalDays',
      'nextDueAt',
      'status',
    ],
  },
  'billing-attempts': {
    collection: 'billing-attempts',
    fields: ['id', 'invoiceId', 'attempt', 'status', 'nextAttemptAt'],
  },
  invoices: {
    collection: 'invoices',
    fields: ['id', 'status', 'currency', 'subtotalMinor', 'taxMinor', 'totalMinor', 'createdAt'],
  },
  reports: {
    collection: 'starter-reports',
    fields: ['id', 'completedAt', 'visits'],
  },
  'retention-requests': {
    collection: 'retention-requests',
    fields: [
      'id',
      'collection',
      'count',
      'status',
      'requestedBy',
      'createdAt',
      'expiresAt',
      'decidedAt',
      'deleted',
    ],
  },
  'retention-evidence': {
    collection: 'retention-evidence',
    fields: ['id', 'collection', 'recordHash', 'deletedAt'],
  },
  approvals: {
    collection: 'approvals',
    fields: ['id', 'resourceId', 'status', 'createdAt', 'decidedAt'],
  },
  'approval-history': {
    collection: 'approval-history',
    fields: ['id', 'approvalId', 'decision', 'createdAt'],
  },
} as const;

export function operationRoutes(
  sdk: () => Promise<SaplingSDK>,
  auth: ReturnType<typeof createServiceAuth>,
  scope: Scope,
  checks?: Readonly<Record<string, () => Promise<void>>>,
  processMetrics?: () => Record<string, number>,
  ai?: ReturnType<typeof consoleAI>,
  governedStorage?: GovernedStorageFactory,
  rateState?: RateState,
): Router {
  const router = Router();
  // Local burst protection precedes the authoritative distributed per-operation limit.
  const notificationBurstLimiter = new RateLimiterMemory({ points: 120, duration: 60 });
  const notificationBurstLimit: RequestHandler = async (req, res, next) => {
    if (!req.ip) throw new RequestError('Request address unavailable.', 503);
    try {
      await notificationBurstLimiter.consume(req.ip);
    } catch {
      res.set('Retry-After', '60');
      throw new RequestError('Too many requests. Try again shortly.', 429);
    }
    next();
  };
  const prefix = '/api/services/operations';
  const diagnose = providerDiagnostics(checks);
  const adapterBindings = integrationBindings(
    process.env.SAPLINGS_STARTER_ADAPTER_BINDINGS
      ? JSON.parse(process.env.SAPLINGS_STARTER_ADAPTER_BINDINGS)
      : [],
  );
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

  router.post(prefix + '/onboarding', async (req, res) => {
    if (req.get('x-saplings-environment') !== scope.environment)
      throw new RequestError('Explicit onboarding environment required.', 403);
    const input = body(req);
    const ctx = await actor(req, 'console:onboarding:read');
    if (input.action === 'apply' || input.action === 'rollback' || input.action === 'provision')
      await actor(req, 'console:onboarding:write');
    res
      .set('Cache-Control', 'private, no-store')
      .json(await runtimeOnboarding(await sdk(), ctx, scope, input));
  });

  router.use(storageGovernanceRoutes(actor, governedStorage ?? (async () => undefined)));

  const machineScopes = ['billing:read', 'billing:meter'];
  async function machineActor(req: Request) {
    const ctx = await actor(req, 'machine-api:admin');
    return { ...ctx, permissions: ['apikeys:read', 'apikeys:write', ...machineScopes] };
  }
  router.get(prefix + '/machine-credentials', async (req, res) => {
    const ctx = await machineActor(req),
      app = await sdk();
    const accounts = await app.identity.listServiceAccounts(ctx),
      keys = await app.identity.listKeys(ctx);
    res.set('Cache-Control', 'no-store').json({
      accounts: accounts.slice(0, 200),
      keys: keys.slice(0, 200),
      truncated: accounts.length > 200 || keys.length > 200,
      scopes: machineScopes,
    });
  });
  router.post(prefix + '/machine-credentials', async (req, res) => {
    const ctx = await machineActor(req),
      app = await sdk(),
      input = body(req);
    const { action, id, name, revision, scopes, ttlDays } = input;
    const validScopes =
      Array.isArray(scopes) &&
      scopes.length > 0 &&
      scopes.length <= machineScopes.length &&
      new Set(scopes).size === scopes.length &&
      scopes.every((s) => typeof s === 'string' && machineScopes.includes(s));
    if (
      action === 'create' &&
      Object.keys(input).length === 4 &&
      typeof name === 'string' &&
      name.trim() &&
      name.length <= 100 &&
      validScopes &&
      typeof ttlDays === 'number'
    ) {
      res
        .status(201)
        .set('Cache-Control', 'no-store')
        .json(
          await app.identity.createServiceAccount(ctx, {
            name,
            scopes: scopes as string[],
            ttlDays,
          }),
        );
      return;
    }
    if (
      action === 'rotate' &&
      Object.keys(input).length === 5 &&
      typeof id === 'string' &&
      /^[a-f0-9-]{36}$/.test(id) &&
      typeof revision === 'number' &&
      Number.isSafeInteger(revision) &&
      validScopes &&
      typeof ttlDays === 'number'
    ) {
      res.set('Cache-Control', 'no-store').json(
        await app.identity.rotateServiceAccount(ctx, id, {
          revision,
          scopes: scopes as string[],
          ttlDays,
        }),
      );
      return;
    }
    if (
      action === 'revoke' &&
      Object.keys(input).length === 2 &&
      typeof id === 'string' &&
      /^[a-f0-9-]{36}$/.test(id)
    ) {
      res
        .set('Cache-Control', 'no-store')
        .json({ revoked: await app.identity.revokeApiKey(ctx, id) });
      return;
    }
    throw new RequestError('Invalid machine credential request.');
  });
  function cursor(req: Request) {
    const after = req.query.before;
    if (after !== undefined && (typeof after !== 'string' || !after || after.length > 1024))
      throw new RequestError('Invalid page cursor.');
    return after;
  }

  for (const name of [
    'notification-templates',
    'notification-deliveries',
    'webhook-receipts',
    'coupons',
    'refunds',
    'security-findings',
    'integration-inventory',
  ]) {
    if (!isManagementInventory(name)) throw Error('Unknown management inventory');
    router.get(prefix + '/' + name, async (req, res) => {
      const ctx = await actor(req, 'console:' + name + ':read');
      res.json({
        environment: scope.environment,
        ...(await managementInventory(await sdk(), ctx, name, { after: cursor(req) })),
        ...(name === 'integration-inventory' && { providerBindings: adapterBindings.inventory() }),
        ...(name === 'notification-deliveries' && {
          canRetry: ctx.permissions?.includes('console:jobs:retry') === true,
        }),
        ...(name === 'notification-templates' && {
          canApproveChannels:
            ctx.permissions?.includes('console:notification-channels:approve') === true,
        }),
        ...(name === 'integration-inventory' &&
          ctx.permissions?.includes('console:health:read') && { providerChecks: await diagnose() }),
        ...((name === 'notification-templates' ||
          name === 'integration-inventory' ||
          name === 'coupons' ||
          name === 'security-findings') && {
          canWrite: ctx.permissions?.includes('console:' + name + ':write') === true,
        }),
      });
    });
  }
  router.get(prefix + '/integration-impact', async (req, res) => {
    const ctx = await actor(req, 'console:integration-inventory:read');
    res
      .set('Cache-Control', 'no-store')
      .json(
        await adapterBindings.preview(await sdk(), ctx, req.query.adapter, req.query.replacement),
      );
  });
  router.post(prefix + '/webhook-receipts', async (req, res) => {
    const input = body(req);
    const ctx = await actor(
      req,
      input.action === 'request'
        ? 'console:webhook-receipts:replay-request'
        : 'console:webhook-receipts:replay-review',
    );
    res.json(await (await sdk()).operations.webhookReplay(ctx, input));
  });
  // Only these two explicitly registered metadata capabilities are mutable here.
  for (const [name, feature] of [
    ['notification-templates', 'SAAS-076'],
    ['integration-inventory', 'SAAS-146'],
  ] as const) {
    router.post(prefix + '/' + name, async (req, res) => {
      const ctx = await actor(req, 'console:' + name + ':write');
      const input = body(req);
      const { action, id, expectedRevision } = input;
      if (
        (action === 'update' || action === 'delete') &&
        (typeof expectedRevision !== 'number' ||
          !Number.isSafeInteger(expectedRevision) ||
          expectedRevision < 0)
      )
        throw new RequestError('Current metadata revision required.');
      if (action === 'delete') {
        if (Object.keys(input).length !== 3 || typeof id !== 'string' || !id || id.length > 200)
          throw new RequestError('Invalid delete request.');
        await (await sdk()).invokeCapability(ctx, feature, 'delete', { id, expectedRevision });
        res.json({ id, deleted: true });
        return;
      }
      if (action !== 'create' && action !== 'update')
        throw new RequestError('Unknown metadata action.');
      const data = {
        name: input.name,
        ...(feature === 'SAAS-076' && { body: input.body }),
        ...(feature === 'SAAS-146' &&
          Object.hasOwn(input, 'provider') && { provider: input.provider }),
      };
      if (
        Object.keys(input).length !== Object.keys(data).length + (action === 'update' ? 3 : 1) ||
        Object.keys(data).some((key) => !Object.hasOwn(input, key)) ||
        typeof input.name !== 'string' ||
        !input.name.trim() ||
        input.name.length > 200 ||
        (feature === 'SAAS-076' &&
          (typeof input.body !== 'string' || !input.body.trim() || input.body.length > 4096)) ||
        (feature === 'SAAS-146' &&
          Object.hasOwn(input, 'provider') &&
          input.provider !== null &&
          (typeof input.provider !== 'string' ||
            !['storage', 'mail', 'ses', 'sns', 'valkey', 'database'].includes(input.provider))) ||
        (action === 'update' && (typeof id !== 'string' || !id || id.length > 200))
      )
        throw new RequestError('Invalid metadata input.');
      const result = (await (
        await sdk()
      ).invokeCapability(
        ctx,
        feature,
        action,
        action === 'create' ? data : { id, changes: data, expectedRevision },
      )) as Row;
      res.json({
        id: scalar(result.id),
        name: scalar(result.name),
        revision: scalar(result.revision),
      });
    });
  }
  router.post(prefix + '/security-finding-history', async (req, res) => {
    const ctx = await actor(req, 'console:security-findings:read');
    const input = body(req);
    if (Object.keys(input).length !== 1 || typeof input.id !== 'string')
      throw new RequestError('Invalid finding history request.');
    res.json(await managementFindingHistory(await sdk(), ctx, input.id));
  });
  router.post(prefix + '/security-findings', async (req, res) => {
    const ctx = await actor(req, 'console:security-findings:write');
    const input = body(req);
    const { id, expectedStatus, status } = input;
    if (
      Object.keys(input).length !== 3 ||
      typeof id !== 'string' ||
      typeof expectedStatus !== 'string' ||
      typeof status !== 'string'
    )
      throw new RequestError('Invalid finding transition.');
    res.json(await managementFindingTransition(await sdk(), ctx, { id, expectedStatus, status }));
  });
  router.post(prefix + '/coupons', async (req, res) => {
    const ctx = await actor(req, 'console:coupons:write');
    const input = body(req);
    if (input.action === 'availability') {
      if (
        Object.keys(input).length !== 4 ||
        typeof input.id !== 'string' ||
        typeof input.expected !== 'string' ||
        typeof input.availability !== 'string'
      )
        throw new RequestError('Invalid availability change.');
      res.json(
        await managementCommerceAvailability(await sdk(), ctx, 'coupons', {
          id: input.id,
          expected: input.expected,
          availability: input.availability,
        }),
      );
      return;
    }
    const { code, discountBps, maxUses, perCustomerLimit, expiresAt } = input;
    if (
      Object.keys(input).some(
        (key) => !['code', 'discountBps', 'maxUses', 'perCustomerLimit', 'expiresAt'].includes(key),
      ) ||
      typeof code !== 'string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(code) ||
      typeof discountBps !== 'number' ||
      !Number.isSafeInteger(discountBps) ||
      discountBps < 1 ||
      discountBps > 10000 ||
      typeof maxUses !== 'number' ||
      !Number.isSafeInteger(maxUses) ||
      maxUses < 1 ||
      typeof perCustomerLimit !== 'number' ||
      !Number.isSafeInteger(perCustomerLimit) ||
      perCustomerLimit < 1 ||
      perCustomerLimit > maxUses ||
      (expiresAt !== undefined &&
        (typeof expiresAt !== 'string' ||
          !Number.isFinite(Date.parse(expiresAt)) ||
          Date.parse(expiresAt) <= Date.now()))
    )
      throw new RequestError('Invalid coupon configuration.');
    const result = (await (await sdk()).invokeCapability(ctx, 'SAAS-045', 'create', input)) as Row;
    res.status(201).json({ id: scalar(result.id), discountBps: scalar(result.discountBps) });
  });
  router.post(prefix + '/plans', async (req, res) => {
    const ctx = await actor(req, 'console:plans:write');
    const input = body(req);
    if (input.action === 'availability') {
      if (
        Object.keys(input).length !== 4 ||
        typeof input.id !== 'string' ||
        typeof input.expected !== 'string' ||
        typeof input.availability !== 'string'
      )
        throw new RequestError('Invalid availability change.');
      res.json(
        await managementCommerceAvailability(await sdk(), ctx, 'plans', {
          id: input.id,
          expected: input.expected,
          availability: input.availability,
        }),
      );
      return;
    }
    if (input.action === 'version') {
      if (Object.keys(input).length !== 7) throw new RequestError('Invalid plan revision.');
      res.status(201).json(
        await managementPlanVersion(await sdk(), ctx, {
          id: input.id,
          expectedVersion: input.expectedVersion,
          name: input.name,
          priceMinor: input.priceMinor,
          currency: input.currency,
          features: input.features,
        }),
      );
      return;
    }
    if (input.action === 'archive-preflight' || input.action === 'archive') {
      if (Object.keys(input).length !== 3) throw new RequestError('Invalid plan archive request.');
      res.json(
        await managementPlanArchive(await sdk(), ctx, {
          id: input.id,
          expectedVersion: input.expectedVersion,
          apply: input.action === 'archive',
        }),
      );
      return;
    }
    const { name, priceMinor, currency, features } = input;
    if (
      Object.keys(input).length !== 4 ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 200 ||
      typeof priceMinor !== 'number' ||
      !Number.isSafeInteger(priceMinor) ||
      priceMinor < 0 ||
      typeof currency !== 'string' ||
      !/^[A-Z]{3}$/.test(currency) ||
      !Array.isArray(features) ||
      features.length > 100 ||
      features.some((value) => typeof value !== 'string' || !value.trim() || value.length > 200)
    )
      throw new RequestError('Invalid plan configuration.');
    const result = (await (await sdk()).invokeCapability(ctx, 'SAAS-034', 'create', input)) as Row;
    res.status(201).json({ id: scalar(result.id), name: scalar(result.name) });
  });
  router.get(prefix + '/storage-inventory', async (req, res) => {
    const ctx = await actor(req, 'console:storage-inventory:read');
    const service = await sdk();
    const after = req.query.before;
    if (after !== undefined && (typeof after !== 'string' || after.length > 4096))
      throw new RequestError('Invalid storage cursor.');
    const domain = req.query.domain ?? 'all';
    if (typeof domain !== 'string' || !managementStorageDomains.some((name) => name === domain))
      throw new RequestError('Invalid storage domain.');
    const root = service.config.app.environment === 'production' ? objectPrefix(ctx.actorId) : '';
    const objectScope = root + (domain === 'all' ? '' : domain + '/');
    const governed = governedStorage ? await governedStorage() : undefined;
    const granted = (permission: string) =>
      Boolean(governed && ctx.permissions?.includes(permission));
    res.json({
      environment: scope.environment,
      domain,
      domains: managementStorageDomains,
      canRequestStorageUpload: granted('storage:write'),
      governedStorage: {
        download: granted('storage:read'),
        metadata: granted('storage:write'),
        usage: granted('storage:usage'),
        propose: granted('storage:delete:propose'),
        approve: granted('storage:delete:approve'),
        execute: granted('storage:delete:execute'),
      },
      ...(await managementStorageInventory(service, ctx, after, objectScope)),
    });
  });
  router.get(prefix + '/storage-usage', async (req, res) => {
    const ctx = await actor(req, 'console:storage-inventory:read');
    const service = await sdk(),
      domain = req.query.domain ?? 'all';
    if (typeof domain !== 'string' || !managementStorageDomains.some((v) => v === domain))
      throw new RequestError('Invalid storage domain.');
    const root = service.config.app.environment === 'production' ? objectPrefix(ctx.actorId) : '';
    const result = await managementStorageUsage(
      service,
      ctx,
      root + (domain === 'all' ? '' : domain + '/'),
    );
    // Each domain is an independent bounded observation, never a sum presented as billing-grade usage.
    const aggregates =
      domain === 'all'
        ? await Promise.all(
            managementStorageDomains
              .filter((name) => name !== 'all')
              .map(async (name) => ({
                domain: name,
                ...(await managementStorageUsage(service, ctx, root + name + '/')),
              })),
          )
        : [];
    res
      .set('Cache-Control', 'no-store')
      .json({ environment: scope.environment, domain, ...result, aggregates });
  });
  // Host allowlists are deployment-owned; never accept them from the browser.
  const hostList = (name: string) =>
    (process.env[name] ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  router.post(
    prefix + '/notification-governance',
    notificationBurstLimit,
    serviceRateLimit(rateState, scope, 'notification-governance', 60),
    async (req, res) => {
      const input = body(req),
        action = input.action;
      const reading = action === 'channels' || action === 'versions';
      const ctx = await actor(
        req,
        action === 'approve'
          ? 'console:notification-channels:approve'
          : 'console:notification-templates:' + (reading ? 'read' : 'write'),
      );
      const app = await sdk();
      const service = new NotificationGovernance(
        app.store,
        hostList('SAPLINGS_NOTIFICATION_HOST_REFERENCES'),
      );
      let result: unknown;
      if (action === 'channels' || action === 'versions') {
        result = await service.inventory(
          ctx,
          action === 'channels' ? 'notification-channels' : 'notification-template-versions',
          typeof input.after === 'string' ? input.after : undefined,
        );
      } else if (typeof input.id === 'string' && typeof input.revision === 'number') {
        if (action === 'publish') {
          if (app.domains.hasPolicy('notification-templates')) {
            const row = await app.store.get<Row>(ctx.tenantId, 'notification-templates', input.id);
            if (!row) throw new RequestError('Template not found.', 404);
            await app.domains.authorizeRecord(ctx, 'notification-templates', 'read', row);
          } else if (app.config.app.environment === 'production')
            throw new RequestError('Template domain policy required.', 403);
          result = await service.publish(ctx, input.id, input.revision);
        } else if (action === 'approve')
          result = await service.approve(ctx, input.id, input.revision);
        else if (
          action === 'configure' &&
          typeof input.channel === 'string' &&
          ['email', 'sms', 'push', 'inapp'].includes(input.channel) &&
          typeof input.hostReference === 'string'
        )
          result = await service.configure(
            ctx,
            input.id,
            input.channel as 'email' | 'sms' | 'push' | 'inapp',
            input.hostReference,
            input.revision,
          );
        else throw new RequestError('Invalid governance action.');
      } else throw new RequestError('Invalid governance request.');
      res.set('Cache-Control', 'no-store').json(result);
    },
  );
  router.post(prefix + '/webhook-endpoints', async (req, res) => {
    const input = body(req),
      action = input.action;
    const ctx = await actor(
      req,
      'console:integration-inventory:' + (action === 'list' ? 'read' : 'write'),
    );
    const app = await sdk();
    const config = app.config.services?.worker?.webhookRegistry;
    if (!config) throw new RequestError('Webhook registry unavailable.', 503);
    const service = new WebhookEndpointRegistry(
      app.store,
      config.endpoints,
      Object.keys(config.secrets),
      config.events,
    );
    let result: unknown;
    if (action === 'list')
      result = await service.inventory(
        ctx,
        typeof input.after === 'string' ? input.after : undefined,
      );
    else if (typeof input.id === 'string') {
      if (
        action === 'register' &&
        typeof input.endpoint === 'string' &&
        typeof input.secretReference === 'string' &&
        Array.isArray(input.events)
      )
        result = await service.register(
          ctx,
          input.id,
          input.endpoint,
          input.secretReference,
          input.events as string[],
        );
      else if (
        (action === 'rotate' || action === 'subscribe' || action === 'disable') &&
        typeof input.revision === 'number'
      )
        result = await service.change(
          ctx,
          input.id,
          input.revision,
          action,
          action === 'rotate' ? input.secretReference : input.events,
        );
      else throw new RequestError('Invalid endpoint action.');
    } else throw new RequestError('Invalid endpoint request.');
    res.set('Cache-Control', 'no-store').json(result);
  });
  router.post(prefix + '/notification-preferences', async (req, res) => {
    const input = body(req);
    const ctx = await actor(req, 'console:notification-templates:read');
    if (
      typeof input.channel !== 'string' ||
      !['email', 'sms', 'push', 'inapp'].includes(input.channel)
    )
      throw new RequestError('Invalid preference channel.');
    const app = await sdk();
    if (input.action === 'get') {
      const record = await app.store.get<Row>(
        ctx.tenantId,
        'notification-preferences',
        createHash('sha256')
          .update(ctx.actorId + ':' + input.channel)
          .digest('hex'),
      );
      res
        .set('Cache-Control', 'no-store')
        .json({ channel: input.channel, enabled: record?.enabled !== false });
    } else if (input.action === 'set' && typeof input.enabled === 'boolean') {
      const result = await app.invokeCapability(ctx, 'SAAS-077', 'set', {
        channel: input.channel,
        enabled: input.enabled,
      });
      res.set('Cache-Control', 'no-store').json(result);
    } else throw new RequestError('Invalid preference action.');
  });
  router.post(prefix + '/notification-delivery-management', async (req, res) => {
    const input = body(req);
    const ctx = await actor(req, 'console:notification-deliveries:read');
    const app = await sdk();
    const service = new NotificationRetry(app.store);
    let result: unknown;
    if (input.action === 'detail' && typeof input.id === 'string')
      result = await service.detail(ctx, input.id);
    else if (input.action === 'dead')
      result = await service.dead(ctx, typeof input.after === 'string' ? input.after : undefined);
    else if (input.action === 'retry' && typeof input.id === 'string') {
      if (!ctx.permissions?.includes('console:jobs:retry'))
        throw new RequestError('Retry permission required.', 403);
      if (
        !app.automation.registered('notification.retry') ||
        !app.config.services?.worker?.notificationRetry
      )
        throw new RequestError('Idempotent retry driver unavailable.', 503);
      await service.eligible(ctx, input.id);
      const job = await app.automation.enqueue(ctx, {
        type: 'notification.retry',
        payload: { deliveryId: input.id },
        idempotencyKey: retryJobKey(input.id),
      });
      result = { id: job.id, status: job.status, attempts: job.attempts };
    } else throw new RequestError('Invalid delivery management action.');
    res.set('Cache-Control', 'no-store').json(result);
  });
  router.post(prefix + '/notification-delivery-fixtures', async (req, res) => {
    const input = body(req);
    const reading = input.action === 'list' || input.action === 'dead' || input.action === 'detail';
    const ctx = await actor(
      req,
      reading ? 'console:notification-deliveries:read' : 'console:notification-templates:write',
    );
    const app = await sdk();
    if (app.config.app.environment === 'production')
      throw new RequestError('Fixture operations unavailable in production.', 403);
    const service = new MockNotificationDelivery(app.store);
    let result: unknown;
    if (input.action === 'list' || input.action === 'dead')
      result = await service.inventory(
        ctx,
        input.action === 'dead',
        typeof input.after === 'string' ? input.after : undefined,
      );
    else if (input.action === 'detail' && typeof input.id === 'string')
      result = await service.detail(ctx, input.id);
    else if (
      input.action === 'simulate' &&
      typeof input.id === 'string' &&
      (input.outcome === 'success' || input.outcome === 'bounce' || input.outcome === 'timeout')
    )
      result = await service.deliver(ctx, input.id, input.outcome);
    else throw new RequestError('Invalid fixture action.');
    res.set('Cache-Control', 'no-store').json(result);
  });
  router.post(prefix + '/notification-preview', async (req, res) => {
    const ctx = await actor(req, 'console:notification-templates:read');
    const input = body(req);
    if (
      Object.keys(input).length !== 2 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200 ||
      typeof input.locale !== 'string' ||
      !/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(input.locale)
    )
      throw new RequestError('Invalid preview request.');
    const result = (await (
      await sdk()
    ).invokeCapability(ctx, 'SAAS-082', 'render', {
      id: input.id,
      locale: input.locale,
      variables: {
        name: 'Demo user',
        company: 'Example company',
        code: '123456',
        amount: '100.00',
        date: '2030-01-01',
      },
    })) as Row;
    if (typeof result.body !== 'string' || Buffer.byteLength(result.body) > 16384)
      throw new RequestError('Template preview too large.', 413);
    res.set('Cache-Control', 'no-store').json({ body: result.body, fixture: true });
  });
  router.get(prefix + '/support-tickets', async (req, res) => {
    const ctx = await actor(req, 'console:support-tickets:read');
    res.json({
      environment: scope.environment,
      ...(await managementSupportTickets(await sdk(), ctx, cursor(req))),
      canWrite:
        ctx.permissions?.includes('tickets:manage') === true &&
        ctx.permissions?.includes('capabilities:SAAS-178:update') === true,
    });
  });
  router.post(prefix + '/revenue-metric', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const ctx = await actor(req, 'billing:read');
    if (Object.keys(body(req)).length)
      throw new RequestError('Revenue metric takes no parameters.');
    const totals = await (await sdk()).commerce.revenue(ctx);
    res.json({
      capturedAt: new Date().toISOString(),
      basis: 'lifetime-invoice-status',
      currencies: Object.entries(totals).map(([currency, { open, paid }]) => ({
        currency,
        openMinor: open,
        paidMinor: paid,
      })),
    });
  });
  router.get(prefix + '/usage-summary', async (req, res) => {
    const ctx = await actor(req, 'billing:read');
    res.json({
      environment: scope.environment,
      columns: ['id', 'period', 'quantity', 'limit', 'remaining', 'overage'],
      ...(await (await sdk()).billing.usageSummary(ctx, cursor(req))),
    });
  });
  router.post(prefix + '/quotas', async (req, res) => {
    const ctx = await actor(req, 'billing:write');
    const input = body(req);
    if (
      Object.keys(input).length !== 5 ||
      Object.keys(input).some(
        (key) => !['metric', 'period', 'limit', 'expected', 'expectedRevision'].includes(key),
      ) ||
      typeof input.metric !== 'string' ||
      typeof input.period !== 'string' ||
      typeof input.limit !== 'number' ||
      (input.expected !== null && typeof input.expected !== 'number') ||
      (input.expectedRevision !== null &&
        (typeof input.expectedRevision !== 'number' ||
          !Number.isSafeInteger(input.expectedRevision) ||
          input.expectedRevision < 0)) ||
      (input.expected === null) !== (input.expectedRevision === null)
    )
      throw new RequestError('Invalid quota update.');
    res.json(
      await (
        await sdk()
      ).billing.updateQuota(
        ctx,
        input.metric,
        input.period,
        input.expected,
        input.limit,
        input.expectedRevision,
      ),
    );
  });
  router.get(prefix + '/support-ticket-detail', async (req, res) => {
    const ctx = await actor(req, 'console:support-tickets:read');
    const { ticket, internal } = req.query;
    if (
      typeof ticket !== 'string' ||
      !ticket ||
      ticket.length > 200 ||
      (internal !== undefined && internal !== '1')
    )
      throw new RequestError('Invalid ticket detail request.');
    res.json(
      await supportTicketDetail(
        await sdk(),
        ctx,
        { id: ticket, after: cursor(req), internal: internal === '1' },
        true,
      ),
    );
  });
  router.post(prefix + '/support-tickets', async (req, res) => {
    const ctx = await actor(req, 'tickets:manage');
    const input = body(req);
    if (input.action === 'assign') {
      if (
        Object.keys(input).length !== 4 ||
        typeof input.id !== 'string' ||
        !input.id ||
        input.id.length > 200 ||
        typeof input.assigneeId !== 'string' ||
        !input.assigneeId ||
        input.assigneeId.length > 200 ||
        typeof input.expectedRevision !== 'number' ||
        !Number.isSafeInteger(input.expectedRevision) ||
        input.expectedRevision < 0
      )
        throw new RequestError('Invalid ticket assignment.');
      const result = (await (
        await sdk()
      ).invokeCapability(ctx, 'SAAS-178', 'update', input)) as Row;
      return res.json({
        id: scalar(result.id),
        assigneeId: scalar(result.assigneeId),
        revision: scalar(result.revision),
      });
    }
    if (input.action === 'comment') {
      const { action, ...comment } = input;
      res.status(201).json(await addSupportComment(await sdk(), ctx, comment, true));
      return;
    }
    if (input.action === 'escalate') {
      if (Object.keys(input).length !== 2) throw new RequestError('Invalid escalation request.');
      res.status(202).json(await requestSupportEscalation(await sdk(), ctx, input.id));
      return;
    }
    const states = ['open', 'pending', 'resolved', 'closed'];
    if (
      Object.keys(input).length !== 3 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200 ||
      typeof input.expectedStatus !== 'string' ||
      !states.includes(input.expectedStatus) ||
      typeof input.status !== 'string' ||
      !states.includes(input.status)
    )
      throw new RequestError('Invalid ticket transition.');
    const result = (await (await sdk()).invokeCapability(ctx, 'SAAS-178', 'update', input)) as Row;
    res.json({ id: scalar(result.id), status: scalar(result.status) });
  });

  // A closed set of projections; no caller-supplied collection or arbitrary SDK execution.
  for (const [name, view] of Object.entries(views)) {
    router.get(prefix + '/' + name, async (req, res) => {
      const ctx = await actor(
        req,
        ['usage', 'quotas', 'entitlements'].includes(name)
          ? 'billing:read'
          : 'console:' + name + ':read',
      );
      const service = await sdk();
      const { store } = service;
      const after = req.query.before;
      if (after !== undefined && (typeof after !== 'string' || !after || after.length > 512))
        throw new RequestError('Invalid page cursor.');
      if (!store.page) throw new RequestError('Cursor pagination unavailable.', 503);
      const page = await store.page<Row>(ctx.tenantId, view.collection, 50, after);
      const registry = ['jobs', 'approvals'].includes(name)
        ? await workflowRegistry(service, ctx, scope)
        : undefined;
      res.json({
        ...(registry && { workflowRegistry: registry }),
        environment: scope.environment,
        columns: view.fields,
        items: page.items.map((row) => ({
          ...Object.fromEntries(
            view.fields.map((key) => [
              key,
              scalar(
                (name === 'entitlements' || name === 'quotas') && key === 'revision'
                  ? (row[key] ?? 0)
                  : name === 'plans' && key === 'availability'
                    ? (row[key] ?? 'active')
                    : name === 'plans' && key === 'version'
                      ? (row[key] ?? 1)
                      : row[key],
              ),
            ]),
          ),
          ...(name === 'plans' && {
            features: Array.isArray(row.features)
              ? row.features.filter((value) => typeof value === 'string').slice(0, 100)
              : [],
          }),
          ...(name === 'jobs' && {
            ...(row.type === 'workflow.execute' &&
              (row.payload as Row | undefined)?.workflow === 'starter.report' && {
                workflowTimeline: (Array.isArray(row.workflowAttempts)
                  ? row.workflowAttempts.slice(-20)
                  : []
                )
                  .filter(
                    (attempt: Row) =>
                      attempt &&
                      Number.isSafeInteger(attempt.sequence) &&
                      ['running', 'completed', 'failed', 'lease-expired'].includes(
                        String(attempt.status),
                      ) &&
                      typeof attempt.startedAt === 'number',
                  )
                  .map((attempt: Row) => ({
                    step: 'starter.report',
                    sequence: scalar(attempt.sequence),
                    status: scalar(attempt.status),
                    startedAt: scalar(attempt.startedAt),
                    endedAt: scalar(attempt.endedAt),
                    durationMs: scalar(attempt.durationMs),
                  })),
              }),
            canCancelWorkflow:
              ctx.permissions?.includes('console:jobs:submit') === true &&
              ctx.permissions?.includes('workflows:execute:starter.report') === true &&
              row.type === 'workflow.execute' &&
              row.actorId === ctx.actorId &&
              row.status === 'queued' &&
              row.attempts === 0 &&
              row.outboxId === undefined &&
              service.automation.registered('workflow.execute') &&
              (row.payload as Row | undefined)?.workflow === 'starter.report',
            canRecoverWorkflow:
              ctx.permissions?.includes('console:jobs:retry') === true &&
              ctx.permissions?.includes('workflows:execute:starter.report') === true &&
              row.type === 'workflow.execute' &&
              row.actorId === ctx.actorId &&
              row.status === 'dead' &&
              row.leaseId == null &&
              row.leaseUntil == null &&
              row.outboxId === undefined &&
              service.automation.registered('workflow.execute') &&
              (row.payload as Row | undefined)?.workflow === 'starter.report',
            canSchedule:
              ctx.permissions?.includes('console:jobs:submit') === true &&
              row.type === 'starter.report' &&
              row.actorId === ctx.actorId &&
              row.status === 'queued' &&
              row.attempts === 0 &&
              row.outboxId === undefined &&
              service.automation.registered('starter.report'),
          }),
          ...(name === 'ai-reservations' && {
            canReconcile:
              Boolean(ai) &&
              ctx.permissions?.includes('console:ai:reconcile') === true &&
              row.status === 'reserved' &&
              typeof row.requestedBy === 'string' &&
              row.requestedBy !== ctx.actorId &&
              Date.now() - Date.parse(String(row.createdAt)) >= 300000,
          }),
          ...(name === 'billing-schedules' && {
            canPause:
              ctx.permissions?.includes('billing:write') === true && row.status === 'active',
          }),
          ...(name === 'retention-requests' && {
            canDecide:
              ctx.permissions?.includes('governance:retention:review') === true &&
              row.status === 'pending' &&
              row.requestedBy !== ctx.actorId &&
              Date.parse(String(row.expiresAt)) > Date.now(),
          }),
          ...(name === 'approvals' && {
            canDecide:
              ctx.permissions?.includes('console:approvals:decide') === true &&
              row.status === 'pending' &&
              row.requestedBy !== ctx.actorId &&
              Array.isArray(row.approvers) &&
              row.approvers.includes(ctx.actorId),
          }),
        })),
        next: page.next,
        ...(name === 'plans' && {
          canWrite: ctx.permissions?.includes('console:plans:write') === true,
        }),
        ...(['entitlements', 'quotas'].includes(name) && {
          canWrite: ctx.permissions?.includes('billing:write') === true,
        }),
        ...(name === 'reports' && {
          canExport: ctx.permissions?.includes('console:reports:export') === true,
          reportDelivery: await reportDeliveryState(service, ctx, scope),
        }),
        ...(name === 'outbox' && {
          canReconcile: ctx.permissions?.includes('governance:outbox') === true,
        }),
        ...(name === 'jobs' && {
          canRetry: ctx.permissions?.includes('console:jobs:retry') === true,
          workflowTemplates: [
            {
              id: 'starter.report',
              version: registry?.active.definition.version ?? 1,
              inputSchema: { type: 'object', properties: {}, additionalProperties: false },
              available: service.automation.registered('workflow.execute'),
            },
          ],
          workflowSubmissionAvailable:
            ctx.permissions?.includes('console:jobs:submit') === true &&
            ctx.permissions?.includes('capabilities:SAAS-117:start') === true &&
            ctx.permissions?.includes('workflows:execute:starter.report') === true &&
            service.automation.registered('workflow.execute'),
          reportSubmissionAvailable:
            ctx.permissions?.includes('console:jobs:submit') === true &&
            service.automation.registered('starter.report'),
        }),
      });
    });
  }

  registerAdditionalOperationRoutes(router, sdk, scope, actor, diagnose, processMetrics, ai);
  return router;
}
