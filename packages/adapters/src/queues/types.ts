import type { QueueMessage } from '@saplings/types/adapters';
export type { QueueMessage, QueuePublisher } from '@saplings/types/adapters';

export function validateMessage(message: QueueMessage): void {
  if (
    !message ||
    typeof message.id !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(message.id) ||
    typeof message.type !== 'string' ||
    !/^[A-Za-z0-9._-]{1,128}$/.test(message.type)
  )
    throw new Error('Invalid message ID or type');
  const encoded = JSON.stringify(message.payload);
  if (encoded === undefined) throw new Error('Message payload must be JSON serializable');
  if (new TextEncoder().encode(encoded).byteLength > 1048576)
    throw new Error('Message exceeds 1 MiB');
}
