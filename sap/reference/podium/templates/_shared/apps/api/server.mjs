import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createSapling, InMemoryStore } from '@saplings/sdk';
import { ResourceService } from '@saplings/sdk/tenancy';
import * as domain from '../../packages/domain/index.mjs';
import { createMockPush } from './mock-push.mjs';

const { fields, title, prepare, metered } = domain;

const digest = (value) => createHash('sha256').update(value).digest();
const collection = 'template-records';
const fail = (status, message) => Object.assign(Error(message), { status });
function json(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''))
    throw fail(415, 'JSON required');
  if (Number(req.headers['content-length'] ?? 0) > 16384) throw fail(413, 'Body too large');
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 16384) {
      req.resume();
      throw fail(413, 'Body too large');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw fail(400, 'Invalid JSON');
  }
}

/** Local reference only; configure verified identities and durable storage for deployment. */
export function createApp({ grants, store = new InMemoryStore() }) {
  if (process.env.NODE_ENV === 'production')
    throw Error('Local template runtime is not production ready');
  if (!Array.isArray(grants) || grants.length < 1 || grants.length > 20)
    throw Error('Configure explicit local grants');
  const credentials = grants.map(({ token, tenantId, actorId, canWrite }) => {
    if (
      typeof token !== 'string' ||
      !/^[A-Za-z0-9_-]{32,256}$/.test(token) ||
      typeof tenantId !== 'string' ||
      !/^[a-z][a-z0-9-]{0,63}$/.test(tenantId) ||
      typeof actorId !== 'string' ||
      !/^[a-z][a-z0-9-]{0,63}$/.test(actorId) ||
      typeof canWrite !== 'boolean'
    )
      throw Error('Invalid local grant');
    return {
      digest: digest(token),
      canWrite,
      actor: {
        tenantId,
        actorId,
        permissions: [
          collection + ':read',
          'billing:read',
          ...(canWrite ? [collection + ':write', 'billing:meter'] : []),
        ],
      },
    };
  });
  for (let index = 0; index < credentials.length; index++) {
    if (
      credentials
        .slice(0, index)
        .some((item) => timingSafeEqual(item.digest, credentials[index].digest))
    )
      throw Error('Duplicate credentials');
  }
  const sdk = createSapling({
    app: { id: '__SAPLINGS_APP_NAME__', environment: 'development' },
    providers: { store },
  });
  const records = new ResourceService(collection, sdk.store, sdk.access, sdk.audit);
  const initialized = new Map();
  const push = domain.mobilePush ? createMockPush(sdk.store) : undefined;
  if (metered) {
    for (const { actor } of credentials) {
      if (!initialized.has(actor.tenantId))
        initialized.set(
          actor.tenantId,
          sdk.billing.setQuota({ ...actor, permissions: ['billing:write'] }, 'api.requests', 1000),
        );
    }
  }
  const server = createServer(async (req, res) => {
    try {
      if (!/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(req.headers.host ?? ''))
        throw fail(403, 'Local host required');
      if (req.url === '/healthz' && req.method === 'GET')
        return json(res, 200, { status: 'ok', mode: 'local' });
      if (req.headers['x-tenant-id'] || req.headers['x-saplings-tenant'])
        throw fail(400, 'Tenant identity is derived from authentication');
      const header = req.headers.authorization ?? '';
      const candidate = /^Bearer [A-Za-z0-9_-]{32,256}$/.test(header)
        ? digest(header.slice(7))
        : undefined;
      const grant =
        candidate && credentials.find((item) => timingSafeEqual(item.digest, candidate));
      if (!grant) throw fail(401, 'Authentication required');
      const actor = grant.actor;
      if (req.url === '/api/session' && req.method === 'GET')
        return json(res, 200, { tenantId: actor.tenantId, actorId: actor.actorId });
      if (push && req.url === '/api/mobile-config' && req.method === 'GET')
        return json(res, 200, { taskCapture: grant.canWrite, simulatedPush: grant.canWrite });
      if (push && req.url === '/api/push' && req.method === 'POST') {
        if (!grant.canWrite) throw fail(403, 'Write permission required');
        const input = await readBody(req);
        return json(res, 200, await push.execute(actor, input));
      }
      if (metered) await initialized.get(actor.tenantId);
      if (req.url === '/api/schema' && req.method === 'GET')
        return json(res, 200, { title, fields, canWrite: grant.canWrite });
      if (req.url === '/api/records' && req.method === 'GET')
        return json(
          res,
          200,
          metered
            ? [await sdk.billing.getUsage(actor, 'api.requests')]
            : await records.list(actor, { limit: 100 }),
        );
      if (req.url === '/api/records' && req.method === 'POST') {
        if (!grant.canWrite) throw fail(403, 'Write permission required');
        const key = req.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(key))
          throw fail(400, 'Valid idempotency key required');
        const input = await readBody(req);
        let value;
        try {
          value = prepare(input);
        } catch {
          throw fail(400, 'Invalid category input');
        }
        if (metered)
          return json(
            res,
            200,
            await sdk.billing.meter(actor, 'api.requests', value.quantity, 'monthly', key),
          );
        return json(res, 201, await records.create(actor, { input, result: value }, key));
      }
      throw fail(404, 'Not found');
    } catch (error) {
      const status = error?.statusCode ?? error?.status ?? 500;
      if (!res.headersSent)
        json(res, status >= 400 && status < 500 ? status : 500, {
          error: status >= 400 && status < 500 ? error.message : 'Request failed',
        });
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  server.maxConnections = 32;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV === 'production')
    throw Error('Local template runtime is not production ready');
  const grants = [
    { token: process.env.DEMO_OWNER_TOKEN, tenantId: 'north', actorId: 'owner', canWrite: true },
    { token: process.env.DEMO_VIEWER_TOKEN, tenantId: 'south', actorId: 'viewer', canWrite: false },
  ];
  const port = Number(process.env.PORT ?? '3000');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');
  const server = createApp({ grants }).listen(port, '127.0.0.1');
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
