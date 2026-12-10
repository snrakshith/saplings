# @saplings/offline

Ordered, dependency-free offline operation replay with a pluggable persistence contract.

## Queue operations

```ts
import { createMemoryOfflineStore, createOfflineQueue } from '@saplings/offline';

const queue = createOfflineQueue(createMemoryOfflineStore<{ title: string }>(), async (operation, signal) => {
  const response = await fetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': operation.id },
    body: JSON.stringify(operation.payload),
    signal,
  });
  if (!response.ok) throw new Error('Delivery failed');
});
await queue.enqueue({ id: crypto.randomUUID(), payload: { title: 'Draft' } });
await queue.flush();
```

The queue replays a snapshot in FIFO order, stops on failure, and removes only acknowledged operations. Concurrent flush calls on one queue share a promise. Server-side idempotency is mandatory because delivery can succeed before removal fails. The memory store is bounded but not persistent. Use the IndexedDB adapter for reload recovery. IndexedDB replay uses Web Locks to coordinate tabs; conflict resolution remains application-owned. Do not store secrets, and clear or isolate data on logout.

## Durable browser storage

```ts
import { createIndexedDbOfflineStore, createOfflineQueue } from '@saplings/offline';

const store = await createIndexedDbOfflineStore<{ title: string }>('opaque-account-scope');
const queue = createOfflineQueue(store, deliver);
await queue.enqueue({ id: crypto.randomUUID(), payload: { title: 'Draft' } });
// On logout, stop active replay before clearing the account queue.
await store.clear();
store.close();
```

The adapter preserves FIFO order across reloads and atomically checks a pending-count limit and unique operation IDs. Use a different opaque account scope for each authenticated tenant and user. Browser quota and eviction policies still apply; this storage is not a security boundary. Replay requires Web Locks and fails closed when unavailable. Server-side conflict resolution remains application-owned. Use server-side idempotency for all queued mutations.

## Recover queued work after reconnect

1. Use stable operation IDs as server idempotency keys. Enqueue only the minimum data needed and flush after connectivity is restored.
2. Persist operations in an appropriate storage adapter when reload recovery is required. Isolate or clear queues when the tenant or identity changes; allow the IndexedDB adapter to coordinate replay across tabs.
3. Test successful delivery followed by failed local deletion, network failure, repeated flush, reload and conflict responses. Never store secrets in queued payloads.

## Secure storage adapter

`createSecureOfflineStore` validates application payloads, bounds serialized records and
serializes operations across instances sharing the same storage object and key. Supply a platform-encrypted storage adapter
and a distinct key per authenticated scope. This does not provide encryption itself or
coordinate separate storage objects, processes or devices.
