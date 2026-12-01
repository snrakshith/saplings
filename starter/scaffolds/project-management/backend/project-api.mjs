import { createServer } from 'node:http';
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

// All principal information comes from the supplied trusted verifier, not HTTP headers or bodies.
export function createProjectApi({ sdk, authenticate, planForTenant, inboxForActor }) {
  const projects = projectService(sdk);
  const server = createServer(async (req, res) => {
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
      const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
      const actor = token && token.length <= 16384 ? await authenticate(token) : undefined;
      if (!actor?.tenantId || !actor.actorId) return reply(401, { error: 'Unauthorized' });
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
        return reply(201, await projects.create(actor, input));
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
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 5000;
  return server;
}
