import { test } from 'vitest';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import {
  externalOrigin,
  hostingConfig,
  trustedIngress,
  browserBoundary,
  validCsrf,
  csrfFor,
  configureTimeouts,
  lifecycle,
  requestLogs,
} from '../../src/server/hosting-security.ts';
const config = hostingConfig('https://console.example', ['127.0.0.1']);
function fixture(headers = {}, method = 'GET', path = '/api/test', remote = '127.0.0.1') {
  const req = Object.assign(new EventEmitter(), {
    get: (k) => headers[k],
    method,
    path,
    app: { locals: { consoleOrigin: config.origin } },
    socket: { remoteAddress: remote },
  });
  const res = new EventEmitter();
  res.headers = {};
  res.statusCode = 200;
  res.setHeader = (key, value) => {
    res.headers[key] = value;
  };
  res.getHeader = (key) => res.headers[key];
  res.set = (k, v) => {
    if (typeof k === 'object') Object.assign(res.headers, k);
    else res.headers[k] = v;
    return res;
  };
  res.status = (n) => {
    res.statusCode = n;
    return res;
  };
  res.json = () => res;
  res.end = () => res;
  return { req, res };
}
function run(middleware, f) {
  let next = false;
  middleware(f.req, f.res, () => {
    next = true;
  });
  return next;
}
test('exact HTTPS origins', () => {
  assert.equal(externalOrigin('https://console.example'), 'https://console.example');
  for (const bad of [
    'http://console.example',
    'https://console.example/path',
    'https://user@console.example',
    'https://console.example?x=1',
    'https://localhost',
    'https://console.example/',
  ])
    assert.throws(() => externalOrigin(bad));
});
test('exact loopback proxy peers', () => {
  assert.throws(() => hostingConfig(config.origin, ['0.0.0.0']));
  const h = {
    'x-forwarded-host': 'console.example',
    'x-forwarded-proto': 'https',
    'x-forwarded-for': '192.0.2.1',
  };
  assert.equal(run(trustedIngress(config), fixture(h)), true);
  assert.equal(run(trustedIngress(config), fixture(h, 'GET', '/api/test', '192.0.2.9')), false);
  assert.equal(
    run(trustedIngress(config), fixture({ ...h, 'x-forwarded-for': '192.0.2.1, 192.0.2.2' })),
    false,
  );
  assert.equal(
    run(trustedIngress(config), fixture({ ...h, 'x-forwarded-host': 'bad.example' })),
    false,
  );
});
test('session-bound CSRF', () => {
  const a = randomBytes(32).toString('base64url'),
    b = randomBytes(32).toString('base64url');
  assert.equal(validCsrf(a, csrfFor(a)), true);
  assert.equal(validCsrf(a, csrfFor(b)), false);
  assert.equal(validCsrf(a, undefined), false);
  assert.equal(validCsrf(a, 'é'.repeat(43)), false);
});
test('cross-origin and fetch metadata rejection', () => {
  for (const h of [
    { origin: 'https://evil.example' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { origin: 'null' },
  ]) {
    let f = fixture(h, 'POST');
    assert.equal(run(browserBoundary(), f), false);
    assert.equal(f.res.statusCode, 403);
  }
  assert.equal(
    run(
      browserBoundary(),
      fixture({ origin: config.origin, 'sec-fetch-site': 'same-origin' }, 'POST'),
    ),
    true,
  );
});
test('OAuth callback navigation exception and CORS deny', () => {
  assert.equal(
    run(browserBoundary(), fixture({ 'sec-fetch-site': 'cross-site' }, 'GET', '/auth/callback')),
    true,
  );
  assert.equal(
    run(browserBoundary(), fixture({ 'access-control-request-method': 'POST' }, 'OPTIONS')),
    false,
  );
});
test('CSP and HSTS without wildcard CORS', () => {
  const f = fixture();
  assert.equal(run(browserBoundary(), f), true);
  assert.match(f.res.headers['Content-Security-Policy'], /script-src 'self'/);
  assert.match(f.res.headers['Content-Security-Policy'], /frame-src 'none'/);
  assert.equal(f.res.headers['Strict-Transport-Security'], 'max-age=31536000');
  assert.equal(f.res.headers['Access-Control-Allow-Origin'], undefined);
});
test('structured log excludes secrets and emits once', async () => {
  const lines = [];
  const f = fixture({ authorization: 'Bearer secret' }, 'GET', '/api/path?token=secret');
  // The shared middleware composer advances stages asynchronously. Wait for the
  // actual next callback (and reject on errors) before simulating HTTP completion.
  await new Promise((resolve, reject) => {
    requestLogs((line) => lines.push(JSON.parse(line)))(f.req, f.res, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  f.res.writableFinished = true;
  f.res.emit('finish');
  f.res.emit('close');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].requestId, f.res.headers['X-Request-ID']);
  assert.equal(lines[0].status, 200);
  assert.equal(JSON.stringify(lines).includes('secret'), false);
});
test('server deadlines and drain state', () => {
  const s = createServer();
  configureTimeouts(s);
  assert.equal(s.headersTimeout, 10000);
  assert.equal(s.requestTimeout, 30000);
  assert.equal(s.timeout, 15000);
  const d = lifecycle();
  assert.equal(d.draining(), false);
  d.beginDrain();
  assert.equal(d.draining(), true);
});
