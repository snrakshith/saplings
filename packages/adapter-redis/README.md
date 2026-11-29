# @saplings/adapter-redis

A Redis or Valkey-backed cache for the `CacheStore` interface in `@saplings/middleware`. Provide a connected node-redis-compatible client; the application owns its lifecycle and connection security.

## Install

```bash
npm install @saplings/adapter-redis @saplings/middleware redis
```

## Usage

```ts
import { createClient } from 'redis';
import { RedisCache } from '@saplings/adapter-redis';
import { publicJsonCache } from '@saplings/middleware';

const client = createClient({ url: process.env.REDIS_URL });
await client.connect();
const cache = new RedisCache(client, 'my-service:public-cache:');
const middleware = publicJsonCache(cache, 30000, async () => ({ status: 'ok' }));
// Mount middleware on an anonymous public GET route, then close the client at shutdown.
```

Entries expire server-side using Redis `PX`. `delete(key)` explicitly invalidates an entry. The adapter rejects values over 128 KiB and TTLs above one day. It is intended for non-sensitive public data; define tenant-aware keys and an authorization model separately before using it for anything else. Configure TLS, authentication, eviction, availability and monitoring for your deployment.
