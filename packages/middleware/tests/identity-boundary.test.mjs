import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import express from 'express';
import {
  requestContext,
  getRequestContext,
  correlationId,
  getVerifiedPrincipal,
  adoptVerifiedIdentity,
  authenticate,
  requireVerifiedAuth,
  requireTenant,
  requireActiveTenant,
  requireTenantMatch,
  requireRoles,
  requireVerifiedPermissions,
  requirePermissions,
  requireScopes,
  authorizeResource,
  requireOwnership,
  trustedIngress,
  getIngressContext,
  captureRawBody,
  getRawBody,
  getCapturedTarget,
  parseJsonBody,
  parseFormBody,
  validatedHandler,
  validate,
  browserSecurity,
  csrfProtection,
  requireMethod,
  negotiateContentType,
  getNegotiatedContentType,
  noStore,
  requireGatewayAssertion,
  composeMiddleware,
  errorHandler,
  rateLimit,
  MemoryRateLimitStore,
} from '@saplings/middleware';

const actor = {
  tenantId: 'tenant-a',
  userId: 'actor-a',
  roles: ['writer'],
  permissions: ['project:write'],
  scopes: ['write'],
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const verify = async (credential) => (credential === 'valid' ? actor : undefined);
const authentication = authenticate({
  bearer: verify,
  apiKey: verify,
  service: verify,
  session: { cookieName: 'sid', verify },
});
const respond = (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      context: getRequestContext(req),
      principal: getVerifiedPrincipal(req),
      ingress: getIngressContext(req),
      body: req.body,
      raw: getRawBody(req)?.toString(),
      media: getNegotiatedContentType(req),
    }),
  );
};
async function serverFor(handler, run) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run('http://127.0.0.1:' + server.address().port);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
const serve =
  (...steps) =>
  (req, res) =>
    composeMiddleware(...steps)(req, res, (error) =>
      error ? errorHandler()(error, req, res, () => res.destroy()) : respond(req, res),
    );
async function errorCode(response, status, code) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.error.code, code);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return body;
}
const reqHost = 'app.example.test';
const headers = { host: reqHost, authorization: 'Bearer valid' };
const direct = (middleware, req, res = { setHeader() {} }) =>
  new Promise((resolve) => middleware(req, res, resolve));

test('request context initializes before early errors, ignores client ID, and preserves concurrent ALS/principal metadata', async () => {
  const seen = [];
  const context = requestContext({
    trustedRequestId: (req) => req.headers['x-fixture-trusted-id'],
    onContext: (metadata, _req, res) => {
      res.locals = { requestId: metadata.requestId };
    },
  });
  await serverFor(
    serve(context, correlationId(), authentication, async (req, res, next) => {
      const before = getRequestContext();
      await sleep(req.url === '/one' ? 15 : 1);
      const after = getRequestContext();
      seen.push([before, after, res.locals.requestId, req.sapling.correlationId]);
      next();
    }),
    async (url) => {
      const requests = await Promise.all([
        fetch(url + '/one', {
          headers: {
            authorization: 'Bearer valid',
            'x-request-id': 'forged',
            'x-fixture-trusted-id': 'trusted-one',
          },
        }),
        fetch(url + '/two', {
          headers: {
            authorization: 'Bearer valid',
            'x-request-id': 'forged',
            'x-fixture-trusted-id': 'trusted-two',
          },
        }),
      ]);
      for (const [index, res] of requests.entries()) {
        const id = index ? 'trusted-two' : 'trusted-one';
        assert.equal(res.headers.get('x-request-id'), id);
        const body = await res.json();
        assert.equal(body.context.requestId, id);
        assert.equal(body.context.actorId, 'actor-a');
        assert.equal(body.context.tenantId, 'tenant-a');
      }
      const rejected = await fetch(url, { headers: { 'x-request-id': 'forged' } });
      assert.notEqual(rejected.headers.get('x-request-id'), 'forged');
      assert.equal(
        (await errorCode(rejected, 401, 'UNAUTHENTICATED')).correlationId,
        rejected.headers.get('x-request-id'),
      );
    },
  );
  for (const [before, after, local, correlation] of seen) {
    assert.deepEqual(before, after);
    assert.equal(before.requestId, local);
    assert.equal(before.requestId, correlation);
  }
  assert.equal(getRequestContext(), undefined);
});

