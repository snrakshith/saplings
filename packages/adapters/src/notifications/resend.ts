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

/** Platform-only invitation transport. Reuses the normal Resend adapter, including
 * its authorization policy, validated sender/recipient and idempotency header.
 * Host must qualify provider deduplication for the worker retry window.
 */
export function createResendOrganizationInvitationDelivery(
  options: Parameters<typeof createResendAdapter>[0] & {
    realm: string;
    encryptionKey: Uint8Array;
    consoleUrl: string;
  },
) {
  const url = new URL(options.consoleUrl);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^[a-zA-Z0-9_.-]{1,128}$/.test(options.realm) ||
    options.encryptionKey.length !== 32
  )
    throw Error('Invalid platform invitation delivery configuration');
  const provider = createResendAdapter({
    ...options,
    timeoutMs: Math.min(options.timeoutMs ?? 8000, 8000),
  });
  const key = new Uint8Array(options.encryptionKey);
  return {
    key,
    async send(
      input: {
        realm: string;
        organizationId: string;
        email: string;
        token: string;
        expiresAt: number;
        idempotencyKey: string;
      },
      signal: AbortSignal,
    ) {
      signal.throwIfAborted();
      if (
        input.realm !== options.realm ||
        !/^[a-zA-Z0-9_.:-]{1,128}$/.test(input.organizationId) ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.token) ||
        !/^[a-f0-9]{64}$/.test(input.idempotencyKey) ||
        !Number.isSafeInteger(input.expiresAt)
      )
        throw Error('Invalid platform invitation delivery scope');
      const receipt = await provider.send({
        tenantId: 'platform:' + options.realm,
        channel: 'email',
        to: input.email,
        subject: 'Saplings organization invitation',
        body: [
          'You have been invited to join a Saplings organization.',
          'Open ' + url.href + ' and sign in using the invited email address.',
          'Organization: ' + input.organizationId,
          'Invitation code: ' + input.token,
          'Expires: ' + new Date(input.expiresAt).toISOString(),
          'If you did not expect this invitation, ignore this message.',
        ].join('\n\n'),
        metadata: { idempotencyKey: input.idempotencyKey },
      });
      if (!receipt.id || !['queued', 'sent'].includes(receipt.status))
        throw Error('Invitation provider acknowledgement unavailable');
      return { id: receipt.id, status: receipt.status } as {
        id: string;
        status: 'queued' | 'sent';
      };
    },
  };
}
