import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertPackageImportRewrite,
  packageMigrationRecords,
  middlewarePilotRecords,
  verifyPackageMigrationSource,
  verifyPackageMigrationDestination,
} from '../scripts/package-migration-integrity.mjs';

test('package migration permits only the pinned imports and workspace dependency changes', () => {
  const root = new URL('../../', import.meta.url);
  const original = JSON.parse(readFileSync(new URL('sap/docs/podium-source-import.json', root))).files;
  assert.equal(packageMigrationRecords.length, 60);
  for (const row of packageMigrationRecords) {
    const pilot = middlewarePilotRecords.find(item => item.source === row.source);
    assert.equal(verifyPackageMigrationSource(row.source, row.originalSha, pilot?.adaptedSha ?? row.adaptedSha), true);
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

test('MW05 starter pilot pins historical source, prior import-only migration, reviewed behavior and mirror bytes', () => {
  const root = new URL('../../', import.meta.url);
  const inventory = JSON.parse(readFileSync(new URL('sap/docs/podium-source-import.json', root))).files;
  assert.equal(middlewarePilotRecords.length, 4);
  for (const row of middlewarePilotRecords) {
    const input = inventory.find(item => item.source === row.source);
    assert.equal(verifyPackageMigrationSource(row.source, row.priorSha, row.adaptedSha), true);
    assert.equal(verifyPackageMigrationDestination(row.product, input, readFileSync(new URL(row.destination, root))), true);
    assert.throws(() => verifyPackageMigrationSource(row.source, row.priorSha, '0'.repeat(40)), /pilot source hash mismatch/);
    assert.throws(() => verifyPackageMigrationDestination(row.product, input, Buffer.from('unreviewed')), /pilot destination hash mismatch/);
  }
});
