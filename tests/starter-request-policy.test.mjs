import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'vitest';
import express from 'express';
import { requestPolicy } from '../platforms/podium/templates/starter/backend/src/http/request-policy.ts';
import {
  getRequestContext,
  errorHandler,
  captureRawBody,
  getRawBody,
} from '../packages/middleware/dist/index.js';

test('starter actual request policy handles scoped CORS, request ID and leaves callback bytes untouched', async () => {
  const app = express();
  app.use(...requestPolicy(new URL('https://console.example.test')));
  app.post('/callback', captureRawBody({ maxBytes: 1024 }), (req, res) =>
    res.json({ raw: getRawBody(req).toString(), id: getRequestContext(req).requestId }),
  );
  app.use(errorHandler());
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/callback';
  try {
    const preflight = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://console.example.test',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-saplings-tenant,x-api-version',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      'https://console.example.test',
    );
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
    const denied = await fetch(url, {
      method: 'OPTIONS',
      headers: { origin: 'https://evil.example.test', 'access-control-request-method': 'POST' },
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
    const raw = '{ "event": "signed" }\n';
    const callback = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw,
    });
    assert.equal(callback.status, 200);
    assert.deepEqual(await callback.json(), { raw, id: callback.headers.get('x-request-id') });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('local Vite same-origin loopback proxy accepts ephemeral Host but not arbitrary cross-origin or durable requests', async () => {
  const { request: rawRequest } = await import('node:http');
  async function verify(origin, probes) {
    const app = express();
    app.use(...requestPolicy(origin));
    app.post('/', (_req, res) => res.status(204).end());
    app.use(errorHandler());
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      for (const [host, presented, expected] of probes) {
        const result = await new Promise((resolve, reject) => {
          const req = rawRequest(
            {
              host: '127.0.0.1',
              port: server.address().port,
              path: '/',
              method: 'POST',
              headers: { host, origin: presented },
            },
            (res) => {
              res.resume();
              res.once('end', () => resolve(res.statusCode));
              res.once('error', reject);
            },
          );
          req.once('error', reject);
          req.end();
        });
        assert.equal(result, expected, presented + ' -> ' + host);
      }
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }
  await verify(undefined, [
    ['127.0.0.1:43123', 'http://127.0.0.1:43123', 204],
    ['127.0.0.1:43123', 'http://127.0.0.1:43124', 403],
    ['evil.example.test', 'http://evil.example.test', 403],
  ]);
  await verify(new URL('https://console.example.test'), [
    ['127.0.0.1:43123', 'http://127.0.0.1:43123', 403],
    ['console.example.test', 'https://console.example.test', 204],
  ]);
});
