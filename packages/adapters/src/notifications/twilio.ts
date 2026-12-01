import type { NotificationAdapter } from '@saplings/sdk';
import { createHttp, credential, identifier, json, type HttpOptions } from '../internal/http.js';
import { validateNotification, type NotificationPolicy } from './types.js';

const phone = (value: string) => /^\+[1-9][0-9]{7,14}$/.test(value);
export function createTwilioSmsAdapter(
  options: HttpOptions &
    NotificationPolicy & {
      accountSid: string;
      authToken: () => string | Promise<string>;
      from: string;
    },
): NotificationAdapter {
  const { accountSid, from } = options;
  if (!/^AC[a-fA-F0-9]{32}$/.test(accountSid) || !phone(from))
    throw new Error('Invalid Twilio configuration');
  const request = createHttp(options);
  return {
    async send(message) {
      await validateNotification(message, 'sms', options);
      if (!phone(message.to) || message.body.length > 1600)
        throw new Error('Invalid SMS destination or length');
      const response = await request(
        'https://api.twilio.com/2010-04-01/Accounts/' + accountSid + '/Messages.json',
        {
          method: 'POST',
          headers: {
            authorization:
              'Basic ' +
              Buffer.from(accountSid + ':' + credential(await options.authToken())).toString(
                'base64',
              ),
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ From: from, To: message.to, Body: message.body }),
        },
      );
      const data = await json(response);
      if (!['accepted', 'queued', 'sending', 'sent', 'delivered'].includes(String(data.status)))
        throw new Error('Twilio did not accept the message');
      return { id: identifier(data.sid), status: 'queued' };
    },
  };
}
