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

The queue replays a snapshot in FIFO order, stops on failure, and removes only acknowledged operations. Concurrent flush calls on one queue share a promise. Server-side idempotency is mandatory because delivery can succeed before removal fails. The memory store is bounded but not persistent. Supply an account-scoped durable adapter for reload recovery; coordinate multiple tabs externally. Do not store secrets, and clear or isolate data on logout. IndexedDB and conflict resolution are not implemented.
