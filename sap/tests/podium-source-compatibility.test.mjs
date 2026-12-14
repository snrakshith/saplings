import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkRange,
  checkPackageRange,
  checkPackageManager,
  capabilityProjection,
} from '../shared/podium/templates/compatibility-matrix.mjs';
for (const [range, version, expected] of [
  ['^22.1.0', '22.9.0', 'matches'],
  ['^22.1.0', '23.0.0', 'incompatible'],
  ['>=22 <25', '24.0.0', 'matches'],
  ['22 - 24', '24.0.0', 'review-required'],
  [null, '24.0.0', 'not-declared'],
  ['^0.2.3', '0.3.0', 'incompatible'],
  ['22.x || 24.x', '24.1.0', 'matches'],
  ['^22.0.0', '22.0.0-rc.1', 'review-required'],
  ['22.x || latest', '22.0.0', 'review-required'],
  ['<=22', '22.9.0', 'matches'],
  ['>22', '22.9.0', 'incompatible'],
  ['22.x.1', '22.0.1', 'review-required'],
])
  test(String(range) + ' against ' + version, () =>
    assert.equal(checkRange(range, version), expected),
  );
test('workspace and pinned manager', () => {
  assert.equal(checkPackageRange('workspace:*', '1.0.0'), 'workspace');
  assert.equal(checkPackageManager('pnpm@10.1.0', '10.2.0'), 'incompatible');
});
test('generated manifests distinguish required, optional peer and development packages', () => {
  const rows = capabilityProjection({
    files: [
      {
        path: 'apps/api/package.json',
        content:
          '{"dependencies":{"@saplings/sdk":"^1.0.0","@saplings/optional":"1.0.0"},"optionalDependencies":{"@saplings/optional":"1.0.0"},"peerDependencies":{"@saplings/peer":"1.0.0"},"peerDependenciesMeta":{"@saplings/peer":{"optional":true}},"devDependencies":{"@saplings/test":"1.0.0"}}',
      },
      { path: 'apps/web/package.json', content: '{"dependencies":{"@saplings/peer":"1.0.0"}}' },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.name, r.kind]),
    [
      ['@saplings/optional', 'optional'],
      ['@saplings/peer', 'required'],
      ['@saplings/sdk', 'required'],
      ['@saplings/test', 'development'],
    ],
  );
  assert.equal(rows.find((r) => r.name === '@saplings/peer').requirements.length, 2);
});
