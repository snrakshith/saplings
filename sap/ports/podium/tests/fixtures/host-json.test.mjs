import assert from 'node:assert/strict';
import { test } from 'vitest';
import { hostJson } from '../../src/server/host-json.ts';
const token = 'x'.repeat(32),
  endpoint = 'https://provider.example/scope';
test('host credentials and fixed endpoint never come from request body', async () => {
  const request = hostJson(endpoint, token, async (url, init) => {
    assert.equal(String(url), endpoint);
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.authorization, 'Bearer ' + token);
    assert.deepEqual(JSON.parse(init.body), { target: 'fixture' });
    return Response.json({ ok: true });
  });
  assert.deepEqual(await request({ target: 'fixture' }), { ok: true });
  for (const bad of [
    'http://provider.example',
    'https://user:pass@provider.example',
    'https://provider.example?q=1',
  ])
    assert.throws(() => hostJson(bad, token));
});
test('reject provider failure and bounded response', async () => {
  await assert.rejects(
    hostJson(endpoint, token, async () => new Response('bad', { status: 503 }))({}),
  );
  await assert.rejects(
    hostJson(endpoint, token, async () => Response.json({ data: 'x'.repeat(262144) }))({}),
    /too large/,
  );
  await assert.rejects(
    hostJson(endpoint, token, async () => Response.json({}))({ data: 'x'.repeat(16384) }),
    /too large/,
  );
});
