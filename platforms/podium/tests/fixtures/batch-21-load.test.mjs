import assert from 'node:assert/strict';
import { test } from 'vitest';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sharedIngress } from '../../src/server/shared-ingress.ts';

test('shared ingress exhaustion keeps one bounded row and reports latency and memory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ingress-bench-'));
  const path = join(dir, 'db.sqlite');
  const a = new DatabaseSync(path);
  const b = new DatabaseSync(path);
  try {
    const first = sharedIngress(a, () => 60001);
    const second = sharedIngress(b, () => 60001);
    const start = process.memoryUsage().rss;
    let admitted = 0;
    let peak = start;
    const samples = [];
    for (let i = 0; i < 10000; i++) {
      const t = performance.now();
      if ((i % 2 ? first : second)(600).allowed) admitted++;
      samples.push(performance.now() - t);
      if (i % 100 === 0) peak = Math.max(peak, process.memoryUsage().rss);
    }
    samples.sort((x, y) => x - y);
    assert.equal(admitted, 600);
    assert.equal(a.prepare('SELECT count(*) AS n FROM console_ingress_budget').get().n, 1);
    const result = {
      requests: 10000,
      admitted,
      denied: 10000 - admitted,
      p95Ms: samples[9499],
      p99Ms: samples[9899],
      rssGrowthBytes: peak - start,
      rows: 1,
    };
    console.log('batch21 shared-ingress benchmark', JSON.stringify(result));
    // Generous local guardrails, not a production throughput SLA.
    assert.ok(result.p99Ms < 500);
    assert.ok(result.rssGrowthBytes < 128 * 1024 * 1024);
  } finally {
    b.close();
    a.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
