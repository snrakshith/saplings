import { validateMessage, type QueuePublisher } from '../queues/types.js';

export interface EventBridgeTransport {
  putEvents(input: {
    Entries: {
      EventBusName: string;
      Source: string;
      DetailType: string;
      Detail: string;
    }[];
  }): Promise<{
    FailedEntryCount?: number;
    Entries?: { EventId?: string; ErrorCode?: string }[];
  }>;
}

/** One event per call. Never interpret HTTP success alone as delivery acceptance. */
export function createEventBridgePublisher(
  client: EventBridgeTransport,
  options: { bus: string; source: string; maxBytes?: number },
): QueuePublisher {
  const { bus, source } = options;
  const maxBytes = options.maxBytes ?? 256 * 1024;
  if (
    !/^(?:[A-Za-z0-9_.-]{1,256}|arn:[A-Za-z0-9:/_.-]{1,1024})$/.test(bus) ||
    !/^[a-zA-Z0-9_.-]{1,128}$/.test(source) ||
    source.startsWith('aws.') ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > 256 * 1024
  )
    throw new Error('Invalid EventBridge configuration');
  return {
    async publish(message) {
      validateMessage(message);
      const detail = JSON.stringify({
        id: message.id,
        type: message.type,
        payload: message.payload,
      });
      const encoder = new TextEncoder();
      const bytes = [source, message.type, detail].reduce(
        (total, value) => total + encoder.encode(value).byteLength,
        0,
      );
      if (bytes > maxBytes) throw new Error('EventBridge entry exceeds byte limit');
      const result = await client.putEvents({
        Entries: [{ EventBusName: bus, Source: source, DetailType: message.type, Detail: detail }],
      });
      const entry = result.Entries?.[0];
      if (
        result.FailedEntryCount !== 0 ||
        result.Entries?.length !== 1 ||
        !entry?.EventId ||
        entry.ErrorCode
      )
        throw new Error('EventBridge did not acknowledge the event');
    },
  };
}
