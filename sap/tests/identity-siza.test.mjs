import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, verifyPassword, issueToken, digestToken } from '../server/identity/credentials.ts';
import { permits, validPassword } from '../shared/identity.ts';
import { features, featureInput, transitionAllowed, evaluateFlag } from '../shared/siza.ts';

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
  assert.notEqual(await digestToken(token), token);
  assert.equal(await digestToken(token), await digestToken(token));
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

test('rollout percentage is bounded, stable and overrides take precedence', () => {
  const row = { id: 'flag', state: 'enabled', data: { rolloutPercent: 0, enabledAccounts: ['allowed'], disabledAccounts: ['blocked'] } };
  assert.equal(evaluateFlag(row, 'allowed'), true);
  assert.equal(evaluateFlag(row, 'other'), false);
  assert.equal(evaluateFlag({ ...row, data: { rolloutPercent: 100, disabledAccounts: ['blocked'] } }, 'blocked'), false);
  assert.equal(featureInput('flags', { name: 'flag', data: { description: 'test', rolloutPercent: 101 } }), null);
});

test('DCS flag expiry disables explicit overrides and lifecycle validation bounds metadata',()=>{
 const row={id:'flag',state:'enabled',data:{expiresAt:1000,enabledAccounts:['a']}};
 assert.equal(evaluateFlag(row,'a',{},999),true);
 assert.equal(evaluateFlag(row,'a',{},1000),false);
 const valid={description:'Flag',expiresAt:null,poc:{name:'Ops',escalationMail:'ops@example.invalid',oncallId:'team'}};
 assert.ok(featureInput('flags',{name:'feature',data:valid}));
 for(const patch of [{expiresAt:-1},{expiresAt:'tomorrow'},{poc:{escalationMail:'invalid'}},{poc:{unexpected:'value'}}])assert.equal(featureInput('flags',{name:'feature',data:{...valid,...patch}}),null);
});