test('all credential schemes verify explicitly; ambiguity, oversized values, duplicate cookies, bad schemes and provider outage deny', async () => {
  await serverFor(serve(requestContext(), authentication, requireVerifiedAuth()), async (url) => {
    for (const [kind, credential] of [
      ['bearer', { authorization: 'Bearer valid' }],
      ['apiKey', { 'x-api-key': 'valid' }],
      ['apiKey', { authorization: 'ApiKey valid' }],
      ['service', { authorization: 'Service valid' }],
      ['session', { cookie: 'other=ignored; sid=valid' }],
    ]) {
      const response = await fetch(url, { headers: credential });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).principal.credentialKind, kind);
    }
    for (const credential of [
      { authorization: 'Bearer valid', 'x-api-key': 'valid' },
      { authorization: 'Bearer valid', cookie: 'sid=valid' },
      { cookie: 'sid=valid; sid=valid' },
      { authorization: 'Bearer valid', 'x-sapling-assertion': 'gateway' },
    ])
      await errorCode(await fetch(url, { headers: credential }), 401, 'AMBIGUOUS_CREDENTIALS');
    for (const credential of [
      { authorization: 'Basic valid' },
      { authorization: 'Bearer wrong' },
      { authorization: 'Bearer ' + 'a'.repeat(8193) },
    ])
      await errorCode(await fetch(url, { headers: credential }), 401, 'UNAUTHENTICATED');
  });
  await serverFor(
    serve(
      authenticate({
        bearer: async () => {
          throw new Error('provider secret');
        },
      }),
    ),
    async (url) => {
      const body = await errorCode(
        await fetch(url, { headers: { authorization: 'Bearer valid' } }),
        503,
        'AUTH_PROVIDER_UNAVAILABLE',
      );
      assert.doesNotMatch(JSON.stringify(body), /provider secret/);
    },
  );
  const forged = { headers: {}, sapling: { tenantId: 'tenant-a', userId: 'actor-a' } };
  assert.equal((await direct(requireVerifiedAuth(), forged)).statusCode, 401);
  assert.equal((await direct(authentication, forged)).statusCode, 401);
  assert.equal(forged.sapling, undefined);
  assert.throws(() => authenticate({}), /verifier/);
});

