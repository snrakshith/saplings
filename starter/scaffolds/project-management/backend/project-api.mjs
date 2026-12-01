import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { projectService } from './projects.mjs';

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw Object.assign(new Error('JSON required'), { status: 415 });
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw Object.assign(new Error('Body too large'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

// Bounded labels: never use the raw URL, IDs or query parameters in telemetry.
export function projectRoute(req) {
  const route = req.url?.split('?')[0];
  if (/^\/api\/billing\/terms\/[a-f0-9-]{36}$/.test(route ?? '')) return '/api/billing/terms/:id';
  if (/^\/api\/projects\/[a-f0-9-]{36}$/.test(route ?? '')) return '/api/projects/:id';
  return [
    '/health',
    '/ready',
    '/api/session',
    '/api/auth/config',
    '/api/auth/login',
    '/api/auth/callback',
    '/api/auth/logout',
    '/api/projects',
    '/api/audit',
    '/api/billing',
    '/api/billing/trial',
    '/api/billing/schedule',
    '/api/billing/mandate/start',
    '/api/billing/mandate/complete',
    '/api/billing/cancel',
    '/api/webhooks/stripe',
    '/api/notifications',
    '/api/notifications/test',
  ].includes(route)
    ? route
    : undefined;
}

// All principal information comes from the supplied trusted verifier, not HTTP headers or bodies.
export function createProjectApi({
  sdk,
  authenticate,
  planForTenant,
  inboxForActor,
  rateState,
  requireIdempotencyKey = false,
  instrument,
  browserSession,
  developmentSignIn = false,
  billing,
}) {
  const projects = projectService(sdk);
  const handle = async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === 'GET' && req.url === '/health') return reply(200, { status: 'ok' });
      if (req.method === 'GET' && req.url === '/ready') {
        const ready = await sdk.readiness();
        return reply(ready.status === 'ready' ? 200 : 503, { status: ready.status });
      }
      if (req.method === 'GET' && req.url === '/api/auth/config')
        return reply(200, {
          mode: browserSession ? 'browser' : developmentSignIn ? 'development' : 'disabled',
        });
      if (req.url?.startsWith('/api/auth/'))
        return browserSession
          ? await browserSession.handle(req, res, reply)
          : reply(404, { error: 'Not found' });
      if (req.method === 'POST' && req.url === '/api/webhooks/stripe')
        return billing
          ? reply(200, await billing.receive(req))
          : reply(404, { error: 'Not found' });
      const bearer = req.headers.authorization;
      if (
        !bearer &&
        browserSession &&
        !['GET', 'HEAD'].includes(req.method) &&
        req.headers.origin !== browserSession.origin
      )
        return reply(403, { error: 'Forbidden' });
      const token = bearer
        ? bearer.match(/^Bearer ([^\s]+)$/i)?.[1]
        : await browserSession?.accessToken(req);
      const actor = token && token.length <= 16384 ? await authenticate(token) : undefined;
      if (!actor?.tenantId || !actor.actorId) return reply(401, { error: 'Unauthorized' });
      if (rateState) {
        const key = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
        let windows;
        try {
          windows = await Promise.all([
            rateState.increment('project:actor:' + key([actor.tenantId, actor.actorId]), 60000),
            rateState.increment('project:tenant:' + key([actor.tenantId]), 60000),
          ]);
        } catch {
          return reply(503, { error: 'Rate policy unavailable' });
        }
        const blocked = windows.filter((window, i) => window.count > (i === 0 ? 120 : 1200));
        if (blocked.length) {
          res.setHeader(
            'Retry-After',
            Math.max(
              1,
              Math.ceil((Math.max(...blocked.map((w) => w.resetAt)) - Date.now()) / 1000),
            ),
          );
          return reply(429, { error: 'Rate limit exceeded' });
        }
      }
      if (req.method === 'GET' && req.url === '/api/session')
        return reply(200, {
          tenantId: actor.tenantId,
          actorId: actor.actorId,
          permissions: actor.permissions,
        });
      if (req.method === 'GET' && req.url === '/api/projects')
        return reply(200, await projects.list(actor));
      if (req.method === 'POST' && req.url === '/api/projects') {
        const input = await readJson(req);
        if (
          Object.keys(input).some((key) => key !== 'name') ||
          typeof input.name !== 'string' ||
          !input.name.trim() ||
          input.name.trim().length > 120
        )
          return reply(400, { error: 'Invalid project name' });
        await sdk.authorize(actor, 'projects:write');
        const key = req.headers['idempotency-key'];
        if (requireIdempotencyKey && key === undefined)
          return reply(400, { error: 'Idempotency key required' });
        if (key !== undefined && (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(key)))
          return reply(400, { error: 'Invalid idempotency key' });
        return reply(201, await projects.create(actor, input, key));
      }
      const projectId = req.url?.match(/^\/api\/projects\/([a-f0-9-]{36})$/)?.[1];
      if (req.method === 'GET' && projectId) {
        const project = await projects.read(actor, projectId);
        return project ? reply(200, project) : reply(404, { error: 'Not found' });
      }
      if (req.method === 'GET' && req.url === '/api/audit') {
        await sdk.authorize(actor, 'audit:read');
        const events = await sdk.audit.list(actor, 100);
        return reply(
          200,
          events.map(({ id, at, action, resourceType }) => ({ id, at, action, resourceType })),
        );
      }
      if (req.method === 'GET' && req.url === '/api/billing') {
        await sdk.authorize(actor, 'billing:read');
        const usage = await sdk.billing.getUsage(actor, 'projects');
        const subscriptions = await sdk.store.list(actor.tenantId, 'subscriptions');
        return reply(200, {
          usage,
          recurringEnabled: Boolean(billing),
          onboardingEnabled: Boolean(billing?.onboardingEnabled),
          subscriptions: subscriptions
            .slice(0, 100)
            .map(({ id, status, trialEndsAt }) => ({ id, status, trialEndsAt })),
        });
      }
      if (req.method === 'POST' && req.url === '/api/billing/trial') {
        await sdk.authorize(actor, 'billing:write');
        const planId = await planForTenant(actor.tenantId);
        if (!planId) return reply(503, { error: 'Trial plan not configured' });
        const sub = await sdk.commerce.subscribe(actor, {
          planId,
          customerId: actor.tenantId,
          trialDays: 14,
          idempotencyKey: 'initial-trial',
        });
        return reply(200, { id: sub.id, status: sub.status, trialEndsAt: sub.trialEndsAt });
      }
      if (
        req.method === 'GET' &&
        req.url?.startsWith('/api/billing/terms/')
      ) {
        await sdk.authorize(actor, 'billing:write');
        if (!billing?.onboardingEnabled) return reply(404, { error: 'Not found' });
        return reply(200, await billing.terms(actor, req.url.slice('/api/billing/terms/'.length)));
      }
      if (
        req.method === 'POST' &&
        ['/api/billing/mandate/start', '/api/billing/mandate/complete'].includes(req.url)
      ) {
        await sdk.authorize(actor, 'billing:write');
        if (!billing?.onboardingEnabled) return reply(503, { error: 'Mandate onboarding disabled' });
        const input = await readJson(req);
        const result =
          req.url === '/api/billing/mandate/start'
            ? await billing.startMandate(actor, input, req.headers['idempotency-key'])
            : await billing.completeMandate(actor, input);
        return reply(200, result);
      }
      if (
        req.method === 'POST' &&
        ['/api/billing/schedule', '/api/billing/cancel'].includes(req.url)
      ) {
        await sdk.authorize(actor, 'billing:write');
        if (!billing) return reply(503, { error: 'Recurring billing not configured' });
        const input = await readJson(req);
        if (Object.keys(input).length !== 1 || typeof input.id !== 'string')
          return reply(400, { error: 'Subscription ID required' });
        const result =
          req.url === '/api/billing/schedule'
            ? await billing.schedule(sdk, actor, input.id)
            : await billing.cancel(sdk, actor, input.id);
        return reply(200, result);
      }
      if (req.method === 'GET' && req.url === '/api/notifications') {
        await sdk.authorize(actor, 'notifications:read');
        return reply(200, await inboxForActor(actor));
      }
      if (req.method === 'POST' && req.url === '/api/notifications/test') {
        await sdk.authorize(actor, 'notifications:write');
        return reply(
          202,
          await sdk.notifications.send(actor, {
            channel: 'inapp',
            to: actor.actorId,
            body: 'Project workspace notification',
          }),
        );
      }
      return reply(404, { error: 'Not found' });
    } catch (error) {
      const status = Number(error?.statusCode ?? error?.status);
      if (!res.headersSent && !res.destroyed)
        reply([400, 401, 403, 404, 409, 413, 415, 429, 503].includes(status) ? status : 500, {
          error: 'Request failed',
        });
    }
  };
  const server = createServer((req, res) => {
    res.setHeader('X-Request-ID', randomUUID());
    if (instrument) instrument(req, res, () => void handle(req, res));
    else void handle(req, res);
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 5000;
  return server;
}
