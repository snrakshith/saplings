import assert from 'node:assert/strict';
import { test } from 'vitest';
import { changedPaths } from '../platforms/podium/src/web/tenants/configuration/environment-comparison.ts';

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

test('reordered object keys inside arrays do not create false differences', () => {
  const left = { routes: [{ name: 'api', options: { secure: true, port: 443 } }] };
  const right = { routes: [{ options: { port: 443, secure: true }, name: 'api' }] };
  assert.deepEqual(changedPaths(left, right), []);
  right.routes[0].options.port = 8443;
  assert.deepEqual(changedPaths(left, right), ['/routes']);
  assert.deepEqual(changedPaths({ routes: ['a', 'b'] }, { routes: ['b', 'a'] }), ['/routes']);
  assert.deepEqual(changedPaths({ routes: [] }, { routes: [null] }), ['/routes']);
  assert.deepEqual(changedPaths({ routes: [{ a: null }] }, { routes: [{ b: null }] }), ['/routes']);
  assert.deepEqual(changedPaths({ routes: [] }, { routes: {} }), ['/routes']);
});

test('depth-limited comparisons preserve structural equality and return paths only', () => {
  const wrap = (value) => {
    for (let depth = 0; depth < 24; depth++) value = { child: value };
    return value;
  };
  const left = wrap({ a: 'private-first', b: true });
  assert.deepEqual(changedPaths(left, wrap({ b: true, a: 'private-first' })), []);
  assert.deepEqual(changedPaths(left, wrap({ b: true, a: 'private-second' })), [
    '/child'.repeat(24),
  ]);
});
