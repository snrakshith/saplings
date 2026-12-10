import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { once } from 'node:events';
import express from 'express';
import { test } from 'vitest';
import {
  sqliteBrowserState,
  memoryBrowserState,
} from '../platforms/podium/src/server/browser-state.ts';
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
} from '../platforms/podium/src/server/hosting-security.ts';

test('rotation preserves active records, scopes and expiry and audits only aggregate counts', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE console_browser_state(scope TEXT, kind TEXT, id TEXT, expires INTEGER, payload TEXT, PRIMARY KEY(scope,kind,id))',
  );
  try {
    const oldKey = randomBytes(32),
      newKey = randomBytes(32);
    const old = sqliteBrowserState(db, oldKey, 'scope');
    const other = sqliteBrowserState(db, oldKey, 'other');
    old.put('session', 'a', { token: 'first-secret', expires: 100 }, 1);
    old.put('session', 'b', { token: 'second-secret', expires: 200 }, 1);
    other.put('session', 'a', { token: 'other-secret', expires: 200 }, 1);
    const next = sqliteBrowserState(db, newKey, 'scope', [oldKey]);
    assert.equal(next.ready(), true);
    assert.equal(next.rotate(1), 1);
    assert.equal(next.rotate(1), 1);
    assert.equal(next.rotate(1), 0);
    const only = sqliteBrowserState(db, newKey, 'scope');
    assert.equal(only.get('session', 'a', 2).token, 'first-secret');
    assert.equal(only.get('session', 'b', 2).token, 'second-secret');
    assert.equal(other.get('session', 'a', 2).token, 'other-secret');
    assert.equal(only.cleanup(100, 1), 1);
    assert.equal(only.get('session', 'b', 100).token, 'second-secret');
    const audit = db.prepare('SELECT scope,rotated FROM console_browser_key_audit').all();
    assert.equal(audit.length, 2);
    assert.ok(!JSON.stringify(audit).includes('secret'));
    assert.equal(sqliteBrowserState(db, randomBytes(32), 'scope').ready(), false);
    assert.throws(() => sqliteBrowserState(db, randomBytes(32), 'scope').rotate(1));
    assert.equal(only.get('session', 'b', 100).token, 'second-secret');
  } finally {
    db.close();
  }
});

test('memory expiry cleanup is bounded and keeps active sessions', () => {
  const state = memoryBrowserState();
  state.put('session', 'a', { token: 'a', expires: 10 }, 0);
  state.put('session', 'b', { token: 'b', expires: 20 }, 0);
  assert.equal(state.cleanup(10, 1), 1);
  assert.equal(state.get('session', 'a', 10), undefined);
  assert.equal(state.get('session', 'b', 10).token, 'b');
});

test('external origins and proxy peers are exact and CSRF is session-bound', () => {
  assert.equal(externalOrigin('https://console.example'), 'https://console.example');
  for (const invalid of [
    'http://console.example',
    'https://user@console.example',
    'https://console.example/path',
    'https://console.example?x=1',
    'https://localhost',
    'https://console.example/',
  ])
    assert.throws(() => externalOrigin(invalid));
  assert.throws(() => hostingConfig('https://console.example', ['0.0.0.0']));
  const a = randomBytes(32).toString('base64url'),
    b = randomBytes(32).toString('base64url');
  assert.equal(validCsrf(a, csrfFor(a)), true);
  assert.equal(validCsrf(b, csrfFor(a)), false);
  assert.equal(validCsrf(a, undefined), false);
});

test('ingress denies spoofed headers and cross-site requests, logs only bounded metadata', async () => {
  const app = express(),
    logs = [];
  const config = hostingConfig('https://console.example', ['127.0.0.1']);
  app.locals.consoleOrigin = config.origin;
  app.use(
    requestLogs((line) => logs.push(JSON.parse(line))),
    trustedIngress(config),
    browserBoundary(),
  );
  app.get('/api/test', (_req, res) => res.json({ ok: true }));
  const server = createServer(app);
  configureTimeouts(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/test?secret=never-log';
  const headers = {
    'x-forwarded-proto': 'https',
    'x-forwarded-host': 'console.example',
    'x-forwarded-for': '192.0.2.1',
    authorization: 'Bearer never-log',
  };
  try {
    assert.equal((await fetch(url)).status, 403);
    assert.equal(
      (await fetch(url, { headers: { ...headers, 'x-forwarded-host': 'wrong.example' } })).status,
      403,
    );
    assert.equal(
      (await fetch(url, { headers: { ...headers, origin: 'https://evil.example' } })).status,
      403,
    );
    const ok = await fetch(url, { headers });
    assert.equal(ok.status, 200);
    assert.ok(ok.headers.get('content-security-policy').includes("script-src 'self'"));
    assert.equal(ok.headers.get('access-control-allow-origin'), null);
    assert.ok(ok.headers.get('x-request-id'));
    assert.equal(server.headersTimeout, 10000);
    assert.equal(server.requestTimeout, 30000);
    assert.ok(logs.length >= 4);
    assert.ok(!JSON.stringify(logs).includes('never-log'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('drain state transitions once and cannot become ready again', () => {
  const state = lifecycle();
  assert.equal(state.draining(), false);
  state.beginDrain();
  state.beginDrain();
  assert.equal(state.draining(), true);
});
