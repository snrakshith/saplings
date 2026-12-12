import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeReferences } from './check-retired-evidence.mjs';

const old = ['docs', 'evidence', 'report.json'].join('/');
test('detects active root and relative paths', () => {
  assert.equal(activeReferences('README.md', old).length, 1);
  assert.equal(activeReferences('docs/README.md', '[old](evidence/report.json)').length, 1);
  assert.equal(
    activeReferences('docs/features/saas/SAAS-001/TECH.md', '../../../evidence/report.json').length,
    1,
  );
});
test('allows pinned history and current artifact paths', () => {
  const remote = 'https://github.com/snrakshith/saplings/blob/';
  assert.equal(activeReferences('README.md', remote + 'a'.repeat(40) + '/' + old).length, 0);
  assert.equal(activeReferences('README.md', remote + 'main/' + old).length, 1);
  assert.equal(activeReferences('README.md', 'quality-results/evidence/report.json').length, 0);
});

test('does not interpret ordinary prose as a filesystem path', () => {
  assert.equal(activeReferences('docs/README.md', 'Collect evidence before release.').length, 0);
  assert.equal(
    activeReferences('docs/README.md', 'Review evidence/head before release.').length,
    1,
  );
});
