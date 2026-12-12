import { test } from 'vitest';
import assert from 'node:assert/strict';
import helper from '../platforms/harbor/server/src/utils/ruleUpdate.js';

test('Harbor rule updates permit only declared fields and reject update operators', () => {
  const fields = ['active', 'priority', 'conditions'];
  assert.deepEqual(helper.ruleUpdate({ active: false, priority: 10 }, fields), {
    active: false,
    priority: 10,
  });
  for (const input of [
    null,
    [],
    {},
    { $unset: { active: 1 } },
    { 'conditions.0': {} },
    { active: true, _id: 'other' },
    JSON.parse('{"__proto__":{"active":true}}'),
  ]) {
    assert.equal(helper.ruleUpdate(input, fields), null);
  }
});
