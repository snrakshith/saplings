import {
  type AsyncSchema,
  type AuthenticatedPrincipal,
  type ErrorEnvelope,
  type ErrorMiddleware,
  type Middleware,
  type MiddlewareConfig,
  type Request,
  type Response,
  type ValidatedData,
  type ValidationSchemas,
  type IdempotencyStore,
  composeMiddleware,
  createMiddleware,
  createMiddlewarePipeline,
  errorHandler,
  validate,
} from '@saplings/middleware';
import { HttpError } from '@saplings/middleware/core';
import { requireAuth, type GatewayAssertionOptions } from '@saplings/middleware/auth';
import { MemoryCache, type CacheStore } from '@saplings/middleware/cache';
import { type SchemaOutput } from '@saplings/middleware/parsing';
import { MemoryIdempotencyStore } from '@saplings/middleware/reliability';
import { compressionMiddleware, uploadSingle } from '@saplings/middleware/express';

const schema: AsyncSchema<{ name: string }> = {
  async safeParseAsync() {
    return { success: true, data: { name: 'demo' } };
  },
};
const schemas = { body: schema } satisfies ValidationSchemas;
type Parsed = ValidatedData<typeof schemas>;
type Output = SchemaOutput<typeof schema>;
const value: Output = { name: 'demo' };
const typedHandler: Middleware<Request<Parsed>, Response> = (req, _res, next) => {
  const name: string | undefined = req.validated?.body.name;
  void name;
  // @ts-expect-error schema output must not be widened to unknown/any.
  const wrong: number | undefined = req.validated?.body.name;
  void wrong;
  next();
};
const chain: Middleware<Request<Parsed>> = composeMiddleware<Request<Parsed>>(typedHandler);
const config: MiddlewareConfig = { requestLogging: true, log: (event) => void event.correlationId };
const generic: Middleware[] = [...createMiddleware(config), requireAuth(), validate(schemas)];
const policy: Middleware = createMiddlewarePipeline({
  mode: 'protected',
  steps: [
    { name: 'authentication', phase: 'authentication', middleware: generic[1] },
    { name: 'validate', phase: 'validation', middleware: generic[2] },
    { name: 'authorization', phase: 'authorization', middleware: requireAuth() },
  ],
});
const principal: AuthenticatedPrincipal = { tenantId: 'tenant', userId: 'actor' };
const cache: CacheStore = new MemoryCache();
const idempotency: IdempotencyStore = new MemoryIdempotencyStore();
const handle: ErrorMiddleware = errorHandler(config);
const envelope: ErrorEnvelope = { error: { code: 'ERROR', message: 'Error' }, correlationId: 'id' };
const assertion: GatewayAssertionOptions = {
  verify: async () => ({ subject: 'actor' }),
  rawBody: () => new Uint8Array(),
};
const error: HttpError = new HttpError('CODE', 'Message');
const compression: Promise<Middleware> = compressionMiddleware();
const upload: Promise<Middleware> = uploadSingle('file', {
  maxBytes: 1024,
  allowedMimeTypes: ['text/plain'],
});
void [
  value,
  chain,
  policy,
  principal,
  cache,
  idempotency,
  handle,
  envelope,
  assertion,
  error,
  compression,
  upload,
];

import {
  authenticate,
  requestContext,
  getRequestContext,
  getVerifiedPrincipal,
  requireTenantMatch,
  validatedHandler,
  trustedIngress,
  csrfProtection,
  captureRawBody,
  parseJsonBody,
  negotiateContentType,
} from '@saplings/middleware';
const typedRoute: Middleware = validatedHandler(schemas, (req, _res, next) => {
  const name: string = req.validated.body.name;
  // @ts-expect-error handler receives transformed, typed schema output, not any.
  const wrong: number = req.validated.body.name;
  void [name, wrong, getVerifiedPrincipal(req), getRequestContext(req)];
  next();
});
const verifiedRoute: Middleware[] = [
  requestContext({ onContext: (context) => void context.requestId }),
  trustedIngress({ allowedHosts: ['api.example.test'] }),
  captureRawBody({ maxBytes: 1024 }),
  authenticate({ bearer: async () => ({ tenantId: 'tenant-a', userId: 'actor' }) }),
  csrfProtection({
    sessionCookieName: 'sid',
    trustedOrigins: ['https://ui.example.test'],
    verify: () => true,
  }),
  parseJsonBody(),
  requireTenantMatch(() => 'tenant-a'),
  negotiateContentType('application/json'),
  typedRoute,
];
void verifiedRoute;

