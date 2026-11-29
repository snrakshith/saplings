import { validateMessage, type QueueMessage, type QueuePublisher } from './types.js';
/** amqplib confirm channel. The caller must declare a durable queue before publishing. */
export interface RabbitConfirmChannel {
  sendToQueue(
    queue: string,
    content: Buffer,
    options: { persistent: boolean; contentType: string; messageId: string; type: string },
    callback: (error: Error | null) => void,
  ): boolean;
  once(event: 'drain', listener: () => void): unknown;
  once(event: 'close' | 'error', listener: (error?: Error) => void): unknown;
  removeListener(event: string, listener: (...args: any[]) => void): unknown;
}
export function createRabbitMqPublisher(
  channel: RabbitConfirmChannel,
  queue: string,
): QueuePublisher {
  if (!queue || queue.length > 255) throw new Error('Invalid queue name');
  return {
    async publish(message: QueueMessage) {
      validateMessage(message);
      const body = Buffer.from(JSON.stringify(message.payload));
      if (body.byteLength > 1048576) throw new Error('Message exceeds 1 MiB');
      let writable = true;
      const confirmed = new Promise<void>((resolve, reject) => {
        writable = channel.sendToQueue(
          queue,
          body,
          {
            persistent: true,
            contentType: 'application/json',
            messageId: message.id,
            type: message.type,
          },
          (error) => (error ? reject(error) : resolve()),
        );
      });
      let cleanup = () => {};
      const drained = writable
        ? Promise.resolve()
        : new Promise<void>((resolve, reject) => {
            cleanup = () => {
              channel.removeListener('drain', drain);
              channel.removeListener('close', closed);
              channel.removeListener('error', failed);
            };
            const drain = () => {
              cleanup();
              resolve();
            };
            const closed = () => {
              cleanup();
              reject(new Error('RabbitMQ channel closed before drain'));
            };
            const failed = (error?: Error) => {
              cleanup();
              reject(error ?? new Error('RabbitMQ channel error'));
            };
            channel.once('drain', drain);
            channel.once('close', closed);
            channel.once('error', failed);
          });
      try {
        await Promise.all([confirmed, drained]);
      } finally {
        cleanup();
      }
    },
  };
}

export interface RabbitDelivery {
  content: Buffer;
  properties: { messageId?: string; type?: string };
}
export interface RabbitConsumerChannel {
  consume(
    queue: string,
    callback: (delivery: RabbitDelivery | null) => void,
    options: { noAck: false },
  ): Promise<{ consumerTag: string }>;
  ack(delivery: RabbitDelivery): void;
  nack(delivery: RabbitDelivery, allUpTo: false, requeue: false): void;
  cancel(consumerTag: string): Promise<unknown>;
}
/** Acknowledge after success. Failed or malformed deliveries are rejected without requeue; configure a dead-letter exchange. */
export async function startRabbitMqConsumer(
  channel: RabbitConsumerChannel,
  queue: string,
  handler: (message: QueueMessage) => Promise<void>,
  onError: (error: unknown) => void,
): Promise<() => Promise<void>> {
  if (!queue || queue.length > 255) throw new Error('Invalid queue name');
  const { consumerTag } = await channel.consume(
    queue,
    (delivery) => {
      if (!delivery) {
        try {
          onError(new Error('RabbitMQ consumer cancelled by broker'));
        } catch {
          /* Reporting is application-owned. */
        }
        return;
      }
      void (async () => {
        try {
          if (delivery.content.byteLength > 1048576) throw new Error('Message exceeds 1 MiB');
          const message: QueueMessage = {
            id: delivery.properties.messageId ?? '',
            type: delivery.properties.type ?? '',
            payload: JSON.parse(delivery.content.toString('utf8')),
          };
          validateMessage(message);
          await handler(message);
          channel.ack(delivery);
        } catch (error) {
          try {
            onError(error);
          } catch {
            /* Error reporting must not interrupt rejection. */
          }
          try {
            channel.nack(delivery, false, false);
          } catch (nackError) {
            try {
              onError(nackError);
            } catch {
              /* Channel already closed. */
            }
          }
        }
      })();
    },
    { noAck: false },
  );
  return async () => {
    await channel.cancel(consumerTag);
  };
}