test('tenant, roles, permissions, scopes and resource/ownership guards deny forged or cross-tenant values', async () => {
  const req = { headers: {}, sapling: { tenantId: 'injected', userId: 'injected' } };
  adoptVerifiedIdentity(req, actor);
  // Mutating the convenience request object cannot elevate an immutable verified principal.
  req.sapling.permissions.push('admin');
  req.sapling.tenantId = 'tenant-b';
  assert.equal(await direct(requireTenant(), req), undefined);
  assert.equal(await direct(requireRoles('writer'), req), undefined);
  assert.equal(await direct(requireVerifiedPermissions('project:write'), req), undefined);
  assert.equal(await direct(requireScopes('write'), req), undefined);
  assert.equal((await direct(requirePermissions('admin'), req)).statusCode, 403);
  assert.equal((await direct(requireVerifiedPermissions('admin'), req)).statusCode, 403);
  assert.equal((await direct(requireRoles('admin'), req)).statusCode, 403);
  assert.equal((await direct(requireScopes('admin'), req)).statusCode, 403);
  assert.equal(
    (
      await direct(
        requireActiveTenant(async () => false),
        req,
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await direct(
        requireActiveTenant(async () => {
          throw Error('store outage');
        }),
        req,
      )
    ).statusCode,
    503,
  );
  assert.equal(
    await direct(
      requireActiveTenant(async (tenant) => tenant === 'tenant-a'),
      req,
    ),
    undefined,
  );
  assert.equal(
    (
      await direct(
        requireTenantMatch(() => 'tenant-b'),
        req,
      )
    ).statusCode,
    403,
  );
  assert.equal(
    await direct(
      requireTenantMatch(() => 'tenant-a'),
      req,
    ),
    undefined,
  );
  let called = false;
  const denied = authorizeResource(
    () => ({ tenantId: 'tenant-b', id: 'resource' }),
    () => {
      called = true;
      return true;
    },
  );
  assert.equal((await direct(denied, req)).statusCode, 403);
  assert.equal(called, false);
  assert.equal(
    await direct(
      requireOwnership(() => ({ tenantId: 'tenant-a', id: 'resource', ownerId: 'actor-a' })),
      req,
    ),
    undefined,
  );
  assert.equal(
    (
      await direct(
        requireOwnership(() => ({ tenantId: 'tenant-a', id: 'resource', ownerId: 'other' })),
        req,
      )
    ).statusCode,
    403,
  );
  assert.throws(
    () => adoptVerifiedIdentity(req, { ...actor, tenantId: '__sapling_admin' }),
    /Invalid verified identity/,
  );
  assert.equal(getVerifiedPrincipal(req), undefined);
});

// Node's Fetch implementation may normalize/replace Host. Exercise real HTTP with explicit Host.
function rawFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      url,
      { method: options.method ?? 'GET', headers: options.headers },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve(
            new Response(Buffer.concat(chunks), { status: res.statusCode, headers: res.headers }),
          ),
        );
        res.on('error', reject);
      },
    );
    request.on('error', reject);
    if (options.body !== undefined)
      request.setHeader('Content-Length', Buffer.byteLength(options.body));
    request.end(options.body);
  });
}

test('trusted ingress accepts only exact host and explicitly trusted single proxy with bounded framing', async () => {
  await serverFor(
    serve(requestContext(), trustedIngress({ allowedHosts: [reqHost], maxBodyBytes: 64 })),
    async (url) => {
      const good = await rawFetch(url, { headers });
      assert.equal(good.status, 200);
      assert.equal((await good.json()).ingress.clientIP, '127.0.0.1');
      await errorCode(
        await rawFetch(url, { headers: { host: 'attacker.example.test' } }),
        400,
        'HOST_NOT_ALLOWED',
      );
      await errorCode(
        await rawFetch(url, { headers: { ...headers, 'x-forwarded-for': '203.0.113.9' } }),
        400,
        'UNTRUSTED_PROXY',
      );
      await errorCode(
        await rawFetch(url, { headers: { ...headers, 'x-sapling-tenant': 'forged' } }),
        400,
        'UNTRUSTED_IDENTITY_HEADER',
      );
      await errorCode(
        await rawFetch(url, { method: 'POST', headers, body: 'x'.repeat(65) }),
        413,
        'PAYLOAD_TOO_LARGE',
      );
    },
  );
  await serverFor(
    serve(trustedIngress({ allowedHosts: [reqHost], trustedProxies: ['127.0.0.1'] })),
    async (url) => {
      const forwarded = {
        ...headers,
        'x-forwarded-for': '203.0.113.9',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': reqHost,
      };
      assert.deepEqual((await (await rawFetch(url, { headers: forwarded })).json()).ingress, {
        clientIP: '203.0.113.9',
        host: reqHost,
        protocol: 'https',
        trustedProxy: true,
      });
      await errorCode(
        await rawFetch(url, {
          headers: { ...forwarded, 'x-forwarded-for': '203.0.113.9, 192.0.2.1' },
        }),
        400,
        'INVALID_FORWARDED_IP',
      );
      await errorCode(
        await rawFetch(url, { headers: { ...forwarded, forwarded: 'for=203.0.113.9' } }),
        400,
        'AMBIGUOUS_FORWARDING',
      );
    },
  );
  const policy = trustedIngress({ allowedHosts: [reqHost] });
  const fake = {
    headers: { host: reqHost, authorization: 'Bearer valid' },
    rawHeaders: ['Host', reqHost, 'Authorization', 'Bearer valid', 'Authorization', 'Bearer other'],
    socket: { remoteAddress: '127.0.0.1' },
  };
  assert.equal((await direct(policy, fake)).code, 'AMBIGUOUS_HEADER');
  assert.equal(
    (
      await direct(policy, {
        ...fake,
        headers: { host: reqHost, 'content-length': '1', 'transfer-encoding': 'chunked' },
        rawHeaders: [],
      })
    ).code,
    'AMBIGUOUS_FRAMING',
  );
});

