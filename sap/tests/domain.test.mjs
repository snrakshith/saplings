import assert from 'node:assert/strict';
import test from 'node:test';
import { modules } from '../shared/modules.mjs';
import { configInput, eventInput, nextVersion } from '../server/domain.mjs';

test('seven unique modules without Atlas', () => {
  assert.equal(modules.length, 7);
  assert.equal(new Set(modules.map((m) => m.id)).size, 7);
  assert.ok(!modules.some((m) => m.id === 'atlas'));
});
test('config validation and legacy version behavior', () => {
  assert.equal(configInput({ name: { $ne: null }, data: {} }), null);
  assert.equal(configInput({ name: 'bucket', data: {} }).name, 'bucket');
  assert.equal(nextVersion(undefined), '1.0.0');
  assert.equal(nextVersion('1.0.0', 'minor'), '1.0.1');
  assert.equal(nextVersion('1.0.1', 'major'), '2.0.0');
});
test('event validation requires project and environment', () => {
  const input = { projectId: 'demo', environment: 'production', event: 'visit', distinctId: 'user', eventId: 'e1' };
  assert.equal(eventInput(input).eventId, 'e1');
  assert.equal(eventInput({ ...input, environment: 'unknown' }), null);
  assert.equal(eventInput({ ...input, distinctId: {} }), null);
});
