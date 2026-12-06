import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  searchDiagnostics,
  searchObservationFresh,
} from '../../templates/starter/backend/src/services/search-diagnostics.ts';
test('empty search healthy', async () => {
  const v = await searchDiagnostics(
    async () => [],
    () => 1000,
  );
  assert.equal(v.status, 'ok');
  assert.equal(v.configured, true);
});
test('stale boundary and future observations', async () => {
  const v = await searchDiagnostics(
    async () => [],
    () => 1000,
  );
  assert.equal(searchObservationFresh(v, 30999), true);
  assert.equal(searchObservationFresh(v, 31000), false);
  assert.equal(searchObservationFresh(v, 999), false);
});
test('provider error redacted', async () => {
  const v = await searchDiagnostics(async () => {
    throw Error('private diagnostic');
  });
  assert.equal(v.status, 'degraded');
  assert.ok(!JSON.stringify(v).includes('private'));
});
test('deadline degrades', async () => {
  assert.equal(
    (await searchDiagnostics(() => new Promise(() => {}), Date.now, 5)).status,
    'degraded',
  );
});
test('unconfigured explicit', async () => {
  const v = await searchDiagnostics();
  assert.equal(v.status, 'not-configured');
  assert.equal(v.configured, false);
});