test('bounded raw capture accepts chunked input and rejects oversized actual stream, compression, malformed JSON and repeat parsing', async () => {
  const capture = captureRawBody({ maxBytes: 64, timeoutMs: 200 });
  const chunks = async (url, parts) =>
    new Promise((resolve, reject) => {
      const req = httpRequest(
        url,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' },
        },
        (res) => {
          const buffers = [];
          res.on('data', (part) => buffers.push(part));
          res.on('end', () =>
            resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(buffers)) }),
          );
          res.on('error', reject);
        },
      );
      req.on('error', reject);
      for (const part of parts) req.write(part);
      req.end();
    });
  await serverFor(serve(requestContext(), capture, parseJsonBody()), async (url) => {
    assert.deepEqual((await chunks(url, ['{"name":', '"x"}'])).body.body, { name: 'x' });
    const oversized = await chunks(url, ['{"name":"', 'x'.repeat(80), '"}']);
    assert.equal(oversized.status, 413);
    assert.equal(oversized.body.error.code, 'PAYLOAD_TOO_LARGE');
    await errorCode(
      await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
        body: '{}',
      }),
      415,
      'UNSUPPORTED_CONTENT_ENCODING',
    );
    for (const body of ['{"a":', '{"__proto__":{}}', '{"n":1e999}']) {
      await errorCode(
        await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body }),
        400,
        'INVALID_BODY',
      );
    }
    await errorCode(
      await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=latin1' },
        body: '{}',
      }),
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    );
    await errorCode(
      await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: Uint8Array.of(0xc3, 0x28),
      }),
      400,
      'INVALID_BODY',
    );
  });
  await serverFor(serve(capture, capture), async (url) => {
    await errorCode(
      await fetch(url, { method: 'POST', body: 'abc' }),
      400,
      'BODY_ALREADY_CAPTURED',
    );
  });
  await serverFor(serve(capture, parseJsonBody(), parseJsonBody()), async (url) => {
    await errorCode(
      await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      }),
      400,
      'BODY_ALREADY_PARSED',
    );
  });
});

test('empty raw bodies, form limits and malformed encodings; prior consumption cannot be verified as empty', async () => {
  const capture = captureRawBody({ maxBytes: 128 });
  await serverFor(serve(capture), async (url) =>
    assert.equal((await (await fetch(url)).json()).raw, ''),
  );
  await serverFor(
    serve(capture, parseFormBody({ maxFields: 2, maxFieldBytes: 12 })),
    async (url) => {
      const post = (body) =>
        fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8' },
          body,
        });
      assert.deepEqual((await (await post('one=a+b&two=%C3%A9')).json()).body, {
        one: 'a b',
        two: 'é',
      });
      for (const bad of ['x=%GG', 'x=1&x=2', 'x=1&y=2&z=3', '__proto__=x', 'x=1234567890123'])
        await errorCode(await post(bad), 400, 'INVALID_BODY');
    },
  );
  await serverFor(
    serve((req, _res, next) => {
      req.resume();
      req.once('end', next);
    }, capture),
    async (url) => {
      await errorCode(
        await fetch(url, { method: 'POST', body: 'already-read' }),
        400,
        'BODY_ALREADY_CONSUMED',
      );
    },
  );
});

