import assert from 'node:assert/strict';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { test } from 'vitest';
import { createConsoleApp } from '../platforms/podium/src/server/app.ts';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';

test('actual Console application bounds shared HTTP admission and reports resource use', async () => {
  const store = new ConsoleStore(':memory:');
  const token = 'local-fixture-token-that-is-long-enough';
  const server = createConsoleApp({ store, token, ingressMaximum: 32 }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const statuses = [],
    samples = [];
  const baseline = process.memoryUsage().rss;
  let peak = baseline;
  try {
    for (let n = 0; n < 8; n++) {
      await Promise.all(
        Array.from({ length: 16 }, async () => {
          const start = performance.now();
          const result = await fetch(base + '/api/session', {
            headers: { Authorization: 'Bearer ' + token },
            signal: AbortSignal.timeout(5000),
          });
          await result.arrayBuffer();
          statuses.push(result.status);
          samples.push(performance.now() - start);
          if (result.status === 429) assert.ok(Number(result.headers.get('retry-after')) > 0);
        }),
      );
      peak = Math.max(peak, process.memoryUsage().rss);
    }
    samples.sort((a, b) => a - b);
    const result = {
      requests: 128,
      allowed: statuses.filter((s) => s === 200).length,
      denied: statuses.filter((s) => s === 429).length,
      p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
      rssGrowthBytes: peak - baseline,
    };
    console.log('Console HTTP resource fixture', JSON.stringify(result));
    assert.equal(result.allowed, 32);
    assert.equal(result.denied, 96);
    assert.ok(result.p95Ms < 5000);
    assert.ok(result.rssGrowthBytes < 128 * 1024 * 1024);
    assert.equal((await fetch(base + '/health/live')).status, 200);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  }
}, 30000);
