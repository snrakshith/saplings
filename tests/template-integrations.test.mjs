import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
vi.mock('../packages/quality-browser-runtime/node_modules/web-vitals', () => ({
  onCLS() {},
  onINP() {},
  onLCP() {},
}));
import { createJsonClient, HttpRequestError } from '../packages/uikit/dist/utils/http.js';
import { createSentryReporter } from '../packages/adapters/dist/observability/sentry.js';

test('JSON client preserves response semantics and rejects off-origin paths', async () => {
  let target;
  const client = createJsonClient({
    baseUrl: 'https://api.example.test',
    fetch: async (url) => {
      target = String(url);
      return Response.json({ ok: true });
    },
  });
  assert.deepEqual(await client('/v1/items'), { ok: true });
  assert.equal(target, 'https://api.example.test/v1/items');
  await assert.rejects(() => client('//attacker.example/x'), /relative API path/);
  await assert.rejects(() => client('/\\attacker.example/x'), /relative API path/);
  const denied = createJsonClient({
    fetch: async () => Response.json({ error: 'Denied' }, { status: 403 }),
  });
  await assert.rejects(
    () => denied('/items'),
    (error) =>
      error instanceof HttpRequestError && error.status === 403 && error.message === 'Denied',
  );
  const empty = createJsonClient({ fetch: async () => new Response(null, { status: 204 }) });
  assert.equal(await empty('/items'), undefined);
});

test('JSON client applies timeout even when a caller provides its own abort signal', async () => {
  const caller = new AbortController();
  const client = createJsonClient({
    timeoutMs: 10,
    fetch: (_url, init) =>
      new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
      }),
  });
  await assert.rejects(() => client('/slow', { signal: caller.signal }), { name: 'TimeoutError' });
  assert.equal(caller.signal.aborted, false);
});

test('optional Sentry reporter captures only when enabled and accepted', () => {
  const errors = [];
  const client = {
    captureException(error) {
      errors.push(error);
    },
  };
  const reporter = createSentryReporter(client, {
    shouldCapture: (error) => error.message !== 'ignored',
  });
  reporter.captureException(new Error('ignored'));
  reporter.captureException(new Error('captured'));
  createSentryReporter(client, { enabled: false }).captureException(new Error('disabled'));
  assert.deepEqual(
    errors.map((e) => e.message),
    ['captured'],
  );
});

test('browser diagnostics collect only while consent is granted', async () => {
  const callbacks = new Map();
  vi.stubGlobal('window', {
    addEventListener: (name, listener) => callbacks.set(name, listener),
    removeEventListener: (name) => callbacks.delete(name),
  });
  vi.stubGlobal('location', { pathname: '/' });
  let consent = false;
  const events = [];
  try {
    const { startFrontendObservability } =
      await import('../packages/quality-browser-runtime/dist/index.js');
    const stop = startFrontendObservability({
      shouldCollect: () => consent,
      onEvent: (event) => events.push(event),
    });
    callbacks.get('error')({ message: 'private', filename: 'app.js', lineno: 1 });
    assert.equal(events.length, 0);
    consent = true;
    callbacks.get('error')({ message: 'visible', filename: 'app.js', lineno: 1 });
    assert.equal(events.length, 1);
    consent = false;
    callbacks.get('error')({ message: 'withdrawn', filename: 'app.js', lineno: 1 });
    assert.equal(events.length, 1);
    stop();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('starter consent refresh cannot override a newer consent decision', async () => {
  const consent =
    await import('../platforms/podium/templates/starter/frontend/src/core/telemetry-consent.ts');
  let resolveFetch;
  vi.stubGlobal(
    'fetch',
    () =>
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
  );
  try {
    consent.setTelemetryConsent(false);
    const refresh = consent.refreshTelemetryConsent();
    consent.setTelemetryConsent(false);
    resolveFetch(Response.json({ consent: true }));
    await refresh;
    assert.equal(consent.hasTelemetryConsent(), false);
    consent.setTelemetryConsent(true);
    assert.equal(consent.hasTelemetryConsent(), true);
  } finally {
    consent.setTelemetryConsent(false);
    vi.unstubAllGlobals();
  }
});

test('Redis cache shares JSON entries with bounded TTL and supports invalidation', async () => {
  const { RedisCache } = await import('../packages/adapters/dist/cache/redis.js');
  const entries = new Map();
  const redis = {
    async get(key) {
      return entries.get(key) ?? null;
    },
    async set(key, value, options) {
      assert.ok(options.PX > 0);
      entries.set(key, value);
    },
    async del(key) {
      entries.delete(key);
    },
  };
  const writer = new RedisCache(redis, 'test:');
  const reader = new RedisCache(redis, 'test:');
  const record = { expiresAt: Date.now() + 10000, body: { count: 4 } };
  await writer.set('item', record);
  assert.deepEqual(await reader.get('item'), record);
  await writer.delete('item');
  assert.equal(await reader.get('item'), undefined);
  entries.set('test:bad', '{invalid');
  assert.equal(await reader.get('bad'), undefined);
  await assert.rejects(
    () => writer.set('expired', { expiresAt: Date.now() - 10, body: null }),
    /expiry/,
  );
});
