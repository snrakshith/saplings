import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { routes, visibleRoutes } from './routes.ts';

test('27 distinct routes have independent screen files and registry entries', () => {
  assert.equal(routes.length, 27);
  assert.equal(new Set(routes.map(({ id }) => id)).size, 27);
  const registry = readFileSync(new URL('./registry.ts', import.meta.url), 'utf8');
  for (const { id } of routes) {
    const match = registry.match(new RegExp("from '../screens/([a-z]+/" + id + "Screen)'"));
    assert.ok(match, id);
    const source = readFileSync(
      new URL('../screens/' + match[1] + '.tsx', import.meta.url),
      'utf8',
    );
    assert.match(source, new RegExp('export function ' + id + 'Screen'));
    assert.ok(registry.includes(id + ': ' + id + 'Screen'));
    assert.match(source, /@saplings\/murph-appui/);
  }
  assert.ok(visibleRoutes(false).every(({ access }) => access === 'public'));
  assert.ok(visibleRoutes(true).some(({ id }) => id === 'Tasks'));
  assert.ok(!visibleRoutes(true).some(({ id }) => id === 'SignIn'));
});
