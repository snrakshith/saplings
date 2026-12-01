import { validateMessage, type QueuePublisher } from './types.js';

/** Inject a connected KafkaJS producer. The host owns broker authentication and lifecycle. */
export interface KafkaProducer {
  send(input: {
    topic: string;
    acks: number;
    timeout: number;
    messages: { key: string; value: string; headers: Record<string, string> }[];
  }): Promise<readonly { errorCode: number }[]>;
}
export function createKafkaPublisher(
  producer: KafkaProducer,
  topic: string,
  timeoutMs = 10000,
): QueuePublisher {
  if (
    !/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,248}$/.test(topic) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 120000
  )
    throw new Error('Invalid Kafka configuration');
  return {
    async publish(message) {
      validateMessage(message);
      const body = JSON.stringify(message);
      if (Buffer.byteLength(body) > 262144) throw new Error('Kafka envelope too large');
      const result = await producer.send({
        topic,
        acks: -1,
        timeout: timeoutMs,
        messages: [{ key: message.id, value: body, headers: { 'sapling-type': message.type } }],
      });
      if (!result.length || result.some((item) => item.errorCode !== 0))
        throw new Error('Kafka did not acknowledge the message');
    },
  };
}

import { decodeEnvelope, type QueueHandler } from './consumer.js';

/** KafkaJS eachMessage handler; configure autoCommit=false and eachMessage heartbeat externally. */
export function createKafkaConsumerHandler(options: {
  handle: QueueHandler;
  commitOffsets(offsets: { topic: string; partition: number; offset: string }[]): Promise<void>;
  timeoutMs?: number;
}) {
  const timeout = options.timeoutMs ?? 30000;
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 120000)
    throw new Error('Invalid Kafka consumer timeout');
  return async (input: {
    topic: string;
    partition: number;
    message: { value: Uint8Array | null; offset: string };
    heartbeat(): Promise<void>;
  }) => {
    if (!input.message.value || !/^\d+$/.test(input.message.offset))
      throw new Error('Invalid Kafka delivery');
    const signal = AbortSignal.timeout(timeout);
    const message = decodeEnvelope(input.message.value);
    await input.heartbeat();
    await options.handle(message, signal);
    signal.throwIfAborted();
    await input.heartbeat();
    await options.commitOffsets([
      {
        topic: input.topic,
        partition: input.partition,
        offset: String(BigInt(input.message.offset) + 1n),
      },
    ]);
  };
}
