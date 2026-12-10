import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  operationGroups,
  operationLabel,
  operationSections,
} from '../platforms/podium/src/web/services/operation-navigation.ts';

test('every existing operation is discoverable exactly once', () => {
  const ids = operationGroups.flatMap((group) => [...group.ids]);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.sort(), operationSections.map(([id]) => id).sort());
  assert.equal(ids.length, 41);
});

test('operation labels remain compatible with the existing endpoint identifiers', () => {
  for (const [id, label] of operationSections) assert.equal(operationLabel(id), label);
  assert.equal(operationLabel('unknown'), 'unknown');
});
