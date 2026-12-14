import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SQLiteStore } from '@saplings/adapters/database/sqlite';
import { createApp } from './server.mjs';

if (process.env.NODE_ENV === 'production')
  throw new Error('Local mobile runtime is not production ready');

const directory = fileURLToPath(new URL('./.data/', import.meta.url));
mkdirSync(directory, { recursive: true, mode: 0o700 });
const store = new SQLiteStore(join(directory, 'mobile.sqlite'));
try {
  await store.health();
  const grants = [
    { token: process.env.DEMO_OWNER_TOKEN, tenantId: 'north', actorId: 'owner', canWrite: true },
    { token: process.env.DEMO_VIEWER_TOKEN, tenantId: 'south', actorId: 'viewer', canWrite: false },
  ];
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  const server = createApp({ grants, store }).listen(port, '127.0.0.1');
  server.once('error', () => {
    void store.close().finally(() => {
      process.exitCode = 1;
    });
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () =>
      server.close(() => {
        void store.close();
      }),
    );
  }
} catch (error) {
  await store.close();
  throw error;
}
