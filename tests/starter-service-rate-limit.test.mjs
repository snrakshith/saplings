import assert from 'node:assert/strict';
import { test } from 'vitest';
import { serviceRateLimit } from '../platforms/podium/templates/starter/backend/src/services/service-rate-limit.ts';

const scope = { projectId: 'alpha', tenantId: 'tenant-a', environment: 'staging' };

test('service limit shares buckets and rejects excess requests before the handler', async () => {
  const counts = new Map();
  const state = {
    async increment(key, window) {
      assert.equal(window, 60_000);
      assert.ok(!key.includes('127.0.0.1'));
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { count };
    },
  };
  const req = { ip: '127.0.0.1', socket: {} };
  const headers = {};
  const res = {
    set(name, value) {
      headers[name] = value;
    },
  };
  let allowed = 0;
  const next = () => {
    allowed++;
  };
  const first = serviceRateLimit(state, scope, 'config-runtime-source', 2);
  const second = serviceRateLimit(state, scope, 'config-runtime-source', 2);
  await first(req, res, next);
  await second(req, res, next);
  await assert.rejects(first(req, res, next), (error) => error.status === 429);
  assert.equal(allowed, 2);
  assert.equal(headers['Retry-After'], '60');
  await serviceRateLimit(
    state,
    { ...scope, tenantId: 'other' },
    'config-runtime-source',
    2,
  )(req, res, next);
  await serviceRateLimit(state, scope, 'notification-governance', 2)(req, res, next);
  assert.equal(allowed, 4);
});

test('service limiter fails closed without shared state or when state is unavailable', async () => {
  const req = { ip: '127.0.0.1', socket: {} };
  for (const state of [
    undefined,
    {
      async increment() {
        throw Error('unavailable');
      },
    },
    {
      async increment() {
        return { count: NaN };
      },
    },
  ]) {
    await assert.rejects(
      serviceRateLimit(
        state,
        scope,
        'config-runtime-target',
        1,
      )(req, {}, () => assert.fail('request passed')),
      (error) => error.status === 503,
    );
  }
});
