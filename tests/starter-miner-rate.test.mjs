import { test } from 'vitest';
import assert from 'node:assert/strict';
import express from 'express';
import { minerRoutes } from '../platforms/podium/templates/starter/backend/src/services/miner-routes.ts';

test('anonymous Miner consent and events are rate limited before writing', async () => {
  const counts = new Map();
  const rateState = {
    async increment(key) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { count, resetAt: Date.now() + 60000 };
    },
  };
  const auth = {
    async identity() {},
    visitor() {
      return undefined;
    },
    consent() {},
  };
  let writes = 0;
  const services = {
    miner: {
      async track() {
        writes++;
        return { ok: true };
      },
    },
  };
  const app = express();
  app.use(express.json());
  app.use(
    minerRoutes(
      services,
      auth,
      { tenantId: 't', projectId: 'p', environment: 'development' },
      rateState,
    ),
  );
  app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (let i = 0; i < 11; i++) {
      const response = await fetch(`${base}/api/miner/consent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
      });
      assert.equal(response.status, i < 10 ? 200 : 429);
    }
    for (let i = 0; i < 301; i++) {
      const response = await fetch(`${base}/api/miner/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(response.status, i < 300 ? 200 : 429);
    }
    assert.equal(writes, 300);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
