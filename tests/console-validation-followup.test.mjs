import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  examples,
  invalidExamples,
  validateExample,
} from '../platforms/podium/src/web/catalog/validation-playground.ts';
test('all fixture schemas accept valid examples and reject invalid inputs', async () => {
  for (const key of Object.keys(examples)) {
    assert.equal((await validateExample(key, examples[key])).success, true, key);
    assert.equal((await validateExample(key, invalidExamples[key])).success, false, key);
  }
  const nested = await validateExample('nested', invalidExamples.nested);
  assert.ok(nested.issues.some((issue) => issue.path.join('.') === 'team.members.0.email'));
  await assert.rejects(validateExample('profile', '{'));
  await assert.rejects(validateExample('profile', ' '.repeat(32769)), /32 KiB/);
});
