import type { NotificationAdapter } from '@saplings/sdk';
import { createHttp, credential, identifier, type HttpOptions } from '../internal/http.js';
import { email, validateNotification, type NotificationPolicy } from './types.js';

export function createSendGridAdapter(
  options: HttpOptions &
    NotificationPolicy & {
      apiKey: () => string | Promise<string>;
      from: string;
    },
): NotificationAdapter {
  const from = email(options.from);
  const request = createHttp(options);
  return {
    async send(message) {
      await validateNotification(message, 'email', options);
      const response = await request('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + credential(await options.apiKey()),
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: email(message.to) }] }],
          from: { email: from },
          subject: message.subject ?? 'Notification',
          content: [{ type: 'text/plain', value: message.body }],
        }),
      });
      await response.body?.cancel().catch(() => undefined);
      return { id: identifier(response.headers.get('x-message-id')), status: 'queued' };
    },
  };
}