import {
  type RateLimitStore,
  type PolicyBudgetOptions,
  type RequestDeadline,
  MemoryRateLimitStore,
  rateLimit,
  concurrencyLimit,
  requestDeadline,
  getRequestDeadline,
  policyBudget,
} from '@saplings/middleware/reliability';

const rateStore: RateLimitStore = new MemoryRateLimitStore(100);
const policyOptions: PolicyBudgetOptions = {
  timeoutMs: 50,
  onPolicyEvent: (event) => void event.durationMs,
};
const reliability: Middleware[] = [
  requestDeadline(1000),
  rateLimit({
    store: rateStore,
    namespace: 'app',
    route: 'projects.read',
    scope: 'principal',
    maxRequests: 10,
    windowMs: 1000,
    ...policyOptions,
  }),
  concurrencyLimit({ maxConcurrent: 20, maxPerTenant: 2, maxQueued: 10 }),
  async (req, _res, next) => {
    const current: RequestDeadline | undefined = getRequestDeadline(req);
    const value: number = await policyBudget(policyOptions)(req, 'fixture', async (signal) => {
      if (signal.aborted) throw signal.reason;
      return 1;
    });
    void [current, value];
    next();
  },
];
void reliability;

import {
  type PageInput,
  type PolicyActor,
  type RouteContract,
  getPageInput,
  meterQuota,
  pageInput,
  sendPage,
  selectApiVersion,
} from '@saplings/middleware/api';

const routeContract: RouteContract = {
  method: 'GET',
  path: '/products/:id',
  operationId: 'products.get',
  operation: { responses: { 200: { description: 'Product' } } },
};
const apiPolicy: Middleware[] = [
  selectApiVersion([{ version: '1.0.0' }], '1.0.0'),
  pageInput(),
  meterQuota(
    {
      async meter(actor: PolicyActor, metric, quantity, period, eventId) {
        const tenant: string = actor.tenantId;
        void [tenant, eventId];
        return { metric, quantity, period, limit: null };
      },
    },
    { operation: 'products.export', metric: 'requests' },
  ),
  (req, res) => {
    const page: PageInput | undefined = getPageInput(req);
    if (page) sendPage(res, { items: [{ id: 'item' }], nextCursor: null }, page);
  },
];
void [routeContract, apiPolicy];

import { cachedPublicJson, type PublicCacheOptions } from '@saplings/middleware/cache';
import { uploadMultiple, streamUpload, type QuarantinedUpload } from '@saplings/middleware/upload';
import { streamedDownload } from '@saplings/middleware/response';
import {
  auditMutation,
  createHealthChecks,
  createDrainController,
  createPolicyTelemetry,
  type AuditIntent,
} from '@saplings/middleware/operations';
import { Readable } from 'node:stream';
const publicPolicy: PublicCacheOptions = { namespace: 'api', route: 'items.list', ttlMs: 1000 };
const publicRead: Middleware = cachedPublicJson(cache, publicPolicy, async () => ({ items: [] }));
const uploadMany: Promise<Middleware> = uploadMultiple('files', {
  maxBytes: 1024,
  maxFiles: 2,
  allowedMimeTypes: ['text/plain'],
});
const uploadRaw: Middleware = streamUpload(
  {
    maxBytes: 1024,
    allowedMimeTypes: ['text/plain'],
    scan: async (file: QuarantinedUpload) => file.size > 0,
  },
  async (file) => ({ size: file.size }),
);
const download: Middleware = streamedDownload(
  () => ({ filename: 'report.txt', size: 1, open: () => Readable.from([Buffer.from('1')]) }),
  { maxBytes: 1024 },
);
const drain = createDrainController();
const health = createHealthChecks({
  isReady: drain.isReady,
  probes: [{ name: 'db', check: async () => true }],
});
const observer = createPolicyTelemetry(
  { createCounter: () => ({ add() {} }), createHistogram: () => ({ record() {} }) },
  ['audit.intent'],
);
const audit: Middleware = auditMutation(
  { intent: (e: AuditIntent) => void e.eventId, outcome: (e) => void e.status },
  { operation: 'project.create', onPolicyEvent: observer },
);
void [publicRead, uploadMany, uploadRaw, download, health, audit];
