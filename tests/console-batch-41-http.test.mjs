import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('sensitive responses remain non-cacheable on early rejection and disabled browser auth', async () => {
  const store = new ConsoleStore(':memory:');
  const token = 'batch-41-fixture-admin-token-long-enough';
  const server = createConsoleApp({ store, token, ingressMaximum: 3 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  async function check(path, status, options) {
    const res = await fetch(base + path, options);
    assert.equal(res.status, status);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    await res.arrayBuffer();
    return res;
  }
  try {
    // fetch may normalize the Host header; use an actual HTTP request for this boundary.
    await new Promise((resolve, reject) => {
      const options = { headers: { host: 'foreign.invalid' } };
      const req = request(base + '/api/session', options, (res) => {
        try {
          assert.equal(res.statusCode, 403);
          assert.equal(res.headers['cache-control'], 'no-store');
          res.resume();
          res.once('end', resolve);
          res.once('error', reject);
        } catch (error) {
          res.resume();
          reject(error);
        }
      });
      req.once('error', reject);
      req.end();
    });
    const denied = await check('/api/session', 403, {
      headers: { origin: 'https://foreign.invalid' },
    });
    assert.equal(denied.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(denied.headers.get('x-frame-options'), 'DENY');
    assert.match(denied.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    await check('/auth/status', 200);
    await check('/api/session', 401);
    await check('/api/session', 200, { headers: { authorization: 'Bearer ' + token } });
    const limited = await check('/api/session', 429, {
      headers: { authorization: 'Bearer ' + token },
    });
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
});
