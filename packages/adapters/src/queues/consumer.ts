import { validateMessage, type QueueMessage } from './types.js';

export type QueueHandler = (message: QueueMessage, signal: AbortSignal) => Promise<void>;
export type DeadLetterHandler = (
  input: { reason: 'invalid' | 'exhausted'; source: string; deliveryId: string },
  signal: AbortSignal,
) => Promise<void>;

export function decodeEnvelope(data: Uint8Array): QueueMessage {
  if (!(data instanceof Uint8Array) || data.byteLength > 262144)
    throw new Error('Invalid queue envelope size');
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid queue envelope');
  const message = value as QueueMessage;
  validateMessage(message);
  return { id: message.id, type: message.type, payload: message.payload };
}

/** Never acknowledge before successful work or confirmed dead-letter persistence. */
export function createDeliveryProcessor(options: {
  handle: QueueHandler;
  deadLetter: DeadLetterHandler;
  timeoutMs?: number;
  maxDeliveries?: number;
}) {
  const timeout = options.timeoutMs ?? 30000;
  const maxDeliveries = options.maxDeliveries ?? 5;
  if (
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    timeout > 120000 ||
    !Number.isSafeInteger(maxDeliveries) ||
    maxDeliveries < 1 ||
    maxDeliveries > 100
  )
    throw new Error('Invalid consumer settings');
  return async (delivery: {
    data: Uint8Array;
    source: string;
    deliveryId: string;
    attempt: number;
    ack(): Promise<void>;
    retry(): Promise<void>;
  }) => {
    if (!Number.isSafeInteger(delivery.attempt) || delivery.attempt < 1)
      throw new Error('Invalid delivery attempt');
    const signal = AbortSignal.timeout(timeout);
    let message: QueueMessage;
    try {
      message = decodeEnvelope(delivery.data);
    } catch {
      await options.deadLetter(
        { reason: 'invalid', source: delivery.source, deliveryId: delivery.deliveryId },
        signal,
      );
      signal.throwIfAborted();
      await delivery.ack();
      return;
    }
    try {
      await options.handle(message, signal);
      signal.throwIfAborted();
    } catch {
      if (delivery.attempt < maxDeliveries) {
        await delivery.retry();
        return;
      }
      await options.deadLetter(
        { reason: 'exhausted', source: delivery.source, deliveryId: delivery.deliveryId },
        AbortSignal.timeout(timeout),
      );
    }
    await delivery.ack();
  };
}
