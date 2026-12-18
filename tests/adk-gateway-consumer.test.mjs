import { test } from 'vitest';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createRedisNonceClaim } from '../packages/adapters/dist/cache/nonce.js';
import { requireGatewayAssertion } from '../packages/middleware/dist/index.js';
import {
  createPrincipalAssertionSigner,
  createPrincipalAssertionVerifier,
} from '../packages/sdk/dist/harbor/index.js';

test('nonce adapter rejects expired claims and propagates shared store outages', async () => {
  let calls = 0;
  const claim = createRedisNonceClaim(
    {
      async set() {
        calls++;
        throw Error('unavailable');
      },
    },
    'gateway/orders',
  );
  const now = Math.floor(Date.now() / 1000);
  assert.equal(await claim('nonce', now), false);
  assert.equal(await claim('nonce', now + 100), false);
  await assert.rejects(claim('nonce', now + 30), /unavailable/);
  assert.equal(calls, 1);
});

test('gateway middleware trusts only verified identities and rejects replay and tampering', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const sign = createPrincipalAssertionSigner({ issuer: 'gateway', key: privateKey });
  const used = new Set();
  const verify = createPrincipalAssertionVerifier({
    issuer: 'gateway',
    audience: 'orders',
    key: publicKey,
    claimNonce: async (nonce) => {
      if (used.has(nonce)) return false;
      used.add(nonce);
      return true;
    },
  });
  const body = Uint8Array.of(1, 2);
  const token = sign({
    subject: 'verified-user',
    tenantId: 'tenant-a',
    audience: 'orders',
    method: 'POST',
    target: '/orders?x=1',
    body,
  });
  const middleware = requireGatewayAssertion({ verify, rawBody: (req) => req.rawBody });
  const request = () => ({
    method: 'POST',
    url: '/orders?x=1',
    rawBody: body,
    headers: { 'x-sapling-assertion': token, 'x-sapling-tenant': 'forged' },
    sapling: { userId: 'forged', tenantId: 'forged', permissions: ['admin'] },
  });
  const invoke = async (req) => {
    let error;
    await middleware(req, {}, (value) => {
      error = value;
    });
    return error;
  };
  const tampered = request();
  tampered.rawBody = Uint8Array.of(3);
  assert.equal((await invoke(tampered)).statusCode, 401);
  assert.equal(tampered.sapling, undefined);
  const valid = request();
  assert.equal(await invoke(valid), undefined);
  assert.equal(valid.sapling.userId, 'verified-user');
  assert.equal(valid.sapling.tenantId, 'tenant-a');
  assert.equal(valid.sapling.permissions, undefined);
  const replay = request();
  assert.equal((await invoke(replay)).statusCode, 401);
  assert.equal(replay.sapling, undefined);
  const missing = request();
  delete missing.rawBody;
  assert.equal((await invoke(missing)).statusCode, 401);
});

test('two gateway middleware instances use the same atomic nonce namespace and fail closed on outage', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const sign = createPrincipalAssertionSigner({ issuer: 'gateway', key: privateKey });
  const claimed = new Set();
  let unavailable = false;
  const redis = {
    async set(key) {
      if (unavailable) throw new Error('store unavailable');
      if (claimed.has(key)) return null;
      claimed.add(key);
      return 'OK';
    },
  };
  const instance = () =>
    requireGatewayAssertion({
      verify: createPrincipalAssertionVerifier({
        issuer: 'gateway',
        audience: 'orders',
        key: publicKey,
        claimNonce: createRedisNonceClaim(redis, 'gateway/orders'),
      }),
      rawBody: (req) => req.rawBody,
    });
  const a = instance();
  const b = instance();
  const body = Buffer.from('{"order":1}');
  const token = () =>
    sign({
      subject: 'verified-user',
      tenantId: 'tenant-a',
      audience: 'orders',
      method: 'POST',
      target: '/orders?x=1',
      body,
    });
  const invoke = async (middleware, assertion) => {
    const req = {
      method: 'POST',
      url: '/mount-relative',
      originalUrl: '/orders?x=1',
      headers: { 'x-sapling-assertion': assertion },
      rawBody: body,
    };
    let error;
    await middleware(req, {}, (value) => {
      error = value;
    });
    return { error, req };
  };
  const assertion = token();
  const results = await Promise.all([invoke(a, assertion), invoke(b, assertion)]);
  assert.equal(results.filter((result) => !result.error).length, 1);
  assert.equal(results.find((result) => result.error).error.statusCode, 401);
  unavailable = true;
  const failed = await invoke(a, token());
  assert.equal(failed.error.statusCode, 401);
  assert.equal(failed.req.sapling, undefined);
});
