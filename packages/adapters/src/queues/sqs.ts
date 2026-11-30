import { validateMessage, type QueuePublisher } from './types.js';

/** Inject the AWS SDK v3 aggregate SQS client, or an equivalent transport. */
export interface SqsTransport {
  sendMessage(input: {
    QueueUrl: string;
    MessageBody: string;
    MessageGroupId?: string;
    MessageDeduplicationId?: string;
  }): Promise<{ MessageId?: string }>;
}

export function createSqsPublisher(
  client: SqsTransport,
  queueUrl: string,
  options: { groupId?: string; maxBytes?: number } = {},
): QueuePublisher {
  const url = new URL(queueUrl);
  const maxBytes = options.maxBytes ?? 262144;
  const fifo = url.pathname.endsWith('.fifo');
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > 1048576 ||
    (fifo && !options.groupId) ||
    (!fifo && options.groupId) ||
    (options.groupId !== undefined && !/^[A-Za-z0-9_.-]{1,128}$/.test(options.groupId))
  )
    throw new Error('Invalid SQS publisher configuration');
  const groupId = options.groupId;
  return {
    async publish(message) {
      validateMessage(message);
      const body = JSON.stringify({
        id: message.id,
        type: message.type,
        payload: message.payload,
      });
      if (new TextEncoder().encode(body).byteLength > maxBytes)
        throw new Error('SQS message exceeds byte limit');
      const result = await client.sendMessage({
        QueueUrl: queueUrl,
        MessageBody: body,
        ...(fifo && { MessageGroupId: groupId, MessageDeduplicationId: message.id }),
      });
      if (!result.MessageId) throw new Error('SQS did not acknowledge the message');
    },
  };
}
