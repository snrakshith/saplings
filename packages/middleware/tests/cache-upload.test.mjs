import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { RedisCache } from '../../adapters/dist/cache/redis.js';
import {
  cachedPublicJson,
  MemoryCache,
  trustedIngress,
  selectApiVersion,
  negotiateLocale,
  compressionMiddleware,
  disableCompression,
  requestRoute,
  uploadMultiple,
  getUploads,
  streamUpload,
  streamedDownload,
  errorHandler,
  json,
  adoptVerifiedIdentity,
} from '@saplings/middleware';

async function server(app, run) {
  const s = createServer(app);
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  try {
    await run('http://127.0.0.1:' + s.address().port);
  } finally {
    s.closeAllConnections();
    await new Promise((resolve) => s.close(resolve));
  }
}
function cacheServer(store, namespace, handler, extra = {}) {
  const app = express();
  app.use(trustedIngress({ allowedHosts: ['api.example.test', 'other.example.test'] }));
  app.use(selectApiVersion([{ version: '1.0.0' }, { version: '2.0.0' }], '1.0.0'));
  app.use(negotiateLocale(['en', 'fr'], 'en'));
  app.use((req, _res, next) => {
    // Fixed test-only verified identity.
    if (req.url === '/private') adoptVerifiedIdentity(req, { tenantId: 'tenant', userId: 'actor' });
    next();
  });
  app.use(
    cachedPublicJson(
      store,
      { namespace, route: 'catalog.get', ttlMs: 10000, visibility: 'public', ...extra },
      handler,
    ),
  );
  app.use(errorHandler());
  return app;
}
function get(base, path = '/', headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const r = request(
      base + path,
      { method, headers: { host: 'api.example.test', ...headers } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
        res.on('error', reject);
      },
    );
    r.on('error', reject);
    r.end();
  });
}
test('shared RedisCache across servers: deployment/authority/target/version/locale isolation, ETag, HEAD and private rejection', async () => {
  const data = new Map(),
    writes = [];
  const client = {
    async get(key) {
      return data.get(key) ?? null;
    },
    async set(key, value, opts) {
      data.set(key, value);
      writes.push({ key, opts });
    },
    async del(key) {
      data.delete(key);
    },
  };
  let calls = 0;
  const handler = async () => ({ serial: ++calls });
  await server(cacheServer(new RedisCache(client), 'deployment', handler), async (a) => {
    await server(cacheServer(new RedisCache(client), 'deployment', handler), async (b) => {
      const first = await get(a);
      assert.equal(first.status, 200);
      assert.match(first.headers['cache-control'], /^public, max-age=\d+$/);
      assert.match(first.headers.vary, /accept-language/i);
      assert.match(first.headers.vary, /authorization/i);
      assert.equal((await get(b)).body, first.body);
      assert.equal((await get(b, '/', { 'if-none-match': first.headers.etag })).status, 304);
      const head = await get(b, '/', {}, 'HEAD');
      assert.equal(head.body, '');
      assert.equal(head.headers.etag, first.headers.etag);
      for (const [path, headers] of [
        ['/', { host: 'other.example.test' }],
        ['/?page=2', {}],
        ['/', { 'x-api-version': '2.0.0' }],
        ['/', { 'accept-language': 'fr' }],
      ]) {
        assert.notEqual((await get(b, path, headers)).body, first.body);
      }
      for (const headers of [
        { authorization: 'Bearer token' },
        { cookie: 'sid=1' },
        { 'x-api-key': 'secret' },
        { 'x-sapling-assertion': 'secret' },
      ]) {
        const deny = await get(b, '/', headers);
        assert.notEqual(deny.status, 200);
        assert.equal(deny.headers['cache-control'], 'no-store');
      }
      assert.equal((await get(b, '/private')).status, 400);
      assert.ok(writes.every((w) => w.key.length < 128 && w.opts.PX > 0 && w.opts.PX <= 10000));
      assert.equal(calls, 5);
      await server(cacheServer(new RedisCache(client), 'other-deployment', handler), async (c) =>
        assert.notEqual((await get(c)).body, first.body),
      );
    });
  });
});
test('cache outage bypass or fail closed, bounded corrupt and oversized representations, no Set-Cookie caching', async () => {
  const broken = {
    async get() {
      throw Error('redis password=secret');
    },
    async set() {
      throw Error('secret');
    },
  };
  await server(
    cacheServer(broken, 'outage', async () => ({ ok: true })),
    async (url) => {
      const r = await get(url);
      assert.equal(r.status, 200);
      assert.equal(r.headers['cache-control'], 'no-store');
    },
  );
  await server(
    cacheServer(
      broken,
      'closed',
      async () => {
        throw Error('never');
      },
      { failureMode: 'closed' },
    ),
    async (url) => {
      const r = await get(url);
      assert.equal(r.status, 503);
      assert.equal(r.body.includes('secret'), false);
    },
  );
  const corrupt = {
    async get() {
      return { expiresAt: Date.now() + 1000, body: 'x'.repeat(1000) };
    },
    async set() {},
  };
  await server(
    cacheServer(corrupt, 'bad', async () => ({ ok: true }), { maxBytes: 32 }),
    async (url) => assert.equal((await get(url)).status, 200),
  );
  await server(
    cacheServer(new MemoryCache(), 'large', async () => ({ x: 'x'.repeat(100) }), { maxBytes: 32 }),
    async (url) => assert.equal((await get(url)).status, 500),
  );
  const app = express();
  let reads = 0;
  app.use((req, res, next) => {
    res.setHeader('Set-Cookie', 'sid=private');
    next();
  });
  app.use(
    cachedPublicJson(
      new MemoryCache(),
      { namespace: 'cookie', route: 'read', ttlMs: 1000 },
      async () => ++reads,
    ),
  );
  app.use(errorHandler());
  await server(app, async (url) => {
    for (let i = 1; i <= 2; i++) {
      const r = await get(url);
      assert.equal(r.body, String(i));
      assert.equal(r.headers['cache-control'], 'no-store');
      assert.equal(r.headers.etag, undefined);
    }
  });
});
test('compression allows declared public routes and rejects sensitive, SSE, download and callbacks', async () => {
  const app = express();
  app.use(
    await compressionMiddleware({
      publicRoutes: ['/public', '/event', '/private', '/callback', '/download', '/manual'],
    }),
  );
  for (const route of [
    '/public',
    '/event',
    '/private',
    '/callback',
    '/download',
    '/manual',
    '/unlisted',
  ]) {
    app.all(
      route,
      requestRoute(route),
      (req, res, next) => {
        if (route === '/private') res.setHeader('Cache-Control', 'private, no-store');
        if (route === '/event') res.setHeader('Content-Type', 'text/event-stream');
        if (route === '/download')
          res.setHeader('Content-Disposition', 'attachment; filename="file"');
        if (route === '/manual') disableCompression(req, res, () => {});
        next();
      },
      (_req, res) => {
        if (!res.hasHeader('Content-Type')) res.type('text/plain');
        res.send('x'.repeat(5000));
      },
    );
  }
  await server(app, async (url) => {
    const headers = { 'accept-encoding': 'gzip' };
    assert.equal((await get(url, '/public', headers)).headers['content-encoding'], 'gzip');
    for (const route of ['/event', '/private', '/download', '/manual', '/unlisted'])
      assert.equal((await get(url, route, headers)).headers['content-encoding'], undefined);
    assert.equal(
      (await get(url, '/callback', headers, 'POST')).headers['content-encoding'],
      undefined,
    );
    assert.equal(
      (await get(url, '/public', { ...headers, 'x-api-key': 'secret' })).headers[
        'content-encoding'
      ],
      undefined,
    );
  });
});
test('real multipart detects spoofed MIME, aggregate/field size, missing files and scanner failures', async () => {
  const app = express();
  app.post(
    '/files',
    await uploadMultiple('files', {
      maxFiles: 2,
      maxBytes: 32,
      maxTotalBytes: 10,
      maxFields: 1,
      maxFieldBytes: 8,
      allowedFields: ['label'],
      allowedMimeTypes: ['text/plain', 'image/png'],
      scan: async (f) => f.buffer.toString() !== 'reject',
    }),
    (req, res) => json(res, 201, { count: getUploads(req).length, fields: req.body }),
  );
  app.use(errorHandler());
  const form = (files, field = 'ok') => {
    const f = new FormData();
    for (const [content, type] of files) f.append('files', new Blob([content], { type }), 'file');
    if (field !== undefined) f.append('label', field);
    return f;
  };
  await server(app, async (url) => {
    const post = (body) => fetch(url + '/files', { method: 'POST', body });
    const ok = await post(
      form([
        ['hi', 'text/plain'],
        ['ok', 'text/plain'],
      ]),
    );
    assert.equal(ok.status, 201);
    assert.deepEqual(await ok.json(), { count: 2, fields: { label: 'ok' } });
    for (const [data, status] of [
      [form([['not png', 'image/png']]), 415],
      [
        form([
          ['123456', 'text/plain'],
          ['123456', 'text/plain'],
        ]),
        413,
      ],
      [form([['reject', 'text/plain']]), 422],
      [form([]), 400],
      [form([['ok', 'text/plain']], '123456789'), 400],
    ]) {
      const r = await post(data);
      assert.equal(r.status, status, await r.text());
    }
    const excess = form([['ok', 'text/plain']]);
    excess.append('role', 'admin');
    assert.equal((await post(excess)).status, 400);
  });
});
test('stream quarantine: scan then storage, rejected and interrupted uploads remove temp artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mw910-'));
  try {
    const app = express();
    let stored = 0;
    app.post(
      '/raw',
      rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }),
      streamUpload(
        {
          maxBytes: 32,
          allowedMimeTypes: ['text/plain'],
          quarantineDirectory: root,
          bodyTimeoutMs: 500,
          scan: async (file) => {
            let text = '';
            for await (const c of file.open()) text += c;
            return text !== 'reject';
          },
        },
        async (file) => {
          let text = '';
          for await (const c of file.open()) text += c;
          stored++;
          return { size: file.size, text };
        },
      ),
    );
    app.use(errorHandler());
    await server(app, async (url) => {
      const post = (body) =>
        fetch(url + '/raw', { method: 'POST', headers: { 'content-type': 'text/plain' }, body });
      const ok = await post('approved');
      assert.equal(ok.status, 201);
      assert.deepEqual(await ok.json(), { size: 8, text: 'approved' });
      assert.deepEqual(await readdir(root), []);
      assert.equal((await post('reject')).status, 422);
      assert.equal((await post('x'.repeat(40))).status, 413);
      const client = request(url + '/raw', {
        method: 'POST',
        headers: { 'content-type': 'text/plain', 'transfer-encoding': 'chunked' },
      });
      client.on('error', () => {});
      client.write('chunk');
      await new Promise((resolve) => setTimeout(resolve, 30));
      client.destroy();
      for (let i = 0; i < 40 && (await readdir(root)).length; i++)
        await new Promise((resolve) => setTimeout(resolve, 10));
      assert.deepEqual(await readdir(root), []);
      assert.equal(stored, 1);
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('authorized stream download uses attachment, no-store, HEAD and bounded length', async () => {
  const app = express();
  let opens = 0;
  app.get(
    '/download',
    streamedDownload(
      async () => ({
        filename: 'report.txt',
        size: 4,
        open() {
          opens++;
          return Readable.from([Buffer.from('data')]);
        },
      }),
      { maxBytes: 32 },
    ),
  );
  app.get(
    '/unsafe',
    streamedDownload(
      async () => ({
        filename: '../secret',
        size: 1,
        open() {
          throw Error('never');
        },
      }),
      { maxBytes: 32 },
    ),
  );
  app.use(errorHandler());
  await server(app, async (url) => {
    const r = await get(url, '/download');
    assert.equal(r.body, 'data');
    assert.equal(r.headers['cache-control'], 'private, no-store, no-transform');
    assert.equal(r.headers['content-type'], 'application/octet-stream');
    assert.match(r.headers['content-disposition'], /^attachment/);
    assert.equal((await get(url, '/download', {}, 'HEAD')).body, '');
    assert.equal(opens, 1);
    assert.equal((await get(url, '/download', { range: 'bytes=0-1' })).status, 416);
    assert.equal((await get(url, '/unsafe')).status, 500);
  });
});

test('cache no-cache refresh, no-store bypass, corrupt conditional and write outage', async () => {
  let n = 0;
  await server(
    cacheServer(new MemoryCache(), 'request-cache-control', async () => ({ n: ++n })),
    async (url) => {
      const first = await get(url);
      assert.equal(n, 1);
      const refresh = await get(url, '/', { 'cache-control': 'no-cache' });
      assert.equal(n, 2);
      assert.notEqual(first.body, refresh.body);
      const privateRequest = await get(url, '/', { 'cache-control': 'no-store' });
      assert.equal(n, 3);
      assert.equal(privateRequest.headers['cache-control'], 'no-store');
      assert.equal(privateRequest.headers.etag, undefined);
      const next = await get(url, '/', { 'if-none-match': refresh.headers.etag + ', garbage' });
      assert.equal(next.status, 200);
      assert.equal(n, 3);
      assert.equal(
        (await get(url, '/', { 'if-none-match': refresh.headers.etag.slice(2) })).status,
        304,
      );
    },
  );
  const broken = {
    async get() {
      return undefined;
    },
    async set() {
      throw Error('secret');
    },
  };
  await server(
    cacheServer(broken, 'write-outage', async () => ({ ok: true })),
    async (url) => {
      const r = await get(url);
      assert.equal(r.status, 200);
      assert.equal(r.headers['cache-control'], 'no-store');
    },
  );
});

test('stream scan timeout fails before storage and releases quarantine', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mw910-timeout-'));
  try {
    const app = express();
    let stored = 0;
    app.post(
      '/raw',
      rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }),
      streamUpload(
        {
          maxBytes: 32,
          allowedMimeTypes: ['text/plain'],
          quarantineDirectory: root,
          timeoutMs: 20,
          scan: () => new Promise(() => {}),
        },
        async () => {
          stored++;
          return {};
        },
      ),
    );
    app.use(errorHandler());
    await server(app, async (url) => {
      const r = await fetch(url + '/raw', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: 'hello',
      });
      assert.equal(r.status, 503);
      assert.equal(stored, 0);
      assert.deepEqual(await readdir(root), []);
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
