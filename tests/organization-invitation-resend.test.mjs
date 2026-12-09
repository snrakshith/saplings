import assert from 'node:assert/strict';
import { test } from 'vitest';
import { randomBytes } from 'node:crypto';
import { createResendOrganizationInvitationDelivery } from '../packages/adapters/src/notifications/resend.ts';

test('platform invitation transport reuses Resend with scoped authorization and stable idempotency', async () => {
  const calls = [];
  const adapter = createResendOrganizationInvitationDelivery({
    realm: 'platform',
    encryptionKey: randomBytes(32),
    consoleUrl: 'https://console.example.test/',
    from: 'identity@example.test',
    apiKey: () => 'test-key',
    authorize: (message) =>
      message.tenantId === 'platform:platform' && message.to === 'member@example.test',
    fetch: async (url, init) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ id: 'receipt' }), { status: 200 });
    },
  });
  const input = {
    realm: 'platform',
    organizationId: 'org-a',
    email: 'member@example.test',
    token: 'a'.repeat(43),
    expiresAt: 100_000,
    idempotencyKey: 'b'.repeat(64),
  };
  const signal = new AbortController().signal;
  assert.deepEqual(await adapter.send(input, signal), { id: 'receipt', status: 'queued' });
  await adapter.send(input, signal);
  assert.equal(calls[0].headers['idempotency-key'], calls[1].headers['idempotency-key']);
  assert.ok(calls[0].body.text.includes(input.token));
  await assert.rejects(adapter.send({ ...input, realm: 'foreign' }, signal), /scope/);
  await assert.rejects(adapter.send({ ...input, email: 'foreign@example.test' }, signal), /denied/);
  assert.equal(calls.length, 2);
});
