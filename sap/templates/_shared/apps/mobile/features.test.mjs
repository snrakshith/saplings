import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  routes,
  defaults,
  normalizePreferences,
  selectRoutes,
  searchTasks,
  mockSubscription,
} from './features.mjs';

test('at least 20 unique routes and private screens are never mounted before login', () => {
  assert.ok(routes.length >= 20);
  assert.equal(new Set(routes.map(({ id }) => id)).size, routes.length);
  assert.ok(selectRoutes(false).every(({ access }) => access === 'public'));
  assert.equal(selectRoutes(true).length, routes.length);
});

test('invalid or unknown preferences cannot override defaults', () => {
  assert.deepEqual(normalizePreferences(null), defaults);
  assert.deepEqual(normalizePreferences({ theme: 'bad', analytics: true, token: 'secret' }), {
    ...defaults,
    analytics: true,
  });
});

test('task search and mock subscription transition are deterministic', () => {
  const tasks = [{ result: { task: 'First task' } }, { result: { task: 'Second task' } }];
  assert.deepEqual(searchTasks(tasks, ' FIRST '), [tasks[0]]);
  const free = { plan: 'free', simulated: true };
  const pro = mockSubscription(free, 'subscribe');
  assert.deepEqual(pro, { plan: 'pro', simulated: true });
  assert.deepEqual(mockSubscription(pro, 'restore'), pro);
  assert.deepEqual(mockSubscription(pro, 'cancel'), free);
});
