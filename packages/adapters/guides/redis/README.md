# Redis and Valkey cache adapter

Use a connected node-redis-compatible client for a shared public JSON cache. The host manages connection lifecycle, security and deployment.

```bash
npm install @saplings/adapters @saplings/middleware redis
```

```ts
import { createClient } from 'redis';
import { RedisCache } from '@saplings/adapters/cache/redis';
import { publicJsonCache } from '@saplings/middleware';
const client = createClient({ url: process.env.REDIS_URL });
await client.connect();
const cache = new RedisCache(client, 'my-service:public:');
const middleware = publicJsonCache(cache, 30000, async () => ({ status: 'ok' }));
// Mount on an anonymous public GET route; close the client at shutdown.
```

Redis TTLs expire entries server-side; `delete(key)` invalidates one entry. Entries are limited to 128 KiB and TTLs to one day. Do not cache private or tenant-specific data without a separate isolation and authorization design. Configure TLS, authentication and eviction.