test('typed validation preserves transforms and clears failed data without returning sensitive issue messages', async () => {
  const schema = {
    async safeParseAsync(value) {
      return typeof value === 'string'
        ? { success: true, data: value.trim().length }
        : {
            success: false,
            error: {
              issues: [
                {
                  code: 'invalid_string',
                  path: ['value'],
                  message: 'secret-input',
                  input: 'secret-input',
                },
              ],
            },
          };
    },
  };
  const success = { headers: {}, body: ' typed ', query: 'ok', params: 'path' };
  assert.equal(
    await direct(validate({ body: schema, query: schema, params: schema }), success),
    undefined,
  );
  assert.deepEqual(success.validated, { body: 5, query: 2, params: 4 });
  const request = { headers: {}, body: null, validated: { forged: true } };
  const error = await direct(validate({ body: schema }), request);
  assert.equal(error.statusCode, 422);
  assert.equal(request.validated, undefined);
  assert.doesNotMatch(JSON.stringify(error.details), /secret-input/);
  assert.deepEqual(error.details.issues, [
    { code: 'invalid_string', path: ['[field]'], message: 'Invalid value' },
  ]);
  const exposed = await direct(validate({ body: schema }, { publicFieldNames: ['value'] }), {
    headers: {},
    body: null,
  });
  assert.equal(exposed.details.issues[0].path[0], 'value');
  assert.throws(() => validate({ unknown: schema }), /target/);
  let called = false;
  await serverFor(
    serve(
      (req, _res, next) => {
        req.body = req.headers['x-fixture'];
        next();
      },
      validatedHandler({ body: schema }, (req, res) => {
        called = true;
        res.end(JSON.stringify(req.validated));
      }),
    ),
    async (url) => {
      await errorCode(await fetch(url), 422, 'VALIDATION_ERROR');
      assert.equal(called, false);
      assert.deepEqual(await (await fetch(url, { headers: { 'x-fixture': 'test' } })).json(), {
        body: 4,
      });
      assert.equal(called, true);
    },
  );
});

