# @saplings/realtime

Broker tenant-scoped application events over SSE, WebSocket, or Socket.IO.

## Install

```bash
npm install @saplings/realtime
```

## Quick start

```ts
import { LocalBroker, RealtimeHub } from '@saplings/realtime';

const principal = { tenantId: 'demo', userId: 'user' };
const hub = new RealtimeHub({
  broker: new LocalBroker(),
  authenticate: async () => principal, // Local fixture. Verify a token in your service.
  authorize: (actor, channel) => actor.tenantId === 'demo' && channel === 'projects',
});

const connection = hub.connect(principal, console.log, () => {});
try {
  await connection.subscribe('projects');
  await hub.publish(principal, 'projects', { id: 'p1', type: 'created' });
} finally {
  await connection.close();
  await hub.close();
}
```

## API and integration

- Authenticate at the transport boundary and authorize subscription and publication per tenant and channel.
- `LocalBroker` is process-local. Use `RedisBroker` with separately connected publish and subscribe clients for multiple processes.
- Configure a journal for replay and resynchronize on `ReplayGapError`. Apply connection and payload limits at the service boundary.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/FOUNDATION_PACKAGES.md) for configuration and operational details.

## Deliver project updates

1. Create a hub in the API, authenticate the transport and authorize both publish and subscribe for each tenant/channel. Treat a channel name supplied by a browser as untrusted.
2. Use LocalBroker for one-process tests and separately connected Redis clients for multi-process deployment. Decide how the application obtains a current snapshot after reconnect.
3. Persist events in a journal if replay is required. On ReplayGapError discard assumptions about missing events and reload authoritative state; do not silently treat an incomplete replay as current.
4. Test unauthorized subscriptions, cross-tenant messages, disconnect, slow consumers, multiple replicas and shutdown. Realtime notifications do not replace durable business transactions.
