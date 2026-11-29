import { validateMessage, type QueueMessage, type QueuePublisher } from './types.js';
/** Inject a BullMQ Queue. Queue connection, retries and worker lifecycle are application-owned. */
export interface BullQueue {
  add(name: string, data: unknown, options: { jobId: string }): Promise<unknown>;
}
export function createBullMqPublisher(queue: BullQueue): QueuePublisher {
  return {
    async publish(message: QueueMessage) {
      validateMessage(message);
      await queue.add(message.type, message.payload, { jobId: message.id });
    },
  };
}

export interface BullJob {
  id?: string;
  name: string;
  data: unknown;
}
/** Supply this processor to a BullMQ Worker; thrown errors follow the worker's retry policy. */
export function createBullMqProcessor(handler: (message: QueueMessage) => Promise<void>) {
  return async (job: BullJob): Promise<void> => {
    const message: QueueMessage = { id: job.id ?? '', type: job.name, payload: job.data };
    validateMessage(message);
    await handler(message);
  };
}
