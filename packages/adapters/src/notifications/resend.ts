import type { NotificationAdapter } from '@saplings/sdk';
import { createHttp, credential, identifier, json, type HttpOptions } from '../internal/http.js';
import { email, validateNotification, type NotificationPolicy } from './types.js';
import { createHash } from 'node:crypto';

export function createResendAdapter(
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
      const to = email(message.to);
      const key = message.metadata?.idempotencyKey;
      if (key !== undefined && (typeof key !== 'string' || !key || key.length > 200))
        throw new Error('Invalid notification idempotency key');
      const response = await request('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + credential(await options.apiKey()),
          'content-type': 'application/json',
          ...(key
            ? {
                'idempotency-key': createHash('sha256')
                  .update(JSON.stringify([message.tenantId, key]))
                  .digest('hex'),
              }
            : {}),
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: message.subject ?? 'Notification',
          text: message.body,
        }),
      });
      return { id: identifier((await json(response)).id), status: 'queued' };
    },
  };
}
