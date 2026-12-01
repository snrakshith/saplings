import { createHash } from 'node:crypto';
import type { Store } from '@saplings/sdk';
import { record } from '../internal/http.js';

export type DeliveryState = 'queued' | 'sent' | 'delivered' | 'failed' | 'complained';
export interface DeliveryEvent {
  provider: 'resend' | 'sendgrid' | 'twilio';
  eventId: string;
  messageId: string;
  state: DeliveryState;
  occurredAt: number;
}
type Receipt = {
  id: string;
  provider: string;
  messageId: string;
  state: DeliveryState;
  occurredAt: number;
};
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const safeId = (value: unknown) => {
  if (typeof value !== 'string' || !value || value.length > 512 || /[\r\n]/.test(value))
    throw new Error('Invalid delivery event identifier');
  return value;
};
const ranks: Record<DeliveryState, number> = {
  queued: 0,
  sent: 1,
  delivered: 2,
  failed: 3,
  complained: 4,
};

/** The host verifies original raw bytes using the official provider webhook verifier. */
export function createDeliveryReceiptHandler(options: {
  store: Store;
  verify(raw: Uint8Array, headers: Headers): Promise<DeliveryEvent[]>;
  /** Resolve an existing provider message mapping from a trusted account-specific registry. */
  resolveTenant(
    provider: DeliveryEvent['provider'],
    messageId: string,
  ): Promise<string | undefined>;
}) {
  if (!options.store.transaction) throw new Error('Transactional receipt store required');
  return async (raw: Uint8Array, headers: Headers) => {
    if (!(raw instanceof Uint8Array) || raw.byteLength > 1048576)
      throw new Error('Invalid receipt body');
    const events = await options.verify(raw, headers);
    if (!Array.isArray(events) || events.length > 500) throw new Error('Invalid receipt batch');
    let processed = 0;
    for (const event of events) {
      const provider = event.provider;
      if (
        !['resend', 'sendgrid', 'twilio'].includes(provider) ||
        !Object.hasOwn(ranks, event.state) ||
        !Number.isSafeInteger(event.occurredAt) ||
        event.occurredAt < 0 ||
        event.occurredAt > Date.now() + 300000
      )
        throw new Error('Invalid delivery event');
      const messageId = safeId(event.messageId);
      const eventId = safeId(event.eventId);
      const tenant = await options.resolveTenant(provider, messageId);
      if (!tenant || tenant.startsWith('__sapling_')) throw new Error('Unknown delivery mapping');
      const id = hash([provider, messageId]);
      const key = hash([provider, eventId]);
      const changed = await options.store.transaction!(tenant, async (tx) => {
        const previous = await tx.get<Receipt>(tenant, 'delivery-receipts', id);
        if (await tx.get(tenant, 'delivery-receipt-events', key)) return false;
        if (
          !previous ||
          (event.occurredAt >= previous.occurredAt && ranks[event.state] >= ranks[previous.state])
        ) {
          await tx.put(tenant, 'delivery-receipts', {
            id,
            provider,
            messageId,
            state: event.state,
            occurredAt: event.occurredAt,
          });
        }
        await tx.put(tenant, 'delivery-receipt-events', { id: key, messageId });
        return true;
      });
      if (changed) processed++;
    }
    return { processed };
  };
}
const resendStates: Record<string, DeliveryState> = {
  'email.sent': 'sent',
  'email.delivered': 'delivered',
  'email.bounced': 'failed',
  'email.failed': 'failed',
  'email.complained': 'complained',
};
/** Normalize only a payload already authenticated by the official Resend/Svix verifier. */
export function normalizeResendReceipt(value: unknown, verifiedEventId: string): DeliveryEvent[] {
  const event = record(value);
  const state =
    typeof event.type === 'string' && Object.hasOwn(resendStates, event.type)
      ? resendStates[event.type]
      : undefined;
  if (!state) return [];
  return [
    {
      provider: 'resend',
      eventId: safeId(verifiedEventId),
      messageId: safeId(record(event.data).email_id),
      state,
      occurredAt: Date.parse(String(event.created_at)),
    },
  ];
}
const sendGridStates: Record<string, DeliveryState> = {
  processed: 'queued',
  delivered: 'delivered',
  bounce: 'failed',
  dropped: 'failed',
  spamreport: 'complained',
};
/** Normalize a verified SendGrid batch. Map sg_message_id to the outbound receipt in the host. */
export function normalizeSendGridReceipts(value: unknown): DeliveryEvent[] {
  if (!Array.isArray(value) || value.length > 500) throw new Error('Invalid SendGrid batch');
  return value.flatMap((entry) => {
    const event = record(entry);
    const state =
      typeof event.event === 'string' && Object.hasOwn(sendGridStates, event.event)
        ? sendGridStates[event.event]
        : undefined;
    if (!state) return [];
    return [
      {
        provider: 'sendgrid' as const,
        eventId: safeId(event.sg_event_id),
        messageId: safeId(event.sg_message_id),
        state,
        occurredAt: Number(event.timestamp) * 1000,
      },
    ];
  });
}
const twilioStates: Record<string, DeliveryState> = {
  queued: 'queued',
  sent: 'sent',
  delivered: 'delivered',
  undelivered: 'failed',
  failed: 'failed',
};
/** Normalize verified form parameters. The host validates the exact configured callback URL. */
export function normalizeTwilioReceipt(
  value: URLSearchParams,
  receivedAt = Date.now(),
): DeliveryEvent[] {
  const status = value.get('MessageStatus');
  if (!status || !Object.hasOwn(twilioStates, status)) return [];
  const messageId = safeId(value.get('MessageSid'));
  return [
    {
      provider: 'twilio',
      eventId: hash([messageId, status]),
      messageId,
      state: twilioStates[status],
      occurredAt: receivedAt,
    },
  ];
}
