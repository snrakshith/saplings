import type { StateChannel, Store } from './types.js';
/** Last-writer-wins replication. Supply a unique writer ID per tab and a channel per store. */
export function replicateStore<T>(
  store: Store<T>,
  writer: string,
  channel: StateChannel,
  parse: (raw: unknown) => T,
  onError?: (error: unknown) => void,
) {
  if (!writer) throw new Error('Writer ID required');
  let clock = 0,
    lastWriter = '',
    applying = false;
  const stopLocal = store.subscribe(() => {
    if (applying) return;
    lastWriter = writer;
    try {
      channel.publish(JSON.stringify({ clock: ++clock, writer, value: store.getState() }));
    } catch (error) {
      onError?.(error);
    }
  });
  const stopRemote = channel.subscribe((message) => {
    try {
      const next = JSON.parse(message);
      if (
        !next ||
        !Number.isSafeInteger(next.clock) ||
        next.clock < 1 ||
        typeof next.writer !== 'string' ||
        !next.writer ||
        !Object.hasOwn(next, 'value')
      )
        throw new Error('Invalid replicated state');
      if (next.clock < clock || (next.clock === clock && next.writer <= lastWriter)) return;
      const value = parse(next.value);
      clock = next.clock;
      lastWriter = next.writer;
      applying = true;
      try {
        store.setState(value);
      } finally {
        applying = false;
      }
    } catch (error) {
      onError?.(error);
    }
  });
  return () => {
    stopLocal();
    stopRemote();
  };
}
export function broadcastStateChannel(channel: BroadcastChannel): StateChannel {
  return {
    publish: (message) => channel.postMessage(message),
    subscribe(listener) {
      const handle = (event: MessageEvent<unknown>) => {
        if (typeof event.data === 'string') listener(event.data);
      };
      channel.addEventListener('message', handle);
      return () => channel.removeEventListener('message', handle);
    },
  };
}
