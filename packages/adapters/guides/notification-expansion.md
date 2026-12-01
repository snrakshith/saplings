# Notification adapter expansion

Install @saplings/adapters. HTTP adapters use built-in fetch; for SMTP install nodemailer and
for push install firebase-admin in the application. Pass a configured transport or credential
resolver and an authorization callback that checks trusted tenant/contact/consent records.

```ts
import { createResendAdapter } from '@saplings/adapters/notifications/resend';
const notifications = createResendAdapter({
  from: 'verified-sender@example.test',
  apiKey: () => secretManager.read('resend'),
  authorize: (message) => contacts.canNotify(message.tenantId, message.to),
});
// Pass notifications as providers.notifications in createSapling.
```

SendGrid uses createSendGridAdapter with the same options. Twilio uses createTwilioSmsAdapter
with accountSid, authToken, from (E.164) and authorize. createNodemailerAdapter(transport,
{ from, authorize }) requires SMTP TLS, authentication and connection/socket timeouts.
createFirebasePushAdapter(messaging, { authorize }) requires a tenant-owned verified device token.

Use a durable outbox and stable keys. Only Resend's explicit idempotency header is implemented.
Provider acceptance is not a delivery receipt; signed event/webhook verification, bounce handling,
provider sandbox tests, rate policies, retry/dead-letter operations and privacy review remain
production acceptance gates. Never log contacts, message bodies or provider credentials.
