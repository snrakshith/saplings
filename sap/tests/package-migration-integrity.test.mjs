import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertPackageImportRewrite,
  packageMigrationRecords,
  verifyPackageMigrationSource,
  verifyPackageMigrationDestination,
} from '../scripts/package-migration-integrity.mjs';

test('package migration permits only the pinned imports and workspace dependency changes', () => {
  const root = new URL('../../', import.meta.url);
  const original = JSON.parse(readFileSync(new URL('sap/docs/podium-source-import.json', root))).files;
  assert.equal(packageMigrationRecords.length, 44);
  for (const row of packageMigrationRecords) {
    assert.equal(verifyPackageMigrationSource(row.source, row.originalSha, row.adaptedSha), true);
    if (row.destination) {
      const entry = original.find(item => item.source === row.source);
      assert.equal(verifyPackageMigrationDestination(row.product, entry, readFileSync(new URL(row.destination, root))), true);
    }
  }
  assert.throws(() => assertPackageImportRewrite(
    'sample.ts',
    Buffer.from("import { Gateway } from '@saplings/harbor'; new Gateway(config);"),
    Buffer.from("import { Gateway } from '@saplings/sdk/harbor'; bypass();"),
  ), /more than import specifiers/);
  assert.throws(() => assertPackageImportRewrite(
    'sample/package.json',
    Buffer.from('{"dependencies":{"@saplings/harbor":"workspace:*"},"scripts":{"test":"node --test"}}'),
    Buffer.from('{"dependencies":{"@saplings/sdk":"workspace:*"},"scripts":{"test":"true"}}'),
  ), /unrelated manifest fields/);
});
