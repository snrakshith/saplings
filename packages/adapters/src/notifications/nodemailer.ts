import type { NotificationAdapter } from '@saplings/sdk';
import { identifier } from '../internal/http.js';
import { email, validateNotification, type NotificationPolicy } from './types.js';

/** Pass an initialized Nodemailer transport with host-configured TLS and timeouts. */
export interface MailTransport {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<{ messageId: string; accepted?: unknown[]; rejected?: unknown[] }>;
}
export function createNodemailerAdapter(
  transport: MailTransport,
  options: NotificationPolicy & { from: string },
): NotificationAdapter {
  const from = email(options.from);
  return {
    async send(message) {
      await validateNotification(message, 'email', options);
      const result = await transport.sendMail({
        from,
        to: email(message.to),
        subject: message.subject ?? 'Notification',
        text: message.body,
      });
      if (!result.accepted?.length || result.rejected?.length)
        throw new Error('SMTP did not accept the message');
      return { id: identifier(result.messageId), status: 'queued' };
    },
  };
}
