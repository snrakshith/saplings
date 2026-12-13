import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, verifyPassword, issueToken, digestToken } from '../server/identity/credentials.ts';
import { permits, validPassword } from '../shared/identity.ts';
import { features, featureInput, transitionAllowed } from '../shared/siza.ts';

test('passwords salted and verified; token digest does not expose bearer', async () => {
  const password = 'example-only-password';
  const a = await hashPassword(password), b = await hashPassword(password);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword(password, a), true);
  assert.equal(await verifyPassword('incorrect', a), false);
  assert.equal(await verifyPassword(password, 'invalid'), false);
  assert.equal(validPassword('short'), false);
  const token = issueToken();
  assert.equal(token.length, 43);
  assert.notEqual(digestToken(token), token);
});
test('role matrix denies unauthorized writes and membership management', () => {
  assert.equal(permits('viewer', 'read'), true);
  assert.equal(permits('viewer', 'write'), false);
  assert.equal(permits('editor', 'members'), false);
  assert.equal(permits('admin', 'audit'), true);
});
test('every Siza capability has distinct input validation and transition graph', () => {
  assert.equal(features.length, 9);
  for (const feature of features) {
    assert.ok(featureInput(feature.id, { name: 'sample', data: feature.example }));
    assert.equal(featureInput(feature.id, { name: 'sample', data: {} }), null);
    assert.equal(transitionAllowed(feature.id, feature.initial, 'nonexistent'), false);
    assert.ok(feature.states.some((state) => transitionAllowed(feature.id, feature.initial, state)));
  }
  assert.equal(transitionAllowed('content-studio', 'draft', 'published'), false);
  assert.equal(transitionAllowed('vaulta', 'trashed', 'active'), true);
});
