import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedPaths } from '../console/src/web/tenants/environment-comparison.ts';

test('environment comparison identifies changed paths without revealing values', () => {
  const a = { spec: { endpoint: 'secret-a', same: true, routes: ['a'], 'a/b': 1 } };
  const b = { spec: { endpoint: 'secret-b', same: true, routes: ['b'], 'a/b': 2 } };
  assert.deepEqual(changedPaths(a, b), ['/spec/a~1b', '/spec/endpoint', '/spec/routes']);
  assert.deepEqual(changedPaths(a, structuredClone(a)), []);
  assert.deepEqual(changedPaths({ a: 1 }, { b: 2 }), ['/a', '/b']);
});

test('environment comparison bounds the number of reported differences', () => {
  const a = Object.fromEntries(Array.from({ length: 300 }, (_, index) => [index, 1]));
  assert.equal(changedPaths(a, {}).length, 200);
});
