import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { assertPackageImportRewrite, packageMigrationRecords, verifyPackageMigrationSource, verifyPackageMigrationDestination } from '../scripts/package-migration-integrity.mjs';

test('UI/search relocation preserves original inventory and only rewrites package references', () => {
  const root = new URL('../../', import.meta.url);
  const original = JSON.parse(readFileSync(new URL('sap/docs/podium-source-import.json',root))).files;
  const uiSearchMigrationRecords = packageMigrationRecords.filter(row => /@saplings\/(?:ui-core|search)(?![\w-])/.test(execFileSync('git',['show','fa9152d61909ab3a66a703f9dfe0990d3562e54e:'+row.source],{encoding:'utf8',cwd:root})));
  assert.equal(uiSearchMigrationRecords.length,13);
  for (const row of uiSearchMigrationRecords) {
    assert.equal(verifyPackageMigrationSource(row.source,row.originalSha,row.adaptedSha),true);
    if (row.priorAdaptedSha) assert.equal(verifyPackageMigrationSource(row.source,row.priorAdaptedSha,row.adaptedSha),true);
    if (row.destination) {
      const entry = original.find(item => item.source === row.source);
      assert.equal(verifyPackageMigrationDestination(row.product,entry,readFileSync(new URL(row.destination,root))),true);
    }
  }
  assert.throws(() => assertPackageImportRewrite('sample.ts', Buffer.from("import { search } from '@saplings/search'; search(items, query, options);"),Buffer.from("import { search } from '@saplings/utils/search'; bypass();")), /more than import specifiers/);
  assert.throws(() => assertPackageImportRewrite('sample/package.json',Buffer.from('{"dependencies":{"@saplings/ui-core":"workspace:*"},"scripts":{"test":"node --test"}}'),Buffer.from('{"dependencies":{"@saplings/uikit":"workspace:*"},"scripts":{"test":"true"}}')), /unrelated manifest fields/);
});
