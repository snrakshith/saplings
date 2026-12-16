import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createOidcKeyCache } from '../packages/sdk/src/kingsman/oidc-verification.ts';
const pins = {
  issuer: 'https://id.example.invalid/realms/console',
  authorizationEndpoint: 'https://id.example.invalid/authorize',
  tokenEndpoint: 'https://id.example.invalid/token',
  jwksUri: 'https://id.example.invalid/jwks',
  clientId: 'console',
};
test('JWKS cache coalesces, refreshes unknown kid and expires', async () => {
  let time = 10000,
    calls = 0,
    kid = 'old';
  const cache = createOidcKeyCache(
    pins,
    async () => {
      calls++;
      return Response.json({ keys: [{ kid }] });
    },
    () => time,
  );
  await Promise.all([cache('old'), cache('old'), cache('old')]);
  assert.equal(calls, 1);
  await cache('old');
  assert.equal(calls, 1);
  kid = 'new';
  time += 5001;
  assert.equal((await cache('new')).keys[0].kid, 'new');
  assert.equal(calls, 2);
  await cache('unknown');
  assert.equal(calls, 2);
  time += 300001;
  await cache('new');
  assert.equal(calls, 3);
});
test('expired JWKS fails closed if refresh unavailable', async () => {
  let time = 10000,
    down = false;
  const cache = createOidcKeyCache(
    pins,
    async () => {
      if (down) throw Error('unavailable');
      return Response.json({ keys: [{ kid: 'primary' }] });
    },
    () => time,
  );
  await cache('primary');
  down = true;
  time += 300001;
  await assert.rejects(cache('primary'), /unavailable/);
});
