import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  searchFixture,
  simulateGeneration,
} from '../platforms/podium/src/web/catalog/developer-playground.ts';

test('AI fixture enforces actual generation budget before dispatch and settles usage', async () => {
  const result = await simulateGeneration('hello', 20, 8);
  assert.equal(result.reserved, 13);
  assert.equal(result.settled, 9);
  assert.equal(result.remaining, 11);
  assert.equal(result.exampleCost.micros, 13);
  await assert.rejects(() => simulateGeneration('hello', 10, 8), /Budget exceeded/);
  await assert.rejects(() => simulateGeneration('hello', 20, -1));
});

test('search fixture enforces tenant and record authorization', async () => {
  const viewer = await searchFixture('report', false);
  assert.deepEqual(viewer.items, [{ title: 'Project report' }]);
  const admin = await searchFixture('report', true);
  assert.equal(admin.items.length, 2);
  assert.ok(admin.items.every((item) => !item.title.includes('Other tenant')));
  assert.equal(admin.facets.kind.report, 2);
  assert.equal((await searchFixture('unmatched', false)).items.length, 0);
});
