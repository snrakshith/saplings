import type { NotificationAdapter } from '@saplings/sdk';
export type NotificationMessage = Parameters<NotificationAdapter['send']>[0];
export interface NotificationPolicy {
  /** Trusted tenant/contact/consent lookup. Never use request-supplied consent. */
  authorize(message: Readonly<NotificationMessage>): boolean | Promise<boolean>;
}
export function email(value: string) {
  if (
    typeof value !== 'string' ||
    value.length > 254 ||
    !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value)
  )
    throw new Error('Invalid email address');
  return value;
}
export async function validateNotification(
  message: NotificationMessage,
  channel: NotificationMessage['channel'],
  policy: NotificationPolicy,
) {
  if (
    !message.tenantId ||
    message.channel !== channel ||
    typeof message.to !== 'string' ||
    !message.to ||
    message.to.length > 4096 ||
    /[\r\n]/.test(message.to) ||
    typeof message.body !== 'string' ||
    !message.body.trim() ||
    Buffer.byteLength(message.body) > 32768 ||
    (message.subject !== undefined &&
      (typeof message.subject !== 'string' ||
        message.subject.length > 200 ||
        /[\r\n]/.test(message.subject)))
  )
    throw new Error('Invalid notification');
  if (!(await policy.authorize(Object.freeze({ ...message }))))
    throw new Error('Notification denied');
}
