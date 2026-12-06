import assert from 'node:assert/strict';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import { sharedIngress } from '../src/server/shared-ingress.ts';

test(
  'bounded concurrent HTTP load exhausts one ingress budget without unbounded state',
  { timeout: 30000 },
  async () => {
    const db = new DatabaseSync(':memory:');
    const consume = sharedIngress(db, () => 60001);
    const server = createServer((_req, res) => {
      const budget = consume(32);
      if (!budget.allowed) res.setHeader('Retry-After', String(budget.retryAfter));
      res
        .writeHead(budget.allowed ? 200 : 429, { 'Content-Type': 'application/json' })
        .end('{"ok":true}');
    });
    server.requestTimeout = 3000;
    server.headersTimeout = 2000;
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const samples = [];
    const statuses = [];
    const baseline = process.memoryUsage().rss;
    let peak = baseline;
    try {
      for (let batch = 0; batch < 16; batch++) {
        await Promise.all(
          Array.from({ length: 16 }, async () => {
            const start = performance.now();
            const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
            await response.arrayBuffer();
            statuses.push(response.status);
            samples.push(performance.now() - start);
            if (response.status === 429) assert.ok(Number(response.headers.get('retry-after')) > 0);
          }),
        );
        peak = Math.max(peak, process.memoryUsage().rss);
      }
      samples.sort((a, b) => a - b);
      const result = {
        requests: statuses.length,
        allowed: statuses.filter((s) => s === 200).length,
        denied: statuses.filter((s) => s === 429).length,
        p95Ms: samples[Math.ceil(samples.length * 0.95) - 1],
        rssGrowthBytes: peak - baseline,
      };
      console.log('isolated HTTP ingress load', JSON.stringify(result));
      assert.equal(result.requests, 256);
      assert.equal(result.allowed, 32);
      assert.equal(result.denied, 224);
      assert.equal(db.prepare('SELECT count(*) AS n FROM console_ingress_budget').get().n, 1);
      assert.ok(result.p95Ms < 3000);
      assert.ok(result.rssGrowthBytes < 128 * 1024 * 1024);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      db.close();
    }
  },
);
