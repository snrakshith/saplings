import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  parseMessageCatalog,
  auditMessageCatalog,
} from '../packages/uikit/src/i18n/catalog-audit.ts';
import {
  productRetention,
  createProductAnalytics,
  registerProductSchemas,
} from '../packages/sdk/src/miner/product-analytics.ts';
import { createEngine } from '../packages/sdk/src/miner/engine.ts';
import { utcWindow } from '../platforms/podium/src/web/services/product-window.mjs';
const day = 86400000,
  start = Date.parse('2026-12-01'),
  end = start + 3 * day;
test('catalog rejects prototype path segments, malformed braces and per-variant drift', () => {
  for (const input of [
    '{"x.constructor":"bad"}',
    '{"greeting":"Hello {name"}',
    '{"items":{"other":"{count}","one":"{broken-name}"}}',
  ])
    assert.throws(() => parseMessageCatalog(input));
  const base = parseMessageCatalog('{"items":{"one":"{count} {item}","other":"{count} {item}"}}');
  const target = parseMessageCatalog('{"items":{"one":"{count}","other":"{count} {item}"}}');
  assert.deepEqual(auditMessageCatalog(base, target).incompatible, ['items']);
});
test('UTC window and right-censored retention', () => {
  const range = utcWindow('2026-12-01', '2026-12-03', end);
  const event = (id, name, time, subject) => ({ id, name, time, subject, properties: {} });
  const result = productRetention(
    [
      event('a', 'product.signup.v1', start + 1, 'u:one'),
      event('b', 'product.signup.v1', start + 2, 'u:two'),
      event('c', 'product.active.v1', start + day, 'u:one'),
      event('d', 'product.active.v1', start + day + 1, 'u:one'),
      event('e', 'product.signup.v1', start + day + 2, 'u:late'),
      event('f', 'product.active.v1', start + 2 * day, 'u:late'),
    ],
    range,
  );
  assert.equal(result.cohort, 2);
  assert.deepEqual(result.days.slice(0, 4), [
    { day: 0, users: 0, rate: 0 },
    { day: 1, users: 1, rate: 0.5 },
    { day: 2, users: 0, rate: 0 },
    { day: 3, users: null, rate: null },
  ]);
  assert.throws(() => productRetention([], { from: start + 1, to: end }));
});
test('health tracks server acceptance, ignores duplicate and isolates scope', async () => {
  const records = new Map();
  const key = (t, c, id) => JSON.stringify([t, c, id]);
  const store = {
    async get(t, c, id) {
      return records.get(key(t, c, id));
    },
    async put(t, c, row) {
      records.set(key(t, c, row.id), row);
    },
    async list(t, c) {
      return [...records]
        .filter(([k]) => {
          const [a, b] = JSON.parse(k);
          return a === t && b === c;
        })
        .map(([, v]) => v);
    },
    async delete(t, c, id) {
      return records.delete(key(t, c, id));
    },
    async transaction(_t, run) {
      return run(this);
    },
  };
  let now = end;
  const engine = createEngine(store, registerProductSchemas({}), 90, () => now);
  const product = createProductAnalytics(store, engine, () => now);
  const actor = {
    tenantId: 'tenant',
    projectId: 'project',
    environment: 'development',
    subject: 'u:demo',
    consent: true,
    permissions: ['miner:read'],
  };
  const input = {
    id: 'event',
    name: 'product.active.v1',
    at: new Date(start).toISOString(),
    properties: { channel: 'web' },
  };
  assert.equal((await product.health(actor)).freshness, 'unknown');
  await engine.track(actor, input);
  assert.equal((await product.health(actor)).lastAcceptedAt, end);
  now += 3600001;
  assert.equal((await engine.track(actor, input)).duplicate, true);
  assert.equal((await product.health(actor)).freshness, 'stale');
  assert.equal((await product.health({ ...actor, projectId: 'other' })).lastAcceptedAt, null);
  assert.equal((await product.health({ ...actor, tenantId: 'other' })).lastAcceptedAt, null);
  await assert.rejects(product.health({ ...actor, permissions: [] }), (e) => e.status === 403);
});
