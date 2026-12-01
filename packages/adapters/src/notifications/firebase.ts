import type { NotificationAdapter } from '@saplings/sdk';
import { identifier } from '../internal/http.js';
import { validateNotification, type NotificationPolicy } from './types.js';

/** Inject Firebase Admin Messaging. Only a single verified registration token is supported. */
export interface FirebaseMessaging {
  send(message: { token: string; notification: { title: string; body: string } }): Promise<string>;
}
export function createFirebasePushAdapter(
  messaging: FirebaseMessaging,
  policy: NotificationPolicy,
): NotificationAdapter {
  return {
    async send(message) {
      await validateNotification(message, 'push', policy);
      if (/\s/.test(message.to) || Buffer.byteLength(message.body) > 3000)
        throw new Error('Invalid push token or payload');
      return {
        id: identifier(
          await messaging.send({
            token: message.to,
            notification: { title: message.subject ?? 'Notification', body: message.body },
          }),
        ),
        status: 'queued',
      };
    },
  };
}
