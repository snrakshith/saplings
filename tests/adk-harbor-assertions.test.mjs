import { test } from 'vitest';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import {
  createPrincipalAssertionSigner,
  createPrincipalAssertionVerifier,
} from '../packages/sdk/dist/harbor/index.js';

test('signed assertions bind audience, method, path and body, and reject replay', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const issue = createPrincipalAssertionSigner({ issuer: 'gateway', key: privateKey });
  const used = new Set();
  const check = createPrincipalAssertionVerifier({
    issuer: 'gateway',
    audience: 'orders',
    key: publicKey,
    claimNonce: async (nonce) => {
      if (used.has(nonce)) return false;
      used.add(nonce);
      return true;
    },
  });
  const request = {
    subject: 'user',
    tenantId: 'tenant',
    audience: 'orders',
    method: 'POST',
    target: '/orders?version=1',
    body: Uint8Array.of(1, 2),
  };
  const token = issue(request);
  await assert.rejects(check(token, { ...request, method: 'GET' }), /Invalid principal/);
  await assert.rejects(check(token, { ...request, target: '/other' }), /Invalid principal/);
  await assert.rejects(check(token, { ...request, body: Uint8Array.of(3) }), /Invalid principal/);
  await assert.rejects(
    check(issue({ ...request, audience: 'billing' }), request),
    /Invalid principal/,
  );
  const claims = await check(token, request);
  assert.equal(claims.tenantId, 'tenant');
  assert.equal(claims.subject, 'user');
  await assert.rejects(check(token, request), /Invalid principal/);
});
