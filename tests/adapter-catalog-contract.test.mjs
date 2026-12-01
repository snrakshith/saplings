import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rows = JSON.parse(
  readFileSync(new URL('../packages/adapters/expansion-catalog.json', import.meta.url), 'utf8'),
);
assert.equal(rows.length, 25);
assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
for (const row of rows) {
  test(row.id + ' has an independently loadable implementation and setup contract', async () => {
    assert.equal(row.status, 'implemented');
    assert.equal(typeof row.liveVerified, 'boolean');
    const directory = row.package.split('/')[1];
    const manifest = JSON.parse(
      readFileSync(new URL('../packages/' + directory + '/package.json', import.meta.url), 'utf8'),
    );
    const entry = manifest.exports[row.entry];
    assert.ok(entry, 'Missing package export');
    const module = await import(
      new URL('../packages/' + directory + '/' + (entry.default ?? entry.import), import.meta.url)
        .href
    );
    assert.equal(typeof module[row.setup.symbol], 'function');
    assert.ok(row.scope.length > 0);
    assert.ok(row.setup.requiredBindings.length > 0);
  });
}
