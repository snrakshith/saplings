import assert from 'node:assert/strict';
import test from 'node:test';
import { modules, modulePath } from '../shared/modules.ts';
import { configInput, eventInput, eventScope, jsonObject } from '../shared/validation.ts';
import { nextVersion } from '../server/modules/siza/version.ts';
import { loadConfig } from '../server/app/config.ts';

test('seven unique native routes without Atlas', () => {
  assert.equal(modules.length, 7);
  assert.equal(new Set(modules.map((m) => modulePath(m.id))).size, 7);
  assert.ok(!modules.some((m) => m.id === 'atlas'));
});
test('config validation and semver', () => {
  assert.equal(configInput({ name: { $ne: null }, data: {} }), null);
  assert.equal(configInput({ name: 'bucket', data: {} }).name, 'bucket');
  assert.equal(configInput({ name: 'bucket', data: { '$set': 1 } }), null);
  assert.equal(jsonObject(JSON.parse('{"__proto__":{"polluted":true}}')), false);
  assert.equal(nextVersion(), '1.0.0');
  assert.equal(nextVersion('1.0.0'), '1.0.1');
  assert.equal(nextVersion('1.0.1', 'minor'), '1.1.0');
  assert.equal(nextVersion('1.1.0', 'major'), '2.0.0');
});
test('event validation requires bounded identifiers and valid scope', () => {
  const input = { projectId: 'demo', environment: 'production', event: 'visit', distinctId: 'user', eventId: 'e1' };
  assert.equal(eventInput(input).eventId, 'e1');
  assert.equal(eventInput({ ...input, environment: 'unknown' }), null);
  assert.equal(eventInput({ ...input, distinctId: {} }), null);
  assert.equal(eventScope({ projectId: ['demo'], environment: 'production' }), null);
  assert.equal(eventInput({ ...input, properties: { 'a.b': 1 } }), null);
});
test('configuration rejects invalid values and public preview deployment', () => {
  const env = { SAP_MONGO_URI: 'mongodb://127.0.0.1:27017', SAP_BOOTSTRAP_EMAIL: 'owner@example.invalid', SAP_BOOTSTRAP_PASSWORD: 'x'.repeat(32) };
  assert.equal(loadConfig(env).port, 5080);
  assert.throws(() => loadConfig({ ...env, SAP_PORT: '0' }));
  assert.throws(() => loadConfig({ ...env, SAP_HOST: '0.0.0.0' }));
  assert.throws(() => loadConfig({ ...env, NODE_ENV: 'production' }));
});
