// Preserved original contract regression; legacy architecture assertions are reference evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {integrationFingerprint,sameSourceScope,replayReceipt} from '../server/modules/siza/_source/modules/business-suite/apps/api/src/integration-policy.mjs';
test('integration fingerprint is stable for object key order and changes with payload',()=>{
 assert.equal(integrationFingerprint({b:2,a:1}),integrationFingerprint({a:1,b:2}));
 assert.notEqual(integrationFingerprint({a:1}),integrationFingerprint({a:2}));
});
test('cross-tenant source and conflicting replay are rejected',()=>{
 assert.equal(sameSourceScope({organizationId:'org-a'},'org-a'),true);
 assert.equal(sameSourceScope({organizationId:'org-b'},'org-a'),false);
 assert.equal(sameSourceScope(null,'org-a'),false);
 const receipt={fingerprint:integrationFingerprint({x:1}),result:{id:'record'}};
 assert.deepEqual(replayReceipt(receipt,integrationFingerprint({x:1})),{id:'record',replayed:true});
 assert.throws(()=>replayReceipt(receipt,integrationFingerprint({x:2})),{status:409});
 assert.equal(replayReceipt(undefined,'x'),undefined);
});
