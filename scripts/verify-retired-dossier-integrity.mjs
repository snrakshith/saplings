import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const files = ['PRODUCT_SPECIFICATION.md', 'TECHNICAL_SPECIFICATION.md', 'GAPS_AND_IMPROVEMENTS.md'];
const root = 'docs/evidence/retired-package-dossiers';

export function gitBlobSha(bytes) {
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}

export function validateArchive(manifest, active, read, list, exists) {
  assert.match(manifest.baseline, /^[0-9a-f]{40}$/);
  assert.ok(manifest.records.length > 0, 'Empty archive manifest');
  const ids = new Set();
  const activeDirectories = new Set(active.features.map((record) => record.directory));
  const activeIds = new Set(active.features.filter((record) => record.group === 'packages').map((record) => record.id));
  for (const record of manifest.records) {
    assert.match(record.id, /^[a-z0-9._-]+$/);
    assert.ok(!ids.has(record.id), 'Duplicate archived ID: ' + record.id);
    ids.add(record.id);
    assert.equal(record.group, 'packages');
    assert.equal(record.directory, 'docs/features/packages/' + record.id);
    assert.equal(record.archiveDirectory, root + '/' + record.id);
    assert.equal(record.originalCommit, manifest.baseline);
    assert.ok(typeof record.acceptance === 'string' && record.acceptance.trim(), 'Missing prior acceptance: ' + record.id);
    assert.ok(!activeDirectories.has(record.directory) && !activeIds.has(record.id) && !exists(record.directory), 'Retired dossier still active: ' + record.id);
    assert.deepEqual(Object.keys(record.originalBlobs).sort(), [...files].sort());
    assert.deepEqual(list(record.archiveDirectory).sort(), [...files].sort(), 'Unexpected archive contents: ' + record.id);
    for (const name of files) {
      const expected = record.originalBlobs[name];
      assert.match(expected, /^[0-9a-f]{40}$/);
      assert.equal(gitBlobSha(read(record.archiveDirectory + '/' + name)), expected, 'Historical blob changed: ' + record.id + '/' + name);
    }
  }
  assert.deepEqual(list(root).sort(), ['README.md', 'manifest.json', ...ids].sort(), 'Unexpected archive inventory');
  return { dossiers: ids.size, documents: ids.size * files.length };
}

export function verifyArchive() {
  const manifest = JSON.parse(readFileSync(root + '/manifest.json', 'utf8'));
  const active = JSON.parse(readFileSync('docs/features/manifest.json', 'utf8'));
  console.log(JSON.stringify(validateArchive(manifest, active, readFileSync, readdirSync, existsSync)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) verifyArchive();
