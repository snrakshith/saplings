import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMobileClient, resolveEndpoint, validateSession } from './runtime.mjs';

test('origin and route allowlist rejects credentials, redirects and insecure origins', () => {
  for (const origin of ['http://example.com', 'https://user@example.com', 'https://example.com/x']) {
    assert.throws(() => resolveEndpoint(origin, '/api/session'));
  }
  assert.throws(() => resolveEndpoint('https://example.com', '//evil.example'));
  assert.throws(() => resolveEndpoint('http://127.0.0.1:3000', '/api/session'));
  assert.equal(
    resolveEndpoint('http://127.0.0.1:3000', '/api/session', true),
    'http://127.0.0.1:3000/api/session',
  );
});

test('client preserves replay key, never adds an undefined header and suppresses server errors', async () => {
  let options;
  const call = createMobileClient({
    origin: 'https://example.com',
    fetcher: async (_url, init) => {
      options = init;
      return new Response('{}', { headers: { 'content-type': 'application/json' } });
    },
  });
  await call('token', { task: 'test' }, 'operation-1');
  assert.equal(options.headers['Idempotency-Key'], 'operation-1');
  await call('token', { action: 'register' }, undefined, undefined, '/api/push');
  assert.equal(Object.hasOwn(options.headers, 'Idempotency-Key'), false);
  const denied = createMobileClient({
    origin: 'https://example.com',
    fetcher: async () => new Response('private backend detail', { status: 403 }),
  });
  await assert.rejects(denied('token'), { code: 'permission', status: 403 });
});

test('client times out, supports cancellation and rejects unexpected response types', async () => {
  const call = createMobileClient({
    origin: 'https://example.com',
    timeout: 5,
    fetcher: async (_url, { signal }) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', reject, { once: true })),
  });
  await assert.rejects(call('token'), { code: 'timeout' });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(call('token', undefined, undefined, controller.signal), { code: 'cancelled' });
  const invalid = createMobileClient({
    origin: 'https://example.com',
    fetcher: async () => new Response('not JSON'),
  });
  await assert.rejects(invalid('token'), { code: 'protocol' });
});

test('session capabilities come from verified API response', () => {
  assert.deepEqual(validateSession({ tenantId: 'a', actorId: 'b' }, { canWrite: false }), {
    tenantId: 'a',
    actorId: 'b',
    canWrite: false,
  });
  assert.throws(() => validateSession({ tenantId: 'a' }, { canWrite: true }));
  assert.throws(() => validateSession({ tenantId: 'a', actorId: 'b' }, {}));
});
