import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertUISearchRewrite, uiSearchMigrationRecords, verifyUISearchSource, verifyUISearchDestination } from '../scripts/ui-search-migration-integrity.mjs';

test('UI/search relocation preserves original inventory and only rewrites package references', () => {
  const root = new URL('../../', import.meta.url);
  const original = JSON.parse(readFileSync(new URL('sap/docs/podium-source-import.json',root))).files;
  assert.equal(uiSearchMigrationRecords.length,13);
  for (const row of uiSearchMigrationRecords) {
    assert.equal(verifyUISearchSource(row.source,row.originalSha,row.adaptedSha),true);
    if (row.destination) {
      const entry = original.find(item => item.source === row.source);
      assert.equal(verifyUISearchDestination(row.product,entry,readFileSync(new URL(row.destination,root))),true);
    }
  }
  assert.throws(() => assertUISearchRewrite('sample.ts', Buffer.from("import { search } from '@saplings/search'; search(items, query, options);"),Buffer.from("import { search } from '@saplings/utils/search'; bypass();")), /more than import specifiers/);
  assert.throws(() => assertUISearchRewrite('sample/package.json',Buffer.from('{"dependencies":{"@saplings/ui-core":"workspace:*"},"scripts":{"test":"node --test"}}'),Buffer.from('{"dependencies":{"@saplings/uikit":"workspace:*"},"scripts":{"test":"true"}}')), /unrelated manifest fields/);
});
