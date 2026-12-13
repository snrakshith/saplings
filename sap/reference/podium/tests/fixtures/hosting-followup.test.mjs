import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { randomBytes } from 'node:crypto';
import { test } from 'vitest';
import { hostingStartup, lifecycle, trackRequest } from '../../src/server/hosting-security.ts';

const key = () => randomBytes(32).toString('hex');
const env = () => ({
  SAPLINGS_CONSOLE_EXTERNAL_ORIGIN: 'https://console.example',
  SAPLINGS_CONSOLE_TRUSTED_PROXIES: '["127.0.0.1"]',
  SAPLINGS_CONSOLE_SESSION_KEY: key(),
  SAPLINGS_CONSOLE_ENTERPRISE: '{}',
  SAPLINGS_CONSOLE_ENTERPRISE_CLIENT_SECRET: 'fixture',
  SAPLINGS_CONSOLE_BROWSER_AUTH: '{}',
  SAPLINGS_CONSOLE_TOKEN: 'x'.repeat(32),
});
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

test('local default remains disabled; valid explicit host config is normalized', () => {
  assert.equal(hostingStartup({}).hosting, undefined);
  const e = env();
  const old = key().toUpperCase();
  e.SAPLINGS_CONSOLE_PREVIOUS_SESSION_KEYS = JSON.stringify([old]);
  const config = hostingStartup(e);
  assert.deepEqual(config.hosting, { origin: 'https://console.example', proxies: ['127.0.0.1'] });
  assert.deepEqual(config.previousKeys, [old.toLowerCase()]);
});

test('all required shared-host inputs fail closed before bind', () => {
  for (const name of Object.keys(env())) {
    const e = env();
    delete e[name];
    assert.throws(() => hostingStartup(e));
  }
  for (const patch of [
    { SAPLINGS_CONSOLE_EXTERNAL_ORIGIN: 'http://console.example' },
    { SAPLINGS_CONSOLE_TRUSTED_PROXIES: '["0.0.0.0"]' },
    { SAPLINGS_CONSOLE_TRUSTED_PROXIES: 'not-json' },
    { SAPLINGS_CONSOLE_SESSION_KEY: 'not-a-key' },
    { SAPLINGS_CONSOLE_TOKEN: 'short' },
    { SAPLINGS_CONSOLE_EXTERNAL_ORIGIN: '' },
  ])
    assert.throws(() => hostingStartup({ ...env(), ...patch }));
});

test('predecessor key validation does not leak input and rejects ambiguous rotations', () => {
  const e = env();
  const old = key();
  for (const previous of [
    'secret-not-json',
    JSON.stringify([old, old.toUpperCase()]),
    JSON.stringify([e.SAPLINGS_CONSOLE_SESSION_KEY]),
    JSON.stringify([key(), key(), key(), key()]),
  ]) {
    assert.throws(
      () => hostingStartup({ ...e, SAPLINGS_CONSOLE_PREVIOUS_SESSION_KEYS: previous }),
      (error) => !error.message.includes(previous),
    );
  }
  assert.throws(() =>
    hostingStartup({ SAPLINGS_CONSOLE_PREVIOUS_SESSION_KEYS: JSON.stringify([old]) }),
  );
});

test('real HTTP disconnect retains active work until promise settles; draining rejects new requests', async () => {
  const health = lifecycle();
  const started = deferred();
  const disconnected = deferred();
  const complete = deferred();
  let requestObject;
  let usedResource = false;
  const server = createServer((req, res) => {
    if (!health.admit(req, res)) {
      res.writeHead(503).end();
      return;
    }
    requestObject = req;
    res.once('close', disconnected.resolve);
    void trackRequest(req, async () => {
      started.resolve();
      await complete.promise;
      usedResource = true;
    }).then(() => res.end('ok'));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const client = request(url);
  client.on('error', () => {});
  client.end();
  try {
    await started.promise;
    client.destroy();
    await disconnected.promise;
    assert.equal(health.active(), 1);
    health.beginDrain();
    assert.equal(health.draining(), true);
    assert.equal((await fetch(url)).status, 503);
    assert.equal(await health.waitForIdle(10), false);
    assert.equal(usedResource, false);
    await assert.rejects(() => trackRequest(requestObject, async () => {}), /disconnected/);
    const idle = health.waitForIdle(500);
    complete.resolve();
    assert.equal(await idle, true);
    assert.equal(usedResource, true);
    assert.equal(health.active(), 0);
  } finally {
    complete.resolve();
    client.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('connected requests drain, thrown work releases, and admission closes', async () => {
  const health = lifecycle();
  const started = deferred();
  const complete = deferred();
  const server = createServer((req, res) => {
    if (!health.admit(req, res)) {
      res.writeHead(503).end();
      return;
    }
    void trackRequest(req, async () => {
      started.resolve();
      await complete.promise;
      throw Error('fixture');
    }).catch(() => res.writeHead(500).end());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const pending = fetch('http://127.0.0.1:' + server.address().port);
    await started.promise;
    health.beginDrain();
    const idle = health.waitForIdle(500);
    complete.resolve();
    assert.equal((await pending).status, 500);
    assert.equal(await idle, true);
    assert.equal(health.active(), 0);
    assert.equal(await health.waitForIdle(10), true);
  } finally {
    complete.resolve();
    await new Promise((resolve) => server.close(resolve));
  }
});
