import { test } from 'vitest';
import assert from 'node:assert/strict';
import { isSafeUpdateDocument } from '../apps/k12/server/src/utils/safeUpdateDocument.js';

test('K12 update requests accept nested data but reject Mongo operators and unsafe paths', () => {
  assert.equal(isSafeUpdateDocument({ profile: { name: 'Example' }, children: [] }), true);
  for (const input of [
    null,
    [],
    { $unset: { status: 1 } },
    { 'profile.name': 'Example' },
    { profile: { $ne: null } },
    JSON.parse('{"__proto__":{"status":true}}'),
  ]) {
    assert.equal(isSafeUpdateDocument(input), false);
  }
});
