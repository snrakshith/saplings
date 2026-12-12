import test from 'node:test';
import assert from 'node:assert/strict';
import rules from '../src/closure-rules.cjs';
test('team permissions combine without weakening direct access',()=>{
 assert.deepEqual(rules.mergeGrants({cms:'write'},[{cms:'read',support:'read'},{support:'write'}]),{cms:'write',support:'write'});
 assert.throws(()=>rules.mergeGrants({},[{cms:'admin'}]));
 assert.throws(()=>rules.mergeGrants({},[JSON.parse('{"__proto__":"write"}')]));
});
test('ticket tags normalize, deduplicate and reject malformed input',()=>{
 assert.deepEqual(rules.normalizeTags([' Billing ','billing','bug']),['billing','bug']);
 assert.throws(()=>rules.normalizeTags(['<bad>']));
 assert.throws(()=>rules.normalizeTags(Array(21).fill('a')));
});
test('webhook retry delay is bounded and invalid attempts are rejected',()=>{
 assert.equal(rules.retryDelay(1),2000);
 assert.equal(rules.retryDelay(8),256000);
 assert.throws(()=>rules.retryDelay(9));
});
