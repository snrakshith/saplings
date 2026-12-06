import {
  storageGovernanceRoutes,
  type GovernedStorageFactory,
} from './storage-governance-routes.js';
import { createHash, randomUUID } from 'node:crypto';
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
  quotePlanChange,
  isManagementInventory,
  managementInventory,
  managementDomainExport,
  managementExportDomains,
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
import { setup } from '../config/sapling.js';
import type { consoleAI } from './console-ai.js';
import { objectPrefix } from '../deployment/providers/runtime.js';
import { providerDiagnostics } from './provider-diagnostics.js';
import { integrationBindings } from './integration-bindings.js';
import { searchDiagnostics } from './search-diagnostics.js';
import {
  approvedWorkflow,
  assertReportDestination,
  changeReportDelivery,
  changeWorkflowRegistry,
  reportDeliveryState,
  workflowRegistry,
} from './workflow-report-governance.js';

type Scope = Omit<typeof starterScope, 'environment'> & { environment: string };
type Row = Record<string, unknown>;
// Stable across JSONB/object key reordering by persistence adapters.
function canonicalQuote(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalQuote);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, canonicalQuote(item)]),
    );
  return value;
}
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
    res
      .set('Cache-Control', 'no-store')
      .json({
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
      res
        .set('Cache-Control', 'no-store')
        .json(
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
      res
        .status(201)
        .json(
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

  const exportCollections = managementExportDomains;
  router.post(prefix + '/domain-export', async (req, res) => {
    const ctx = await actor(req, 'console:domain-export');
    const input = body(req);
    const { collection, cursor, startId } = input;
    if (
      Object.keys(input).some((key) => !['collection', 'cursor', 'startId'].includes(key)) ||
      typeof collection !== 'string' ||
      !exportCollections.some((name) => name === collection) ||
      (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 4096)) ||
      (startId !== undefined &&
        (typeof startId !== 'string' || !/^[a-f0-9-]{36}$/.test(startId) || cursor !== undefined))
    )
      throw new RequestError('Invalid domain export collection or cursor.');
    const { items, next, manifest } = await managementDomainExport(
      await sdk(),
      ctx,
      collection,
      cursor,
      startId,
    );
    const snapshot = {
      schema: 'saplings-console-domain-export-page-v2',
      manifest,
      tenantId: ctx.tenantId,
      environment: scope.environment,
      collection,
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
      next: next ?? null,
    };
    const json = JSON.stringify(snapshot);
    if (Buffer.byteLength(json) > 1500000)
      throw new RequestError('Domain export exceeds console response limit.', 413);
    res.json({ ...snapshot, sha256: createHash('sha256').update(json).digest('hex') });
  });
  router.post(prefix + '/reports', async (req, res) => {
    const ctx = await actor(req, 'console:reports:delivery:write');
    res.json(await changeReportDelivery(await sdk(), ctx, scope, body(req)));
  });
  router.post(prefix + '/reports-export', async (req, res) => {
    const ctx = await actor(req, 'console:reports:export');
    if (Object.keys(body(req)).length !== 0)
      throw new RequestError('Report export takes no parameters.');
    const service = await sdk();
    if (!service.store.transaction)
      throw new RequestError('Transactional export unavailable.', 503);
    const snapshot = await service.store.transaction(ctx.tenantId, async (tx) => {
      if (!tx.page) throw new RequestError('Cursor pagination unavailable.', 503);
      let after: string | undefined;
      const items: Row[] = [];
      do {
        const page = await tx.page<Row>(ctx.tenantId, 'starter-reports', 100, after);
        for (const row of page.items)
          items.push(
            Object.fromEntries(
              ['id', 'createdAt', 'completedAt', 'visits'].map((key) => [key, scalar(row[key])]),
            ),
          );
        if (items.length > 1000 || (items.length === 1000 && page.next))
          throw new RequestError(
            'Report export exceeds 1000 records; use bounded page exports.',
            413,
          );
        if (page.next && page.next === after) throw new RequestError('Invalid export cursor.', 503);
        after = page.next;
      } while (after);
      const result = {
        schema: 'saplings-starter-report-export-v1',
        projectId: scope.projectId,
        tenantId: ctx.tenantId,
        environment: scope.environment,
        capturedAt: new Date().toISOString(),
        count: items.length,
        items,
      };
      const digest = createHash('sha256').update(JSON.stringify(result)).digest('hex');
      await service.audit.record(
        ctx,
        'reports.exported',
        'starter-reports',
        undefined,
        { count: items.length },
        tx,
      );
      return { ...result, sha256: digest };
    });
    res.json(snapshot);
  });

  router.get(prefix + '/plugins', async (req, res) => {
    const ctx = await actor(req, 'console:plugins:read');
    const service = await sdk();
    const catalog = service.config.services?.operations?.pluginCatalog ?? {};
    const items = await Promise.all(
      Object.entries(catalog)
        .slice(0, 100)
        .map(async ([id, definition]) => {
          const row = await service.store.get<Row>(ctx.tenantId, 'installed-plugins', id);
          return {
            id,
            version: scalar(definition.version),
            description: scalar(definition.description),
            enabled: await service.operations.pluginEnabled(ctx, id),
            revision: row?.revision ?? 0,
          };
        }),
    );
    res.json({
      environment: scope.environment,
      columns: ['id', 'version', 'description', 'enabled', 'revision'],
      items,
      canWrite: ctx.permissions?.includes('console:plugins:write') === true,
    });
  });
  router.post(prefix + '/plugins', async (req, res) => {
    const ctx = await actor(req, 'console:plugins:write');
    const input = body(req);
    if (
      Object.keys(input).length !== 3 ||
      typeof input.id !== 'string' ||
      typeof input.revision !== 'number' ||
      !Number.isSafeInteger(input.revision) ||
      input.revision < 0 ||
      typeof input.enabled !== 'boolean'
    )
      throw new RequestError('Invalid plugin activation request.');
    const row = await (
      await sdk()
    ).operations.pluginActivation(ctx, input.id, input.revision, input.enabled);
    res.json({
      id: row.id,
      enabled: input.enabled,
      revision: input.revision + (row.revision === input.revision ? 0 : 1),
    });
  });

  router.get(prefix + '/search-diagnostics', async (req, res) => {
    const ctx = await actor(req, 'console:health:read');
    const store = (await sdk()).store;
    res.json({
      environment: scope.environment,
      scope: 'tenant-store-search',
      ...(await searchDiagnostics(
        store.search
          ? () =>
              store.search!(ctx.tenantId, 'starter-reports', 'saplings diagnostic probe', ['id'], 1)
          : undefined,
      )),
    });
  });

  router.post(prefix + '/ai-reservations', async (req, res) => {
    const ctx = await actor(req, 'console:ai:reconcile');
    if (!ai) throw new RequestError('Live AI is not configured.', 503);
    res.json(await ai.reconcile(ctx, body(req)));
  });

  router.get(prefix + '/ai', async (req, res) => {
    const ctx = await actor(req, 'console:ai:read');
    res.json({
      environment: scope.environment,
      configured: Boolean(ai),
      canGenerate: Boolean(ai) && ctx.permissions?.includes('console:ai:generate') === true,
      canReviseBudget: Boolean(ai) && ctx.permissions?.includes('console:ai:reconcile') === true,
      ...(ai && (await ai.status(ctx))),
    });
  });
  router.post(prefix + '/ai', async (req, res) => {
    const input = body(req);
    if (input.action === 'budget-revision') {
      const ctx = await actor(req, 'console:ai:reconcile');
      if (!ai) throw new RequestError('Live AI is not configured.', 503);
      const { action: _action, ...revision } = input;
      res.json(await ai.reviseBudget(ctx, revision));
      return;
    }
    const ctx = await actor(req, 'console:ai:generate');
    if (!ai) throw new RequestError('Live AI is not configured.', 503);
    res.json(await ai.generate(ctx, input));
  });

  router.get(prefix + '/capabilities', async (req, res) => {
    await actor(req, 'console:health:read');
    const service = await sdk();
    res.json({
      environment: scope.environment,
      columns: ['id', 'name', 'status', 'available', 'providerConfigured'],
      items: service.listCapabilities().map((feature) => ({
        id: feature.id,
        name: feature.name,
        status: feature.status,
        available: feature.available,
        providerConfigured: feature.providerConfigured,
      })),
    });
  });

  router.get(prefix + '/inbox', async (req, res) => {
    const ctx = await actor(req, 'console:inbox:read');
    const after = req.query.before;
    if (after !== undefined && (typeof after !== 'string' || !after || after.length > 512))
      throw new RequestError('Invalid page cursor.');
    const result = (await (
      await sdk()
    ).invokeCapability(ctx, 'SAAS-075', 'list', {
      limit: 50,
      ...(after ? { after } : {}),
    })) as { items: Row[]; next?: string };
    res.json({
      environment: scope.environment,
      columns: ['id', 'body', 'read', 'createdAt'],
      items: result.items.map((row) => ({
        id: scalar(row.id),
        body: scalar(row.body),
        read: scalar(row.read),
        createdAt: scalar(row.createdAt),
      })),
      next: result.next,
      canWrite: ctx.permissions?.includes('console:inbox:write') === true,
    });
  });

  router.post(prefix + '/inbox', async (req, res) => {
    const ctx = await actor(req, 'console:inbox:write');
    const input = body(req);
    const service = await sdk();
    if (input.action === 'test' && Object.keys(input).length === 1) {
      const row = (await service.invokeCapability(ctx, 'SAAS-075', 'send', {
        to: ctx.actorId,
        body: 'Saplings console test notification',
      })) as Row;
      res.json({ id: scalar(row.id), sent: true });
    } else if (
      input.action === 'read' &&
      Object.keys(input).length === 2 &&
      typeof input.id === 'string' &&
      input.id.length > 0 &&
      input.id.length <= 200
    ) {
      await service.invokeCapability(ctx, 'SAAS-075', 'read', { id: input.id });
      res.json({ read: true });
    } else {
      throw new RequestError('Invalid inbox action.');
    }
  });

  router.post(prefix + '/jobs', async (req, res) => {
    const input = body(req);
    if (['draft-workflow', 'approve-workflow', 'reject-workflow'].includes(String(input.action))) {
      const ctx = await actor(
        req,
        input.action === 'draft-workflow' ? 'console:jobs:submit' : 'console:approvals:decide',
      );
      res.json(await changeWorkflowRegistry(await sdk(), ctx, scope, input));
      return;
    }
    if (input.action === 'cancel-workflow' || input.action === 'recover-workflow') {
      const cancel = input.action === 'cancel-workflow';
      const ctx = await actor(req, cancel ? 'console:jobs:submit' : 'console:jobs:retry');
      if (!ctx.permissions?.includes('workflows:execute:starter.report'))
        throw new RequestError('Workflow permission required.', 403);
      if (
        Object.keys(input).length !== (cancel ? 3 : 2) ||
        typeof input.id !== 'string' ||
        !input.id ||
        input.id.length > 200 ||
        (cancel && typeof input.expectedDueAt !== 'string')
      )
        throw new RequestError('Invalid workflow recovery request.');
      const service = await sdk();
      const job = await service.store.get<Row>(ctx.tenantId, 'durable-jobs', input.id);
      if (
        !job ||
        job.type !== 'workflow.execute' ||
        (job.payload as Row | undefined)?.workflow !== 'starter.report' ||
        job.actorId !== ctx.actorId
      )
        throw new RequestError('Workflow not found.', 404);
      const row = cancel
        ? await service.automation.changeSchedule(
            ctx,
            { action: 'cancel', id: input.id, expectedDueAt: input.expectedDueAt },
            ['workflow.execute'],
            true,
          )
        : await service.automation.requeue(ctx, input.id, ['workflow.execute'], true);
      res.json({ id: row.id, status: row.status, dueAt: row.dueAt });
      return;
    }
    if (input.action === 'execute-workflow') {
      const ctx = await actor(req, 'console:jobs:submit');
      const explicit = Object.keys(input).length === 5;
      if (
        (!explicit && Object.keys(input).length !== 3) ||
        typeof input.workflow !== 'string' ||
        !/^starter\.report$/.test(input.workflow) ||
        typeof input.key !== 'string' ||
        !/^[A-Za-z0-9_-]{16,128}$/.test(input.key) ||
        (explicit && (typeof input.version !== 'number' || typeof input.digest !== 'string'))
      )
        throw new RequestError('Invalid workflow execution request.');
      const service = await sdk();
      if (!service.automation.registered('workflow.execute'))
        throw new RequestError('Workflow worker is not configured.', 503);
      const approved = await approvedWorkflow(
        service,
        ctx,
        scope,
        explicit ? input.version : 1,
        explicit ? input.digest : undefined,
      );
      const result = (await service.invokeCapability(ctx, 'SAAS-117', 'start', {
        workflow: input.workflow,
        idempotencyKey: createHash('sha256')
          .update(JSON.stringify(['console-workflow', ctx.actorId, input.workflow, input.key]))
          .digest('hex'),
        ...(explicit && {
          workflowVersion: approved.definition.version,
          workflowDigest: approved.digest,
          destinationRef: approved.definition.steps[0].destinationRef,
        }),
      })) as Row;
      res.status(202).json({ id: scalar(result.id), status: scalar(result.status) });
      return;
    }
    if (input.action === 'enqueue-report' || input.action === 'schedule-report') {
      const ctx = await actor(req, 'console:jobs:submit');
      if (
        Object.keys(input).length !== (input.action === 'schedule-report' ? 3 : 2) ||
        (input.action === 'schedule-report' &&
          (typeof input.dueAt !== 'string' ||
            !Number.isFinite(Date.parse(input.dueAt)) ||
            Date.parse(input.dueAt) <= Date.now() ||
            Date.parse(input.dueAt) > Date.now() + 365 * 86400000)) ||
        typeof input.key !== 'string' ||
        !/^[a-zA-Z0-9_-]{16,128}$/.test(input.key)
      )
        throw new RequestError('A valid report request key is required.');
      const service = await sdk();
      if (!service.automation.registered('starter.report'))
        throw new RequestError('Report worker is not configured.', 503);
      const idempotencyKey = createHash('sha256')
        .update(JSON.stringify(['console-report', ctx.actorId, input.key]))
        .digest('hex');
      const existing = await service.store.get<Row>(ctx.tenantId, 'durable-jobs', idempotencyKey);
      const delivery = await reportDeliveryState(service, ctx, scope);
      if (!existing) assertReportDestination(service, delivery.destinationRef);
      const payload =
        existing?.type === 'starter.report' && existing.actorId === ctx.actorId
          ? existing.payload
          : { destinationRef: delivery.destinationRef, deliveryRevision: delivery.revision };
      const row = await service.automation.enqueue(ctx, {
        type: 'starter.report',
        idempotencyKey,
        payload,
        maxAttempts: setup.workflows.attempts,
        ...(input.action === 'schedule-report' && { dueAt: input.dueAt }),
      });
      res.status(202).json({ id: row.id, status: row.status });
      return;
    }
    if (input.action === 'cancel' || input.action === 'reschedule') {
      const ctx = await actor(req, 'console:jobs:submit');
      if (
        Object.keys(input).length !== (input.action === 'cancel' ? 3 : 4) ||
        typeof input.id !== 'string' ||
        typeof input.expectedDueAt !== 'string' ||
        (input.action === 'reschedule' && typeof input.dueAt !== 'string')
      )
        throw new RequestError('Invalid schedule change.');
      const row = await (
        await sdk()
      ).automation.changeSchedule(ctx, input, ['starter.report'], true);
      res.json({ id: row.id, status: row.status, dueAt: row.dueAt });
      return;
    }
    const ctx = await actor(req, 'console:jobs:retry');
    if (
      Object.keys(input).length !== 2 ||
      input.action !== 'retry' ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200
    )
      throw new RequestError('Invalid retry request.');
    const service = await sdk();
    const row = await service.automation.requeue(ctx, input.id, ['starter.report']);
    res.json({ id: row.id, status: row.status });
  });

  router.post(prefix + '/approvals', async (req, res) => {
    const ctx = await actor(req, 'console:approvals:decide');
    const input = body(req);
    if (
      Object.keys(input).length !== 2 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200 ||
      (input.decision !== 'approved' && input.decision !== 'rejected')
    )
      throw new RequestError('Invalid approval decision.');
    const service = await sdk();
    const row = await service.automation.decide(ctx, input);
    res.json({ id: scalar(row.id), decision: input.decision });
  });

  router.post(prefix + '/outbox', async (req, res) => {
    const ctx = await actor(req, 'governance:outbox');
    const input = body(req);
    if (
      input.action !== 'reconcile' ||
      Object.keys(input).some((key) => !['action', 'after'].includes(key)) ||
      (input.after !== undefined &&
        (typeof input.after !== 'string' || !input.after || input.after.length > 512))
    )
      throw new RequestError('Invalid reconciliation request.');
    const result = await (await sdk()).governance.reconcileOutbox(ctx, input.after, 50);
    res.json(result);
  });

  router.post(prefix + '/retention-requests', async (req, res) => {
    const input = body(req);
    const service = await sdk();
    if (input.action === 'request') {
      const ctx = await actor(req, 'governance:retention');
      if (
        Object.keys(input).some(
          (key) => !['action', 'collection', 'after', 'snapshotHash'].includes(key),
        ) ||
        typeof input.collection !== 'string' ||
        (input.snapshotHash !== undefined &&
          (typeof input.snapshotHash !== 'string' || !/^[a-f0-9]{64}$/.test(input.snapshotHash))) ||
        (input.after !== undefined &&
          (typeof input.after !== 'string' || !input.after || input.after.length > 512))
      )
        throw new RequestError('Invalid retention request.');
      res
        .status(201)
        .json(
          await service.governance.requestRetention(
            ctx,
            input.collection,
            input.after,
            input.snapshotHash,
          ),
        );
    } else {
      const ctx = await actor(req, 'governance:retention:review');
      if (
        Object.keys(input).length !== 2 ||
        typeof input.id !== 'string' ||
        (input.decision !== 'approved' && input.decision !== 'rejected')
      )
        throw new RequestError('Invalid retention decision.');
      res.json(await service.governance.decideRetention(ctx, input.id, input.decision));
    }
  });

  router.post(prefix + '/retention', async (req, res) => {
    const ctx = await actor(req, 'governance:retention');
    const input = body(req);
    if (
      Object.keys(input).some((key) => !['collection', 'after'].includes(key)) ||
      typeof input.collection !== 'string' ||
      (input.after !== undefined &&
        (typeof input.after !== 'string' || !input.after || input.after.length > 512))
    )
      throw new RequestError('Invalid retention preview.');
    const result = await (
      await sdk()
    ).governance.previewRetention(ctx, input.collection, input.after);
    res.json(result);
  });

  router.get(prefix + '/providers', async (req, res) => {
    await actor(req, 'console:health:read');
    const service = await sdk();
    const result = await diagnose();
    res.json({
      environment: scope.environment,
      checkedAt: new Date(result.at).toISOString(),
      configured: {
        notifications: Boolean(service.config.providers?.notifications),
        payments: Boolean(service.config.providers?.payments),
        storage: Boolean(service.config.providers?.storage),
      },
      columns: ['name', 'status'],
      items: result.items,
    });
  });

  router.get(prefix + '/realtime', async (req, res) => {
    const ctx = await actor(req, 'console:health:read');
    const service = await sdk();
    const diagnostics = service.realtime?.tenantDiagnostics(ctx.tenantId) ?? null;
    const provider = service.config.services?.operations?.collaborationDiagnostics;
    let collaboration = null;
    if (provider) {
      const data = await provider(ctx.tenantId);
      if (
        Number.isSafeInteger(data.conflicts) &&
        data.conflicts >= 0 &&
        data.conflicts <= 1000000 &&
        Number.isSafeInteger(data.windowMs) &&
        data.windowMs > 0 &&
        data.windowMs <= 86400000 &&
        Number.isFinite(Date.parse(data.capturedAt)) &&
        (data.lastConflictAt === null || Number.isFinite(Date.parse(data.lastConflictAt)))
      )
        collaboration = {
          conflicts: data.conflicts,
          windowMs: data.windowMs,
          capturedAt: data.capturedAt,
          lastConflictAt: data.lastConflictAt,
        };
    }
    res.json({
      environment: scope.environment,
      scope: 'tenant-process',
      configured: Boolean(service.realtime),
      diagnostics,
      collaboration,
    });
  });

  router.get(prefix + '/metrics', async (req, res) => {
    await actor(req, 'console:health:read');
    const snapshot = processMetrics?.();
    const keys = ['uptimeSeconds', 'heapUsedMb', 'rssMb', 'eventLoopLagP95Ms', 'totalRequests'];
    res.json({
      environment: scope.environment,
      scope: 'application-process',
      capturedAt: new Date().toISOString(),
      columns: ['name', 'value'],
      items: keys.flatMap((name) => {
        const value = snapshot?.[name];
        return typeof value === 'number' && Number.isFinite(value) && value >= 0
          ? [{ name, value }]
          : [];
      }),
    });
  });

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

  router.post(prefix + '/billing-schedules', async (req, res) => {
    const ctx = await actor(req, 'billing:write');
    const input = body(req);
    if (
      Object.keys(input).length !== 3 ||
      input.action !== 'pause' ||
      typeof input.id !== 'string' ||
      typeof input.expectedDueAt !== 'number' ||
      !Number.isSafeInteger(input.expectedDueAt) ||
      input.expectedDueAt < 0
    )
      throw new RequestError('Invalid pause request.');
    const row = await (await sdk()).recurring.pauseSchedule(ctx, input.id, input.expectedDueAt);
    res.json({ id: row.id, status: row.status, nextDueAt: input.expectedDueAt });
  });

  router.post(prefix + '/billing-quote', async (req, res) => {
    const ctx = await actor(req, 'billing:read');
    const input = body(req);
    if (
      Object.keys(input).length !== 5 ||
      typeof input.oldPlan !== 'string' ||
      typeof input.newPlan !== 'string' ||
      !input.oldPlan ||
      input.oldPlan.length > 200 ||
      !input.newPlan ||
      input.newPlan.length > 200 ||
      input.oldPlan === input.newPlan ||
      !Number.isSafeInteger(input.periodDays) ||
      Number(input.periodDays) < 1 ||
      Number(input.periodDays) > 366 ||
      !Number.isSafeInteger(input.elapsedDays) ||
      Number(input.elapsedDays) < 0 ||
      Number(input.elapsedDays) > Number(input.periodDays) ||
      !Number.isSafeInteger(input.taxBps) ||
      Number(input.taxBps) < 0 ||
      Number(input.taxBps) > 10000
    )
      throw new RequestError('Invalid fixed-period plan quote.');
    const service = await sdk();
    const oldPlan = await service.store.get<Row>(ctx.tenantId, 'plans', input.oldPlan);
    const newPlan = await service.store.get<Row>(ctx.tenantId, 'plans', input.newPlan);
    if (!oldPlan || !newPlan) throw new RequestError('Plan not found.', 404);
    if ((newPlan.availability ?? 'active') !== 'active')
      throw new RequestError('Target plan is inactive.', 409);
    if (
      typeof oldPlan.priceMinor !== 'number' ||
      typeof newPlan.priceMinor !== 'number' ||
      typeof oldPlan.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(oldPlan.currency) ||
      oldPlan.currency !== newPlan.currency
    )
      throw new RequestError('Plans must have fixed prices in the same currency.');
    const quote = quotePlanChange({
      oldMinor: oldPlan.priceMinor,
      newMinor: newPlan.priceMinor,
      periodStart: 0,
      periodEnd: Number(input.periodDays) * 86400000,
      effectiveAt: Number(input.elapsedDays) * 86400000,
      taxBps: Number(input.taxBps),
    });
    res.json({ currency: oldPlan.currency, quote, applied: false });
  });

  // Only the application-owned feature catalog is accepted. Existing unrelated feature
  // mappings are preserved. A dated proposal can be explicitly applied once due.
  router.post(prefix + '/plan-entitlement-mapping', async (req, res) => {
    const ctx = await actor(req, 'console:plans:write'),
      input = body(req);
    const service = await sdk(),
      store = service.store;
    if (!store.transaction) throw new RequestError('Transactional store required.', 503);
    const canonicalFeatures = [...setup.billing.entitlementFeatures];
    if (typeof input.planId !== 'string' || !input.planId || input.planId.length > 200)
      throw new RequestError('Invalid plan identifier.');
    const planId = input.planId;
    // Lazy activation at read time, so the dated mapping becomes effective without an operator action.
    if (input.action === 'inspect') await service.commerce.effectivePlan(ctx, planId);
    const result = await store.transaction(ctx.tenantId, async (tx) => {
      const plan = await tx.get<Row>(ctx.tenantId, 'plans', planId);
      if (!plan) throw new RequestError('Plan not found.', 404);
      if (!Array.isArray(plan.features) || plan.features.some((item) => typeof item !== 'string'))
        throw new RequestError('Invalid existing plan feature mapping.', 409);
      const current = plan.features as string[];
      const pending = await tx.get<Row>(ctx.tenantId, 'plan-entitlement-mappings', planId);
      if (input.action === 'inspect' && Object.keys(input).length === 2)
        return {
          planId,
          canonicalFeatures,
          features: current,
          revision: plan.updatedAt ?? null,
          pending:
            pending?.status === 'pending'
              ? {
                  id: pending.proposalId,
                  features: pending.features,
                  effectiveAt: pending.effectiveAt,
                }
              : null,
        };
      if (input.action === 'schedule' && Object.keys(input).length === 5) {
        if (
          !Array.isArray(input.features) ||
          input.features.length > canonicalFeatures.length ||
          new Set(input.features).size !== input.features.length ||
          input.features.some(
            (item) => typeof item !== 'string' || !canonicalFeatures.includes(item),
          ) ||
          typeof input.effectiveAt !== 'string' ||
          !Number.isFinite(Date.parse(input.effectiveAt)) ||
          new Date(input.effectiveAt).toISOString() !== input.effectiveAt ||
          Date.parse(input.effectiveAt) < Date.now() - 60000 ||
          Date.parse(input.effectiveAt) > Date.now() + 366 * 86400000
        )
          throw new RequestError(
            'Select canonical features and an effective date within one year.',
          );
        if ((plan.updatedAt ?? null) !== input.expectedRevision || pending?.status === 'pending')
          throw new RequestError('Plan changed or an unapplied mapping already exists.', 409);
        const proposed = [
          ...current.filter((item) => !canonicalFeatures.includes(item)),
          ...(input.features as string[]),
        ].sort();
        const proposalId = randomUUID(),
          effectiveAt = input.effectiveAt;
        await tx.put(ctx.tenantId, 'plan-entitlement-mappings', {
          id: planId,
          proposalId,
          features: proposed,
          expectedFeatures: [...current].sort(),
          expectedRevision: plan.updatedAt ?? null,
          effectiveAt,
          status: 'pending',
        });
        await service.audit.record(
          ctx,
          'plan.entitlements.scheduled',
          'plans',
          planId,
          { proposalId, effectiveAt },
          tx,
        );
        return { planId, proposalId, features: proposed, effectiveAt, status: 'pending' };
      }
      if (
        (input.action === 'apply' || input.action === 'discard') &&
        Object.keys(input).length === 3 &&
        typeof input.proposalId === 'string'
      ) {
        if (!pending || pending.status !== 'pending' || pending.proposalId !== input.proposalId)
          throw new RequestError('Mapping proposal changed.', 409);
        if (input.action === 'discard') {
          await tx.put(ctx.tenantId, 'plan-entitlement-mappings', {
            ...pending,
            id: planId,
            status: 'discarded',
          });
          await service.audit.record(
            ctx,
            'plan.entitlements.discarded',
            'plans',
            planId,
            undefined,
            tx,
          );
          return { planId, status: 'discarded' };
        }
        if (
          Date.parse(String(pending.effectiveAt)) > Date.now() ||
          (plan.updatedAt ?? null) !== pending.expectedRevision ||
          JSON.stringify([...current].sort()) !== JSON.stringify(pending.expectedFeatures) ||
          (plan.availability ?? 'active') !== 'active'
        )
          throw new RequestError('Mapping not yet effective or plan changed.', 409);
        await tx.put(ctx.tenantId, 'plans', {
          ...plan,
          id: planId,
          features: pending.features,
          updatedAt: new Date().toISOString(),
          entitlementEffectiveAt: pending.effectiveAt,
        });
        await tx.put(ctx.tenantId, 'plan-entitlement-mappings', {
          ...pending,
          id: planId,
          status: 'applied',
        });
        await service.audit.record(
          ctx,
          'plan.entitlements.applied',
          'plans',
          planId,
          { effectiveAt: pending.effectiveAt },
          tx,
        );
        return { planId, features: pending.features, status: 'applied' };
      }
      throw new RequestError('Invalid mapping action.');
    });
    res.set('Cache-Control', 'private, no-store').json(result);
  });

  // Refund review is persisted before any provider operation. The canonical payment service
  // owns reservations, amount bounds, idempotency and ambiguous-outcome recovery.
  router.post(prefix + '/refund-review', async (req, res) => {
    const input = body(req);
    const ctx = await actor(
      req,
      input.action === 'propose'
        ? 'console:refunds:propose'
        : input.action === 'inspect'
          ? 'console:refunds:read'
          : 'payments:refund',
    );
    const service = await sdk(),
      store = service.store;
    if (!store.transaction) throw new RequestError('Transactional store required.', 503);
    if (input.action === 'propose') {
      if (
        Object.keys(input).length !== 3 ||
        typeof input.paymentId !== 'string' ||
        !input.paymentId ||
        input.paymentId.length > 200 ||
        typeof input.amountMinor !== 'number' ||
        !Number.isSafeInteger(input.amountMinor) ||
        input.amountMinor <= 0
      )
        throw new RequestError('Invalid refund proposal.');
      const result = await store.transaction(ctx.tenantId, async (tx) => {
        const payment = await tx.get<Row>(
          ctx.tenantId,
          'verified-payments',
          input.paymentId as string,
        );
        if (
          !payment ||
          payment.status !== 'captured' ||
          typeof payment.amountMinor !== 'number' ||
          !Number.isSafeInteger(payment.amountMinor) ||
          typeof payment.currency !== 'string' ||
          typeof payment.orderId !== 'string' ||
          Number(input.amountMinor) > payment.amountMinor - Number(payment.refundReservedMinor ?? 0)
        )
          throw new RequestError(
            'No matching captured payment with sufficient refundable balance.',
            409,
          );
        const id = randomUUID(),
          expiresAt = Date.now() + 15 * 60000;
        const row = {
          id,
          paymentId: input.paymentId,
          amountMinor: input.amountMinor,
          currency: payment.currency,
          capturedMinor: payment.amountMinor,
          orderId: payment.orderId,
          provider: payment.provider ?? 'razorpay',
          requestedBy: ctx.actorId,
          expiresAt,
          status: 'pending',
        };
        await tx.put(ctx.tenantId, 'console-refund-reviews', row);
        await service.audit.record(
          ctx,
          'refund.review.proposed',
          'console-refund-reviews',
          id,
          { amountMinor: input.amountMinor },
          tx,
        );
        return {
          id,
          paymentId: row.paymentId,
          amountMinor: row.amountMinor,
          currency: row.currency,
          expiresAt: new Date(expiresAt).toISOString(),
          status: row.status,
        };
      });
      res.set('Cache-Control', 'private, no-store').json(result);
      return;
    }
    if (
      Object.keys(input).length !== 2 ||
      typeof input.id !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.id) ||
      !['inspect', 'approve', 'execute', 'recover'].includes(String(input.action))
    )
      throw new RequestError('Invalid refund review request.');
    const id = input.id;
    const review = await store.transaction(ctx.tenantId, async (tx) => {
      const row = await tx.get<Row>(ctx.tenantId, 'console-refund-reviews', id);
      if (!row) throw new RequestError('Refund review not found.', 404);
      if (input.action === 'inspect') return row;
      if (row.requestedBy === ctx.actorId)
        throw new RequestError('A separate refund operator is required.', 403);
      if (input.action === 'approve') {
        if (row.status !== 'pending' || Number(row.expiresAt) <= Date.now())
          throw new RequestError('Refund review expired or already decided.', 409);
        const payment = await tx.get<Row>(ctx.tenantId, 'verified-payments', String(row.paymentId));
        if (
          !payment ||
          payment.status !== 'captured' ||
          payment.amountMinor !== row.capturedMinor ||
          payment.currency !== row.currency ||
          payment.orderId !== row.orderId ||
          (payment.provider ?? 'razorpay') !== row.provider ||
          Number(row.amountMinor) >
            Number(payment.amountMinor) - Number(payment.refundReservedMinor ?? 0)
        )
          throw new RequestError('Payment changed; request a new review.', 409);
        const next = { ...row, id, status: 'approved', approvedBy: ctx.actorId };
        await tx.put(ctx.tenantId, 'console-refund-reviews', next);
        await service.audit.record(
          ctx,
          'refund.review.approved',
          'console-refund-reviews',
          id,
          undefined,
          tx,
        );
        return next;
      }
      if (
        row.approvedBy !== ctx.actorId ||
        !['approved', 'executing'].includes(String(row.status)) ||
        (row.status === 'approved' && Number(row.expiresAt) <= Date.now()) ||
        (input.action === 'recover' && row.status !== 'executing')
      )
        throw new RequestError('An active approved refund review is required.', 409);
      const next = { ...row, id, status: 'executing' };
      await tx.put(ctx.tenantId, 'console-refund-reviews', next);
      return next;
    });
    if (input.action === 'inspect' || input.action === 'approve') {
      res
        .set('Cache-Control', 'private, no-store')
        .json({
          id,
          paymentId: review.paymentId,
          amountMinor: review.amountMinor,
          currency: review.currency,
          status: review.status,
          expiresAt: new Date(Number(review.expiresAt)).toISOString(),
        });
      return;
    }
    const request = {
      paymentId: String(review.paymentId),
      amountMinor: Number(review.amountMinor),
      idempotencyKey: 'console-review:' + id,
    };
    const result =
      input.action === 'recover'
        ? await service.payments.reconcileRefund(ctx, request)
        : await service.payments.refund(ctx, request);
    // The SDK ledger is the source of truth, including whether a provider response is terminal.
    res
      .set('Cache-Control', 'private, no-store')
      .json({
        id,
        providerStatus: result.status,
        reviewStatus: 'executing',
        note: 'Consult refund inventory for verified settlement; a submitted request is not proof of settlement.',
      });
  });

  router.post(prefix + '/subscription-lifecycle', async (req, res) => {
    const ctx = await actor(req, 'billing:write'),
      input = body(req);
    if (
      Object.keys(input).length !== 3 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200 ||
      typeof input.expected !== 'string' ||
      !['cancel', 'resubscribe'].includes(String(input.action))
    )
      throw new RequestError('Invalid subscription lifecycle request.');
    const service = await sdk();
    if (input.action === 'cancel') {
      const row = await service.commerce.transition(ctx, input.id, 'cancelled', input.expected);
      res.json({ id: row.id, status: row.status });
      return;
    }
    const old = await service.store.get<Row>(ctx.tenantId, 'subscriptions', input.id);
    if (
      !old ||
      old.providerSubscriptionReference ||
      old.status !== 'cancelled' ||
      input.expected !== 'cancelled'
    )
      throw new RequestError('Only cancelled subscriptions may be replaced.', 409);
    // Cancelled is terminal in the canonical state machine. Create a new pending subscription instead.
    const row = await service.commerce.subscribe(ctx, {
      planId: old.planId,
      customerId: old.customerId,
      trialDays: 0,
      idempotencyKey: 'resubscribe:' + input.id,
    });
    res.json({ id: row.id, status: row.status, replaces: old.id });
  });

  router.post(prefix + '/usage-trends', async (req, res) => {
    const ctx = await actor(req, 'billing:read'),
      input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.months !== 'number' ||
      !Number.isInteger(input.months) ||
      input.months < 1 ||
      input.months > 12
    )
      throw new RequestError('Select one to twelve calendar months.');
    const service = await sdk();
    const months = input.months,
      at = new Date();
    const periods = Array.from({ length: months }, (_, index) =>
      new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - months + 1 + index, 1))
        .toISOString()
        .slice(0, 7),
    );
    const items = await Promise.all(
      periods.map(async (period) => {
        const result = await service.billing.getUsage(ctx, setup.billing.metric, period);
        return {
          ...result,
          overage: result.limit === null ? null : Math.max(0, result.quantity - result.limit),
        };
      }),
    );
    const rolling = await service.billing.getUsage(ctx, setup.billing.metric, 'monthly');
    res
      .set('Cache-Control', 'private, no-store')
      .json({
        window: { from: periods[0], to: periods[periods.length - 1] },
        metric: setup.billing.metric,
        unit: 'metric units',
        items,
        unallocatedMonthlyCounter: rolling.quantity,
        note: 'Only explicitly calendar-keyed counters contribute to calendar trends; the generic monthly counter is reported separately. Quotas reflect stored values, not historical policy revisions.',
      });
  });

  // Quote uses the actual recurring schedule, never client-supplied price or time.
  router.post(prefix + '/subscription-quote', async (req, res) => {
    const ctx = await actor(req, 'billing:write');
    const input = body(req);
    if (
      Object.keys(input).length !== 2 ||
      typeof input.id !== 'string' ||
      typeof input.planId !== 'string' ||
      !input.id ||
      !input.planId ||
      input.id.length > 200 ||
      input.planId.length > 200
    )
      throw new RequestError('Invalid subscription quote request.');
    const service = await sdk();
    if (!service.store.transaction) throw new RequestError('Transactional store required.', 503);
    const result = await service.store.transaction(ctx.tenantId, async (tx) => {
      const sub = await tx.get<Row>(ctx.tenantId, 'subscriptions', input.id as string);
      const schedule = await tx.get<Row>(ctx.tenantId, 'billing-schedules', input.id as string);
      const plan = await tx.get<Row>(ctx.tenantId, 'plans', input.planId as string);
      if (!sub || !schedule || !plan)
        throw new RequestError('Subscription, schedule or target plan not found.', 404);
      if (
        sub.status !== 'active' ||
        schedule.status !== 'active' ||
        schedule.subscriptionId !== sub.id ||
        sub.planId === plan.id ||
        (plan.availability ?? 'active') !== 'active' ||
        schedule.currency !== plan.currency ||
        typeof schedule.currency !== 'string'
      )
        throw new RequestError('Incompatible subscription or plan.', 409);
      const at = Date.now(),
        end = Number(schedule.nextDueAt),
        start = end - Number(schedule.intervalDays) * 86400000;
      if (
        !Number.isSafeInteger(end) ||
        !Number.isSafeInteger(start) ||
        at < start ||
        at >= end ||
        typeof schedule.amountMinor !== 'number' ||
        typeof plan.priceMinor !== 'number'
      )
        throw new RequestError('No valid current billing period.', 409);
      const quote = quotePlanChange({
        oldMinor: schedule.amountMinor,
        newMinor: plan.priceMinor,
        periodStart: start,
        periodEnd: end,
        effectiveAt: at,
      });
      const expected = {
        subscriptionId: sub.id,
        currentPlanId: sub.planId,
        subscriptionStatus: sub.status,
        subscriptionUpdatedAt: sub.updatedAt ?? null,
        scheduleUpdatedAt: schedule.updatedAt ?? null,
        scheduleStatus: schedule.status,
        nextDueAt: end,
        intervalDays: schedule.intervalDays,
        oldMinor: schedule.amountMinor,
        newMinor: plan.priceMinor,
        currency: schedule.currency,
        targetPlanId: plan.id,
        targetUpdatedAt: plan.updatedAt ?? null,
      };
      const id = randomUUID(),
        expiresAt = Math.min(end, at + 5 * 60000);
      const digest = createHash('sha256')
        .update(JSON.stringify(canonicalQuote([id, expected, quote, at, expiresAt])))
        .digest('hex');
      const row = {
        id,
        expected,
        quote,
        digest,
        createdAt: at,
        expiresAt,
        requestedBy: ctx.actorId,
        status: 'pending',
      };
      await tx.put(ctx.tenantId, 'subscription-change-quotes', row);
      await service.audit.record(
        ctx,
        'subscription.quote.created',
        'subscription-change-quotes',
        id,
        undefined,
        tx,
      );
      return {
        id,
        digest,
        quote,
        currency: schedule.currency,
        expiresAt: new Date(expiresAt).toISOString(),
        status: 'pending',
        applied: false,
      };
    });
    res.set('Cache-Control', 'private, no-store').json(result);
  });

  router.post(prefix + '/subscription-quote-inspect', async (req, res) => {
    const ctx = await actor(req, 'billing:read'),
      input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200
    )
      throw new RequestError('Invalid quote identifier.');
    const row = await (
      await sdk()
    ).store.get<Row>(ctx.tenantId, 'subscription-change-quotes', input.id);
    if (!row) throw new RequestError('Quote not found.', 404);
    const expected = row.expected as Row;
    res
      .set('Cache-Control', 'private, no-store')
      .json({
        id: row.id,
        digest: row.digest,
        quote: row.quote,
        currency: expected.currency,
        subscriptionId: expected.subscriptionId,
        currentPlanId: expected.currentPlanId,
        targetPlanId: expected.targetPlanId,
        expiresAt: new Date(Number(row.expiresAt)).toISOString(),
        status: row.status,
        canApprove:
          ctx.permissions?.includes('console:approvals:decide') === true &&
          row.status === 'pending' &&
          row.requestedBy !== ctx.actorId &&
          Number(row.expiresAt) > Date.now(),
      });
  });

  router.post(prefix + '/subscription-quote-approval', async (req, res) => {
    const ctx = await actor(req, 'console:approvals:decide');
    const input = body(req);
    if (
      Object.keys(input).length !== 2 ||
      typeof input.id !== 'string' ||
      input.id.length > 200 ||
      typeof input.digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(input.digest)
    )
      throw new RequestError('Invalid quote approval.');
    const service = await sdk();
    if (!service.store.transaction) throw new RequestError('Transactional store required.', 503);
    const result = await service.store.transaction(ctx.tenantId, async (tx) => {
      const row = await tx.get<Row>(ctx.tenantId, 'subscription-change-quotes', input.id as string);
      if (!row) throw new RequestError('Quote not found.', 404);
      const expected = row.expected as Row;
      const digest = createHash('sha256')
        .update(
          JSON.stringify(
            canonicalQuote([row.id, expected, row.quote, row.createdAt, row.expiresAt]),
          ),
        )
        .digest('hex');
      if (
        row.digest !== input.digest ||
        digest !== input.digest ||
        row.status !== 'pending' ||
        Number(row.expiresAt) <= Date.now() ||
        row.requestedBy === ctx.actorId
      )
        throw new RequestError(
          'Quote expired, changed, already decided or requires another operator.',
          409,
        );
      const sub = await tx.get<Row>(ctx.tenantId, 'subscriptions', String(expected.subscriptionId));
      const schedule = await tx.get<Row>(
        ctx.tenantId,
        'billing-schedules',
        String(expected.subscriptionId),
      );
      const plan = await tx.get<Row>(ctx.tenantId, 'plans', String(expected.targetPlanId));
      if (
        !sub ||
        !schedule ||
        !plan ||
        sub.planId !== expected.currentPlanId ||
        sub.status !== expected.subscriptionStatus ||
        (sub.updatedAt ?? null) !== expected.subscriptionUpdatedAt ||
        schedule.status !== expected.scheduleStatus ||
        (schedule.updatedAt ?? null) !== expected.scheduleUpdatedAt ||
        schedule.nextDueAt !== expected.nextDueAt ||
        schedule.intervalDays !== expected.intervalDays ||
        schedule.amountMinor !== expected.oldMinor ||
        schedule.currency !== expected.currency ||
        plan.priceMinor !== expected.newMinor ||
        plan.currency !== expected.currency ||
        (plan.updatedAt ?? null) !== expected.targetUpdatedAt ||
        (plan.availability ?? 'active') !== 'active'
      )
        throw new RequestError('Subscription or plan changed; request a new quote.', 409);
      await tx.put(ctx.tenantId, 'subscription-change-quotes', {
        ...row,
        id: String(row.id),
        status: 'approved',
        approvedBy: ctx.actorId,
        approvedAt: Date.now(),
      });
      await service.audit.record(
        ctx,
        'subscription.quote.approved',
        'subscription-change-quotes',
        String(row.id),
        undefined,
        tx,
      );
      return { id: row.id, status: 'approved', applied: false };
    });
    res.set('Cache-Control', 'private, no-store').json(result);
  });

  // Batch 32: invoice details are strictly projected; provider identifiers and customer PII stay server-side.
  router.post(prefix + '/invoice-detail', async (req, res) => {
    const ctx = await actor(req, 'console:invoices:read');
    const input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200
    )
      throw new RequestError('Invalid invoice identifier.');
    const service = await sdk();
    const invoice = await service.store.get<Row>(ctx.tenantId, 'invoices', input.id);
    if (!invoice) throw new RequestError('Invoice not found.', 404);
    const fields = [
      'id',
      'status',
      'currency',
      'subtotalMinor',
      'discountMinor',
      'taxMinor',
      'totalMinor',
      'createdAt',
      'paidAt',
    ];
    const detail = Object.fromEntries(fields.map((key) => [key, scalar(invoice[key])]));
    // Descriptions can contain arbitrary customer input; export only numeric line totals.
    const lines = Array.isArray(invoice.lines)
      ? invoice.lines.slice(0, 500).map((line: unknown) => {
          const row = line && typeof line === 'object' ? (line as Row) : {};
          const numeric = (value: unknown) =>
            typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
          return {
            quantity: numeric(row.quantity),
            unitMinor: numeric(row.unitMinor),
            totalMinor: numeric(row.totalMinor),
          };
        })
      : [];
    res.set('Cache-Control', 'private, no-store').json({ ...detail, lines });
  });

  router.post(prefix + '/invoice-provider-check', async (req, res) => {
    const ctx = await actor(req, 'payments:reconcile'),
      input = body(req);
    if (!ctx.permissions?.includes('console:invoices:read'))
      throw new RequestError('Invoice read permission required.', 403);
    if (
      Object.keys(input).length !== 3 ||
      typeof input.id !== 'string' ||
      typeof input.orderId !== 'string' ||
      typeof input.paymentId !== 'string' ||
      [input.id, input.orderId, input.paymentId].some((value) => !value || value.length > 200)
    )
      throw new RequestError('Invalid invoice provider check.');
    const service = await sdk();
    const invoice = await service.store.get<Row>(ctx.tenantId, 'invoices', input.id);
    const order = await service.store.get<Row>(ctx.tenantId, 'payment-orders', input.orderId);
    if (
      !invoice ||
      !order ||
      order.invoiceId !== invoice.id ||
      order.amountMinor !== invoice.totalMinor ||
      order.currency !== invoice.currency ||
      (order.paymentId && order.paymentId !== input.paymentId) ||
      (invoice.paymentId && invoice.paymentId !== input.paymentId)
    )
      throw new RequestError('Invoice and payment order do not match.', 409);
    try {
      await service.payments.reconcilePayment(ctx, {
        orderId: input.orderId,
        paymentId: input.paymentId,
      });
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      if (code === 'PAYMENT_MISMATCH' || code === 'CONFLICT' || code === 'PAYMENT_NOT_FOUND') {
        res
          .set('Cache-Control', 'private, no-store')
          .json({
            invoiceId: invoice.id,
            state: 'mismatch',
            basis: 'authenticated provider check rejected',
          });
        return;
      }
      throw cause;
    }
    const updated = await service.store.get<Row>(ctx.tenantId, 'invoices', input.id);
    res
      .set('Cache-Control', 'private, no-store')
      .json({
        invoiceId: invoice.id,
        state:
          updated?.status === 'paid' && updated.paymentId === input.paymentId
            ? 'matched'
            : 'mismatch',
        invoiceStatus: updated?.status,
        basis: 'authenticated provider reconciliation',
      });
  });

  router.post(prefix + '/invoice-reconciliation', async (req, res) => {
    const ctx = await actor(req, 'console:invoices:read');
    const input = body(req);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.id !== 'string' ||
      !input.id ||
      input.id.length > 200
    )
      throw new RequestError('Invalid invoice identifier.');
    const service = await sdk();
    if (!service.store.transaction) throw new RequestError('Transactional store required.', 503);
    const result = await service.store.transaction(ctx.tenantId, async (tx) => {
      const invoice = await tx.get<Row>(ctx.tenantId, 'invoices', input.id as string);
      if (!invoice) throw new RequestError('Invoice not found.', 404);
      if (typeof invoice.paymentId !== 'string')
        return {
          invoiceId: invoice.id,
          invoiceStatus: invoice.status,
          state:
            invoice.status === 'paid' && invoice.totalMinor !== 0
              ? 'unverified'
              : 'no-linked-payment',
        };
      const payment = await tx.get<Row>(ctx.tenantId, 'verified-payments', invoice.paymentId);
      const order =
        payment && typeof payment.orderId === 'string'
          ? await tx.get<Row>(ctx.tenantId, 'payment-orders', payment.orderId)
          : undefined;
      const matched =
        payment?.status === 'captured' &&
        payment.amountMinor === invoice.totalMinor &&
        payment.currency === invoice.currency &&
        order?.invoiceId === invoice.id &&
        order?.paymentId === invoice.paymentId &&
        order?.status === 'captured' &&
        order?.amountMinor === invoice.totalMinor &&
        order?.currency === invoice.currency &&
        order?.provider === payment?.provider;
      return {
        invoiceId: invoice.id,
        invoiceStatus: invoice.status,
        state: matched && invoice.status === 'paid' ? 'matched' : 'mismatch',
        basis: 'locally verified provider capture; no live provider polling',
      };
    });
    res.set('Cache-Control', 'private, no-store').json(result);
  });

  router.get(prefix + '/billing', async (req, res) => {
    const ctx = await actor(req, 'billing:read');
    const service = await sdk();
    res.json({
      environment: scope.environment,
      ...(await service.billing.getUsage(ctx, setup.billing.metric)),
      canWrite: ctx.permissions?.includes('billing:write') === true,
    });
  });
  router.post(prefix + '/entitlements', async (req, res) => {
    const ctx = await actor(req, 'billing:write');
    const input = body(req);
    if (
      Object.keys(input).some(
        (key) => !['feature', 'expectedRevision', 'enabled', 'expiresAt'].includes(key),
      ) ||
      (input.expiresAt !== undefined && typeof input.expiresAt !== 'string') ||
      typeof input.feature !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(input.feature) ||
      (input.expectedRevision !== null &&
        (typeof input.expectedRevision !== 'number' ||
          !Number.isSafeInteger(input.expectedRevision) ||
          input.expectedRevision < 0)) ||
      typeof input.enabled !== 'boolean'
    )
      throw new RequestError('Invalid entitlement update.');
    const result = await (
      await sdk()
    ).billing.updateEntitlement(
      ctx,
      input.feature,
      input.expectedRevision,
      input.enabled,
      input.expiresAt as string | undefined,
    );
    res.json(result);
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
      canHold: ctx.permissions?.includes('governance:hold') === true,
      canRelease:
        ctx.permissions?.includes('governance:release') === true && hold?.setBy !== ctx.actorId,
      canPreviewRetention: ctx.permissions?.includes('governance:retention') === true,
      domainExports: ctx.permissions?.includes('console:domain-export')
        ? exportCollections.filter((name) => ctx.permissions?.includes(name + ':read'))
        : [],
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
