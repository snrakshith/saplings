import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import { configuredNotificationRetry } from '../platforms/podium/templates/starter/backend/src/services/notification-provider-config.ts';
test('durable production retry binding, unknown outcome, restart and receipt replay', async () => {
  const store = new InMemoryStore(),
    env = {
      SAPLINGS_NOTIFICATION_RETRY_ENDPOINT: 'https://retry.example.invalid/api',
      SAPLINGS_NOTIFICATION_RETRY_TOKEN: 'x'.repeat(32),
    };
  const input = {
    tenantId: 'tenant',
    originalProviderId: 'failed-1',
    channel: 'email',
    idempotencyKey: 'a'.repeat(64),
  };
  let calls = 0;
  const effects = new Map();
  const send = async (url, options) => {
    calls++;
    assert.equal(options.redirect, 'error');
    const id = options.headers['idempotency-key'];
    assert.equal(id, input.idempotencyKey);
    effects.set(id, 'receipt-1');
    if (calls === 1) throw Error('ack lost');
    return Response.json({
      idempotencyKey: id,
      tenantId: 'tenant',
      id: effects.get(id),
      status: 'queued',
    });
  };
  const driver = () => configuredNotificationRetry(store, 'tenant', env, send),
    signal = new AbortController().signal;
  await assert.rejects(driver()(input, signal), /ack lost/);
  assert.deepEqual(await driver()(input, signal), { id: 'receipt-1', status: 'queued' });
  assert.deepEqual(await driver()(input, signal), { id: 'receipt-1', status: 'queued' });
  assert.equal(calls, 2);
  assert.equal(effects.size, 1);
  await assert.rejects(
    driver()({ ...input, originalProviderId: 'other' }, signal),
    /binding conflict/,
  );
  await assert.rejects(
    configuredNotificationRetry(
      store,
      'tenant',
      { ...env, SAPLINGS_NOTIFICATION_RETRY_ENDPOINT: 'https://other.example.invalid' },
      send,
    )(input, signal),
    /binding conflict/,
  );
  await assert.rejects(driver()({ ...input, tenantId: 'foreign' }, signal), /scope/);
});
