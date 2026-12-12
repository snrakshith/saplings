import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyRootReferences } from './check-retired-root-doc-links.mjs';
import { findRetiredDossierReferences } from './check-retired-dossier-links.mjs';

test('root links distinguish active paths, pinned links and plain mentions', () => {
  const name = ['CI_WORKFLOW', 'POLICY.md'].join('_');
  const log = ['verification', 'results.txt'].join('-');
  const pinned = 'a'.repeat(40);
  const cases = [
    ['README.md', '[old](docs/' + name + ')', 'active-path'],
    ['docs/README.md', '[old](' + log + ')', 'active-path'],
    ['docs/sites/README.md', '[old](../' + name + '#policy)', 'active-path'],
    [
      'README.md',
      '[old](https://github.com/snrakshith/saplings/blob/main/docs/' + log + ')',
      'active-path',
    ],
    [
      'README.md',
      '[old](https://github.com/snrakshith/saplings/blob/' + pinned + '/docs/' + name + ')',
      'pinned-history',
    ],
    ['docs/README.md', 'Previously retired ' + name + '.', 'plain-mention'],
    ['README.md', '[unrelated](other/' + log + ')', undefined],
    ['docs/README.md', '[old]: ' + name + '#policy', 'active-path'],
    ['docs/README.md', '[old]: <' + log + '>', 'active-path'],
    ['docs/README.md', '<a href="' + name + '">old</a>', 'active-path'],
    ['docs/README.md', '<img src="' + log + '">', 'active-path'],
    [
      'README.md',
      '[old](https://raw.githubusercontent.com/snrakshith/saplings/docs/branch/docs/' + log + ')',
      'active-path',
    ],
  ];
  for (const [file, content, expected] of cases)
    assert.equal(classifyRootReferences(file, content)[0]?.kind, expected, content);
});

test('archived dossier links distinguish former paths and pinned history', () => {
  const retired = [{ id: 'saplings-utils' }];
  const former = ['features', 'packages', retired[0].id, 'PRODUCT_SPECIFICATION.md'].join('/');
  const active = findRetiredDossierReferences('docs/README.md', '[old](' + former + ')', retired);
  assert.equal(active.length, 1);
  assert.equal(active[0].historical, false);
  const pinned = findRetiredDossierReferences(
    'README.md',
    '[old](https://github.com/snrakshith/saplings/blob/' + 'a'.repeat(40) + '/docs/' + former + ')',
    retired,
  );
  assert.equal(pinned.length, 1);
  assert.equal(pinned[0].historical, true);
});

test('removed duplicate archive paths require a migration-history or pinned link', () => {
  const retired = [{ id: 'saplings-utils' }];
  const archive = ['evidence', 'retired-package-dossiers', 'README.md'].join('/');
  const stale = findRetiredDossierReferences('docs/README.md', '[old](' + archive + ')', retired);
  assert.equal(stale.length, 1);
  assert.equal(stale[0].historical, false);
  const pinned = findRetiredDossierReferences(
    'README.md',
    '[history](https://github.com/snrakshith/saplings/blob/' +
      'a'.repeat(40) +
      '/docs/' +
      archive +
      ')',
    retired,
  );
  assert.equal(pinned.length, 1);
  assert.equal(pinned[0].historical, true);
  assert.equal(
    findRetiredDossierReferences(
      'docs/README.md',
      '[history](architecture/PACKAGE_MIGRATION_HISTORY.md)',
      retired,
    ).length,
    0,
  );
});
