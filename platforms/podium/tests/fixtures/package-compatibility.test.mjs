import assert from 'node:assert/strict';
import { test } from 'vitest';
import { dependencyIssue, installedRangeMatches } from '../../src/server/package-compatibility.ts';
const pkg = (name, version, dependencies = {}) => ({
  name: '@saplings/' + name,
  version,
  dependencies,
});
test('workspace and conservative stable ranges', () => {
  for (const [version, range] of [
    ['1.2.3', 'workspace:*'],
    ['1.2.3', '^1.0.0'],
    ['0.2.4', '^0.2.3'],
    ['1.2.4', '~1.2.3'],
    ['0.0.1', '^0.0.1'],
    ['1.0.0-rc.1', '1.0.0-rc.1'],
  ])
    assert.equal(installedRangeMatches(version, range), true);
  for (const [version, range] of [
    ['2.0.0', '^1.0.0'],
    ['0.3.0', '^0.2.3'],
    ['1.3.0', '~1.2.3'],
    ['0.0.2', '^0.0.1'],
    ['1.2.3', '>=1.0.0'],
    ['1.0.0-rc.1', '^1.0.0'],
  ])
    assert.equal(installedRangeMatches(version, range), false);
});
test('transitive incompatibility is attributed to the owning package', () => {
  const packages = [
    pkg('a', '1.0.0', { '@saplings/b': 'workspace:*' }),
    pkg('b', '1.0.0', { '@saplings/c': '^1.0.0' }),
    pkg('c', '2.0.0'),
  ];
  assert.match(dependencyIssue('@saplings/a', packages), /@saplings\/b requires @saplings\/c/);
  packages[2].version = '1.1.0';
  assert.equal(dependencyIssue('@saplings/a', packages), null);
});
test('missing transitive dependency fails closed; unrelated packages ignored', () => {
  const a = pkg('a', '1.0.0', { '@saplings/b': 'workspace:*' }),
    b = pkg('b', '1.0.0'),
    c = pkg('c', '1.0.0', { '@saplings/missing': 'workspace:*' });
  assert.match(dependencyIssue('@saplings/a', [a, c]), /missing @saplings\/b/);
  assert.equal(dependencyIssue('@saplings/a', [a, b, c]), null);
});
test('cycles terminate and duplicate installed identities fail closed', () => {
  const a = pkg('a', '1.0.0', { '@saplings/b': 'workspace:*' }),
    b = pkg('b', '1.0.0', { '@saplings/a': 'workspace:*' });
  assert.equal(dependencyIssue('@saplings/a', [a, b]), null);
  assert.match(dependencyIssue('@saplings/a', [a, b, a]), /Duplicate/);
});
