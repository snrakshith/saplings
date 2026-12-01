import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createResendAdapter } from '../packages/adapters/dist/notifications/resend.js';
import { createSendGridAdapter } from '../packages/adapters/dist/notifications/sendgrid.js';
import { createTwilioSmsAdapter } from '../packages/adapters/dist/notifications/twilio.js';
import { createNodemailerAdapter } from '../packages/adapters/dist/notifications/nodemailer.js';
import { createFirebasePushAdapter } from '../packages/adapters/dist/notifications/firebase.js';

const message = {
  tenantId: 'a',
  channel: 'email',
  to: 'recipient@example.test',
  body: 'Example',
  metadata: { idempotencyKey: 'event-1' },
};
const base = {
  authorize: (input) => input.tenantId === 'a',
  from: 'sender@example.test',
  apiKey: () => 'fixture',
};

test('Resend and SendGrid authorize and return provider acceptance without claiming delivery', async () => {
  const calls = [];
  const resend = createResendAdapter({
    ...base,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return Response.json({ id: 'email-1' });
    },
  });
  await assert.rejects(resend.send({ ...message, tenantId: 'b' }), /denied/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await resend.send(message), { id: 'email-1', status: 'queued' });
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.redirect, 'error');
  assert.match(calls[0].init.headers['idempotency-key'], /^[a-f0-9]{64}$/);
  await resend.send(message);
  assert.equal(calls[0].init.headers['idempotency-key'], calls[1].init.headers['idempotency-key']);
  const sendgrid = createSendGridAdapter({
    ...base,
    fetch: async () => new Response(null, { status: 202, headers: { 'x-message-id': 'sg-1' } }),
  });
  assert.deepEqual(await sendgrid.send(message), { id: 'sg-1', status: 'queued' });
  await assert.rejects(sendgrid.send({ ...message, to: 'a@b.test,c@d.test' }), /email/);
});

test('SMS, SMTP and Firebase accept only supported channels and verified destinations', async () => {
  const twilio = createTwilioSmsAdapter({
    ...base,
    accountSid: 'AC' + 'a'.repeat(32),
    from: '+12025550123',
    authToken: () => 'fixture',
    fetch: async (_url, init) => {
      assert.equal(init.body.get('To'), '+12025550124');
      return Response.json({ sid: 'SMfixture', status: 'queued' });
    },
  });
  await assert.rejects(twilio.send(message), /Invalid notification/);
  assert.equal(
    (await twilio.send({ ...message, channel: 'sms', to: '+12025550124' })).id,
    'SMfixture',
  );
  const smtp = createNodemailerAdapter(
    { sendMail: async () => ({ messageId: 'smtp-1', accepted: [message.to] }) },
    base,
  );
  assert.equal((await smtp.send(message)).status, 'queued');
  const push = createFirebasePushAdapter({ send: async () => 'fcm-1' }, base);
  assert.equal((await push.send({ ...message, channel: 'push', to: 'device-token' })).id, 'fcm-1');
  await assert.rejects(push.send({ ...message, channel: 'push', tenantId: 'b' }), /denied/);
});