test('exact CORS/preflight policies delegate security middleware and reject requests before execution', async () => {
  const origin = 'https://ui.example.test';
  let defender = 0;
  let executed = 0;
  const security = browserSecurity({
    allowedOrigins: [origin],
    allowedMethods: ['GET', 'POST'],
    allowedHeaders: ['authorization', 'content-type', 'x-csrf-token'],
    allowCredentials: true,
    headers: (_req, res, next) => {
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Access-Control-Allow-Origin', '*');
      next();
    },
    preflight: (_req, _res, next) => {
      defender++;
      next();
    },
  });
  await serverFor(
    serve(security, (_req, _res, next) => {
      executed++;
      next();
    }),
    async (url) => {
      const preflight = await fetch(url, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'Authorization, Content-Type',
        },
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
      assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
      assert.match(
        preflight.headers.get('vary'),
        /Accept-Encoding.*Origin.*Access-Control-Request-Method/,
      );
      assert.equal(executed, 0);
      const denied = await fetch(url, { headers: { origin: 'https://evil.example.test' } });
      assert.equal(denied.headers.get('access-control-allow-origin'), null);
      await errorCode(denied, 403, 'CORS_DENIED');
      await errorCode(
        await fetch(url, {
          method: 'OPTIONS',
          headers: { origin, 'access-control-request-method': 'DELETE' },
        }),
        403,
        'CORS_DENIED',
      );
      await errorCode(
        await fetch(url, {
          method: 'OPTIONS',
          headers: {
            origin,
            'access-control-request-method': 'POST',
            'access-control-request-headers': 'x-forbidden',
          },
        }),
        403,
        'CORS_DENIED',
      );
      const good = await fetch(url, { headers: { origin } });
      assert.equal(good.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(good.status, 200);
      assert.equal(executed, 1);
      assert.equal(defender, 2);
    },
  );
  assert.throws(
    () => browserSecurity({ allowedOrigins: ['*'], allowedMethods: ['GET'] }),
    /origins/,
  );
});

test('CSRF checks cookie-authenticated unsafe methods, does not require token for bearer-only calls', async () => {
  const origin = 'https://ui.example.test';
  const csrf = csrfProtection({
    sessionCookieName: 'sid',
    trustedOrigins: [origin],
    verify: (_req, token) => token === 'x'.repeat(32),
  });
  await serverFor(serve(authentication, csrf), async (url) => {
    const post = (values) => fetch(url, { method: 'POST', headers: values });
    await errorCode(await post({ cookie: 'sid=valid', origin }), 403, 'CSRF_DENIED');
    await errorCode(
      await post({
        cookie: 'sid=valid',
        origin: 'https://evil.example.test',
        'x-csrf-token': 'x'.repeat(32),
      }),
      403,
      'CSRF_DENIED',
    );
    assert.equal(
      (await post({ cookie: 'sid=valid', origin, 'x-csrf-token': 'x'.repeat(32) })).status,
      200,
    );
    assert.equal((await post({ authorization: 'Bearer valid' })).status, 200);
    assert.equal((await fetch(url, { headers: { cookie: 'sid=valid' } })).status, 200);
  });
});

test('media negotiation and method policy handle exact veto, preference and no-store early errors', async () => {
  let executed = 0;
  await serverFor(
    serve(
      noStore(),
      requireMethod('GET', 'HEAD'),
      negotiateContentType('application/json', 'text/plain'),
      (_req, _res, next) => {
        executed++;
        next();
      },
    ),
    async (url) => {
      const method = await fetch(url, { method: 'POST' });
      assert.equal(method.headers.get('allow'), 'GET, HEAD');
      await errorCode(method, 405, 'METHOD_NOT_ALLOWED');
      const unacceptable = await fetch(url, {
        headers: { accept: 'application/json;q=0, text/plain;q=0, */*;q=1' },
      });
      await errorCode(unacceptable, 406, 'NOT_ACCEPTABLE');
      assert.equal(executed, 0);
      const response = await fetch(url, {
        headers: { accept: 'application/json;q=0, text/*;q=0.8, */*;q=1' },
      });
      assert.equal(response.headers.get('vary'), 'Accept');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal((await response.json()).media, 'text/plain');
      assert.equal(executed, 1);
    },
  );
});

test('gateway defaults to captured bytes/original Express mount target and rejects ambiguous credentials and replay', async () => {
  const used = new Set();
  const app = express();
  app.use(
    '/gateway',
    requestContext(),
    rateLimit({
      store: new MemoryRateLimitStore(),
      namespace: 'loopback-test',
      route: 'gateway.assertion',
      scope: 'route',
      maxRequests: 50,
      windowMs: 60_000,
    }),
    captureRawBody({ maxBytes: 64 }),
    requireGatewayAssertion({
      async verify(token, request) {
        if (
          token !== 'signed' ||
          used.has(token) ||
          request.target !== '/gateway/orders?x=1' ||
          request.method !== 'POST' ||
          Buffer.from(request.body).toString() !== '{"ok":1}'
        )
          throw Error('invalid or replay');
        used.add(token);
        return { subject: actor.userId, tenantId: actor.tenantId };
      },
    }),
    requireVerifiedAuth(),
    parseJsonBody(),
    (req, res) => {
      assert.deepEqual(getCapturedTarget(req), { method: 'POST', target: '/gateway/orders?x=1' });
      respond(req, res);
    },
  );
  app.use(errorHandler());
  await serverFor(app, async (url) => {
    const post = (body, extra = {}) =>
      fetch(url + '/gateway/orders?x=1', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sapling-assertion': 'signed', ...extra },
        body,
      });
    await errorCode(await post('{"ok":2}'), 401, 'UNAUTHENTICATED');
    await errorCode(
      await post('{"ok":1}', { authorization: 'Bearer forged' }),
      401,
      'UNAUTHENTICATED',
    );
    const accepted = await post('{"ok":1}', { 'x-sapling-tenant': 'forged' });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).principal.tenantId, 'tenant-a');
    await errorCode(await post('{"ok":1}'), 401, 'UNAUTHENTICATED');
  });
});
