import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import express from 'express';
import * as middleware from '@saplings/middleware';
import { HttpError } from '@saplings/middleware/core';
import { requireGatewayAssertion } from '@saplings/middleware/auth';
import { MemoryCache } from '@saplings/middleware/cache';
import { validate } from '@saplings/middleware/parsing';
import { MemoryIdempotencyStore } from '@saplings/middleware/reliability';
import { compressionMiddleware, uploadSingle } from '@saplings/middleware/express';

const {
  composeMiddleware,
  createMiddlewarePipeline,
  createMiddleware,
  correlationId,
  requireAuth,
  authorize,
  requirePermissions,
  asyncHandler,
  notFound,
  errorHandler,
  requireContentType,
  limitContentLength,
  idempotentJson,
  publicJsonCache,
} = middleware;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withServer(handler, run) {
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

const invoke = (handler, req = {}, res = {}) =>
  new Promise((resolve) => handler(req, res, resolve));

const noop = (_req, _res, next) => next();
const step = (name, phase, requires) => ({ name, phase, middleware: noop, requires });

test('all baseline runtime exports retain identity across root and focused entrypoints', () => {
  const baseline = [
    'HttpError',
    'correlationId',
    'requestLogger',
    'requestTimeout',
    'requireAuth',
    'authorize',
    'requirePermissions',
    'validate',
    'requireContentType',
    'limitContentLength',
    'asyncHandler',
    'notFound',
    'errorHandler',
    'createMiddleware',
    'MemoryCache',
    'publicJsonCache',
    'MemoryIdempotencyStore',
    'idempotentJson',
    'compressionMiddleware',
    'uploadSingle',
    'requireGatewayAssertion',
  ];
  for (const name of baseline) assert.equal(typeof middleware[name], 'function', name);
  for (const value of [
    HttpError,
    requireGatewayAssertion,
    MemoryCache,
    validate,
    MemoryIdempotencyStore,
    compressionMiddleware,
    uploadSingle,
  ])
    assert.equal(middleware[value.name], value);
});

test('composition respects callback order, delayed next and async stages; completes once', async () => {
  const events = [];
  let terminal = 0;
  const pipeline = composeMiddleware(
    (_req, _res, next) => {
      events.push('first');
      setTimeout(next, 1);
    },
    async (_req, _res, next) => {
      await wait(1);
      events.push('async');
      next();
      next(new Error('duplicate callback'));
      throw Error('late rejection');
    },
    (_req, _res, next) => {
      events.push('last');
      next();
    },
  );
  await new Promise((resolve) =>
    pipeline({}, {}, (error) => {
      assert.equal(error, undefined);
      terminal++;
      resolve();
    }),
  );
  await wait(5);
  assert.deepEqual(events, ['first', 'async', 'last']);
  assert.equal(terminal, 1);
  assert.throws(() => composeMiddleware(null), /function/);
});

test('composition propagates sync throws, async rejects and errors, including empty rejection', async () => {
  const expected = new Error('failed');
  let ran = false;
  for (const failing of [
    () => {
      throw expected;
    },
    async () => {
      throw expected;
    },
    (_req, _res, next) => next(expected),
  ]) {
    assert.equal(
      await invoke(
        composeMiddleware(failing, () => {
          ran = true;
        }),
      ),
      expected,
    );
  }
  assert.match(
    (await invoke(composeMiddleware(() => Promise.reject(undefined)))).message,
    /without a routable error/,
  );
  assert.equal(ran, false);
});

test('composition cannot use Express route-control or falsy errors to bypass later gates', async () => {
  for (const reason of ['route', 'router', false, 0, '']) {
    let ran = false;
    const error = await invoke(
      composeMiddleware(
        (_req, _res, next) => next(reason),
        () => {
          ran = true;
        },
      ),
    );
    assert.ok(error instanceof Error);
    assert.equal(ran, false);
  }
});

test('composition does not auto-advance after a resolved handler or ended response', async () => {
  let advanced = 0;
  const res = {};
  const tail = () => advanced++;
  composeMiddleware(async () => {}, tail)({}, res, tail);
  composeMiddleware((_req, response, next) => {
    response.writableEnded = true;
    next();
  }, tail)({}, res, tail);
  await wait(5);
  assert.equal(advanced, 0);
  assert.equal(await invoke(composeMiddleware()), undefined);
});

test('a deep pipeline does not overflow the stack', async () => {
  assert.equal(
    await invoke(composeMiddleware(...Array.from({ length: 15_000 }, () => noop))),
    undefined,
  );
});

test('pipeline validates modes, phases, uniqueness and named prerequisites at construction', async () => {
  const auth = step('identity-provider', 'authentication');
  const access = step('resource', 'authorization', ['identity-provider']);
  const raw = step('bounded-raw', 'rawBody');
  const invalid = [
    [{ mode: 'unknown', steps: [auth] }, /mode/],
    [{ mode: 'constructor', steps: [auth] }, /mode/],
    [{ mode: 'public', steps: [] }, /step/],
    [{ mode: 'protected', steps: [auth] }, /required.*authorization/],
    [{ mode: 'gateway', steps: [auth, access] }, /required.*rawBody/],
    [{ mode: 'webhook', steps: [raw] }, /required.*authentication/],
    [{ mode: 'protected', steps: [access, auth] }, /prerequisite/],
    [{ mode: 'protected', steps: [auth, auth, access] }, /Duplicate/],
    [{ mode: 'public', steps: [step('execute', 'execution'), auth] }, /phase order/],
    [{ mode: 'public', steps: [step('bad', 'constructor')] }, /phase order/],
    [{ mode: 'public', steps: [step('missing', 'parsing', ['not-present'])] }, /prerequisite/],
    [{ mode: 'public', steps: [step('bad name', 'context')] }, /name/],
    [{ mode: 'public', steps: [{ ...raw, middleware: 1 }] }, /function/],
    [{ mode: 'public', steps: [step('policy', 'authorization')] }, /authentication/],
  ];
  for (const [config, pattern] of invalid)
    assert.throws(() => createMiddlewarePipeline(config), pattern);
  assert.equal(
    await invoke(createMiddlewarePipeline({ mode: 'protected', steps: [auth, access] })),
    undefined,
  );
  assert.equal(
    await invoke(createMiddlewarePipeline({ mode: 'gateway', steps: [raw, auth, access] })),
    undefined,
  );
  assert.equal(
    await invoke(createMiddlewarePipeline({ mode: 'webhook', steps: [raw, auth] })),
    undefined,
  );

  // Mutating declarative inputs after compilation must not reorder the mounted chain.
  const steps = [step('context', 'context')];
  const compiled = createMiddlewarePipeline({ mode: 'public', steps });
  steps[0].middleware = () => {
    throw Error('changed');
  };
  assert.equal(await invoke(compiled), undefined);
});

test('real HTTP: protected pipeline preserves validation, auth, logging and safe error envelope', async () => {
  const events = [];
  const schema = {
    async safeParseAsync(value) {
      return typeof value === 'string'
        ? { success: true, data: value.trim() }
        : { success: false, error: { issues: [{ code: 'invalid_body' }] } };
    },
  };
  const pipeline = createMiddlewarePipeline({
    mode: 'protected',
    steps: [
      {
        name: 'request',
        phase: 'context',
        middleware: composeMiddleware(
          ...createMiddleware({ requestLogging: true, log: (e) => events.push(e) }),
          middleware.requestRoute('/test'),
        ),
      },
      {
        name: 'media',
        phase: 'boundary',
        middleware: composeMiddleware(
          requireContentType('application/json'),
          limitContentLength(32),
        ),
      },
      {
        name: 'identity',
        phase: 'authentication',
        middleware: (req, res, next) => {
          if (req.headers.authorization === 'Bearer fixture')
            req.sapling = { tenantId: 't', userId: 'u', permissions: ['write'] };
          requireAuth()(req, res, next);
        },
      },
      {
        name: 'body',
        phase: 'parsing',
        middleware: (req, _res, next) => {
          req.body = req.headers['x-fixture-body'];
          next();
        },
      },
      { name: 'validate', phase: 'validation', middleware: validate({ body: schema }) },
      {
        name: 'permission',
        phase: 'authorization',
        requires: ['identity', 'validate'],
        middleware: requirePermissions('write'),
      },
      {
        name: 'handler',
        phase: 'execution',
        middleware: asyncHandler(async (req, res) => {
          if (req.validated.body === 'error') throw new Error('secret');
          res.end(JSON.stringify(req.validated));
        }),
      },
    ],
  });
  await withServer(
    (req, res) =>
      pipeline(req, res, (error) => {
        if (error) errorHandler()(error, req, res, () => res.destroy());
        else notFound()(req, res, (e) => errorHandler()(e, req, res, () => res.destroy()));
      }),
    async (url) => {
      const headers = {
        'content-type': 'application/json',
        authorization: 'Bearer fixture',
        'x-fixture-body': ' ok ',
      };
      const ok = await fetch(url + '/test?secret=not-logged', { headers });
      assert.deepEqual(await ok.json(), { body: 'ok' });
      assert.ok(ok.headers.get('x-request-id'));
      const noAuth = await fetch(url, { headers: { 'content-type': 'application/json' } });
      assert.equal(noAuth.status, 401);
      const unvalidated = await fetch(url, {
        headers: { 'content-type': 'application/json', authorization: 'Bearer fixture' },
      });
      assert.equal(unvalidated.status, 422);
      const validation = await unvalidated.json();
      assert.equal(validation.error.code, 'VALIDATION_ERROR');
      assert.equal(validation.correlationId, unvalidated.headers.get('x-request-id'));
      const unsupported = await fetch(url);
      assert.equal(unsupported.status, 415);
      const failure = await fetch(url, { headers: { ...headers, 'x-fixture-body': 'error' } });
      assert.equal(failure.status, 500);
      assert.equal((await failure.json()).error.message, 'Unexpected error');
    },
  );
  assert.equal(events[0].path, '/test');
  assert.equal(events[0].status, 200);
  assert.equal(events[0].correlationId.length > 0, true);
  assert.equal(
    (
      await invoke(
        authorize(() => false),
        { sapling: { tenantId: 't', userId: 'u' } },
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (await invoke(limitContentLength(4), { headers: { 'content-length': '5' } })).statusCode,
    413,
  );
});

test('cache and idempotency preserve public-only behavior and actor isolation', async () => {
  let cached = 0;
  let mutations = 0;
  const cache = publicJsonCache(new MemoryCache(), 10_000, async () => ({ n: ++cached }));
  const idempotent = idempotentJson(new MemoryIdempotencyStore(), 'create', async () => ({
    status: 201,
    body: { n: ++mutations },
  }));
  await withServer(
    (req, res) => {
      if (req.url === '/mutation') {
        req.sapling = { tenantId: 'fixture', userId: req.headers['x-fixture-actor'] };
        req.body = req.headers['x-fixture-body'];
      }
      (req.url === '/mutation' ? idempotent : cache)(req, res, (error) =>
        errorHandler()(error, req, res, () => res.destroy()),
      );
    },
    async (url) => {
      assert.deepEqual(await (await fetch(url)).json(), { n: 1 });
      assert.deepEqual(await (await fetch(url)).json(), { n: 1 });
      const denied = await fetch(url, { headers: { authorization: 'Bearer x' } });
      assert.equal(denied.status, 400);
      assert.equal((await denied.json()).error.code, 'CACHE_NOT_PUBLIC');
      const headers = {
        'idempotency-key': 'request-1',
        'x-fixture-actor': 'a',
        'x-fixture-body': 'first',
      };
      const post = (changed = {}) =>
        fetch(url + '/mutation', { method: 'POST', headers: { ...headers, ...changed } });
      const first = await post();
      assert.equal(first.status, 201);
      assert.deepEqual(await first.json(), { n: 1 });
      assert.deepEqual(await (await post()).json(), { n: 1 });
      assert.equal((await post({ 'x-fixture-body': 'other' })).status, 409);
      assert.deepEqual(await (await post({ 'x-fixture-actor': 'b' })).json(), { n: 2 });
    },
  );
});

test('gateway assertion clears unverified identity and shares the canonical HttpError', async () => {
  const raw = Uint8Array.of(5);
  const req = () => ({
    headers: { 'x-sapling-assertion': 'fixture' },
    method: 'POST',
    url: '/target?query=1',
    sapling: { correlationId: 'request-id', tenantId: 'forged', permissions: ['admin'] },
  });
  const gateway = requireGatewayAssertion({
    rawBody: () => raw,
    verify: async (token, request) => {
      assert.equal(token, 'fixture');
      assert.deepEqual(request, { method: 'POST', target: '/target?query=1', body: raw });
      return { tenantId: 'trusted', subject: 'verified' };
    },
  });
  const valid = req();
  assert.equal(await invoke(gateway, valid), undefined);
  assert.deepEqual(valid.sapling, {
    tenantId: 'trusted',
    userId: 'verified',
    correlationId: 'request-id',
  });
  const invalid = req();
  const failed = await invoke(
    requireGatewayAssertion({
      rawBody: () => undefined,
      verify: async () => {
        throw Error('must not be called');
      },
    }),
    invalid,
  );
  assert.ok(failed instanceof HttpError);
  assert.equal(failed.statusCode, 401);
  assert.equal(invalid.sapling, undefined);
});

test('real HTTP deadline and Express optional middleware preserve baseline integration', async () => {
  const app = express();
  app.use(correlationId());
  app.use(await compressionMiddleware());
  app.get('/public', (_req, res) => res.json({ text: 'x'.repeat(5000) }));
  app.get('/deadline', middleware.requestTimeout(20), async (req) => {
    await new Promise((resolve) =>
      req.saplingSignal.addEventListener('abort', resolve, { once: true }),
    );
  });
  app.post(
    '/upload',
    await uploadSingle('file', { maxBytes: 1024, allowedMimeTypes: ['text/plain'] }),
    (req, res) => res.json({ size: req.file.size }),
  );
  app.use(errorHandler());
  await withServer(app, async (url) => {
    const compressed = await fetch(url + '/public', { headers: { 'accept-encoding': 'gzip' } });
    assert.equal(compressed.headers.get('content-encoding'), 'gzip');
    await compressed.json();
    const deadline = await fetch(url + '/deadline');
    assert.equal(deadline.status, 504);
    assert.equal((await deadline.json()).error.code, 'REQUEST_TIMEOUT');
    const data = new FormData();
    data.append('file', new Blob(['abc'], { type: 'text/plain' }), 'test.txt');
    assert.deepEqual(await (await fetch(url + '/upload', { method: 'POST', body: data })).json(), {
      size: 3,
    });
    const large = new FormData();
    large.append('file', new Blob(['x'.repeat(2000)], { type: 'text/plain' }), 'large.txt');
    assert.equal((await fetch(url + '/upload', { method: 'POST', body: large })).status, 413);
  });
});
