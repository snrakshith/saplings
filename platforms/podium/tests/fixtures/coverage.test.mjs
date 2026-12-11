import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';

test('external acceptance manifest maps every live-blocked checklist ID without claiming live closure', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('./external-acceptance.json', import.meta.url), 'utf8'),
  );
  const tracker = readFileSync(
    new URL('../../../../docs/CONSOLE_IDP_ENGINEERING_CHECKLIST.md', import.meta.url),
    'utf8',
  );
  const ids = tracker
    .split('\n')
    .filter((line) => /^\| IDP-.*\| External blocked \|/.test(line))
    .map((line) => line.split('|')[1].trim())
    .sort();
  assert.equal(manifest.mode, 'mock');
  assert.deepEqual(manifest.cases.map((entry) => entry.taskId).sort(), ids);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of manifest.cases) {
    assert.ok(['implemented', 'partial', 'planned'].includes(entry.status));
    assert.ok(entry.fixture && entry.remaining);
  }
});
