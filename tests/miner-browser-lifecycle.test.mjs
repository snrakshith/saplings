import assert from 'node:assert/strict';
import { test } from 'vitest';
import { createMinerClient } from '../packages/sdk/src/miner/browser.ts';
test('product lifecycle examples use stable event ID, taxonomy and same-origin consent session', async () => {
  const requests = [];
  let first = true;
  const client = createMinerClient({
    fetch: async (url, options) => {
      requests.push({ url, ...options, body: JSON.parse(options.body) });
      if (first) {
        first = false;
        return new Response('{}', { status: 503 });
      }
      return Response.json({ duplicate: false });
    },
  });
  const at = '2026-12-06T00:00:00.000Z';
  await client.productEvent('signup', 'signup-1', at);
  await client.productEvent('activated', 'activation-1', at);
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(requests[0].credentials, 'same-origin');
  assert.deepEqual(requests[0].body, {
    id: 'signup-1',
    name: 'product.signup.v1',
    at,
    properties: { channel: 'web' },
  });
  assert.equal(requests[2].body.name, 'product.activated.v1');
  assert.throws(() => client.productEvent('unregistered', 'x', at));
});
