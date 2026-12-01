import { validateMessage, type QueuePublisher } from './types.js';

/** Inject a JetStream client (not Core NATS); require a durable publish acknowledgement. */
export interface JetStreamPublisher {
  publish(
    subject: string,
    data: Uint8Array,
    options: { msgID: string; timeout: number },
  ): Promise<{ stream: string; seq: number; duplicate: boolean }>;
}
export function createJetStreamPublisher(
  client: JetStreamPublisher,
  subject: string,
  timeoutMs = 10000,
): QueuePublisher {
  if (
    !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(subject) ||
    subject.length > 200 ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120000
  )
    throw new Error('Invalid JetStream configuration');
  return {
    async publish(message) {
      validateMessage(message);
      const data = new TextEncoder().encode(JSON.stringify(message));
      if (data.byteLength > 262144) throw new Error('JetStream envelope too large');
      const result = await client.publish(subject, data, {
        msgID: message.id,
        timeout: timeoutMs,
      });
      if (!result.stream || !Number.isSafeInteger(result.seq) || result.seq < 1)
        throw new Error('JetStream did not acknowledge the message');
    },
  };
}
