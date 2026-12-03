import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepare, sample } from './index.mjs';

test('category result and validation', () => {
  const result = prepare(sample);
  const expected = {
    output: 'A short sample',
  };
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(result[key], value);
  assert.throws(() => prepare({ ...sample, tenantId: 'other' }));
  assert.throws(() => prepare(null));
});
