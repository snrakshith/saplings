/** Narrow, hash-pinned adaptation for the UIKit core and Utils search package migration. */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const manifest = JSON.parse(read('sap/docs/ui-search-package-migration.json'));
const invariant = (condition, message) => { if (!condition) throw Error(message); };
const gitBlob = content => createHash('sha1').update('blob ' + content.length + '\0').update(content).digest('hex');
const mappings = { 'ui-core': ['uikit', 'core'], search: ['utils', 'search'] };
const canonical = value => JSON.stringify(value, (_, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
    : item);
export const uiSearchMigrationRecords = manifest.records;
const bySource = new Map(uiSearchMigrationRecords.map(row => [row.source, row]));
const byDestination = new Map(uiSearchMigrationRecords.filter(row => row.destination).map(row => [row.destination, row]));
invariant(manifest.schemaVersion === 1 && /^[0-9a-f]{40}$/.test(manifest.baseCommit), 'Invalid UI/search package migration manifest');
invariant(bySource.size === uiSearchMigrationRecords.length, 'Duplicate UI/search migration source');
invariant(byDestination.size === uiSearchMigrationRecords.filter(row => row.destination).length, 'Duplicate UI/search migration destination');
function archived(path) {
  return execFileSync('git', ['show', manifest.baseCommit + ':' + path], { cwd: fileURLToPath(root), maxBuffer: 10 * 1024 * 1024 });
}
export function assertUISearchRewrite(path, before, after) {
  if (path.endsWith('/package.json')) {
    const expected = JSON.parse(before.toString('utf8'));
    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const deps = expected[section];
      if (!deps) continue;
      for (const [old, [owner]] of Object.entries(mappings)) {
        const key = '@saplings/' + old;
        if (!(key in deps)) continue;
        const version = deps[key];
        invariant(version === 'workspace:*', 'Unexpected migrated dependency range: ' + path + ':' + key);
        delete deps[key];
        deps['@saplings/' + owner] ??= version;
      }
    }
    invariant(canonical(expected) === canonical(JSON.parse(after.toString('utf8'))), 'UI/search migration changed unrelated manifest fields: ' + path);
    return;
  }
  const rewritten = before.toString('utf8')
    .replace(/@saplings\/(ui-core|search)(?![\w-])/g, (_, old) => '@saplings/' + mappings[old].join('/'))
    .replace(/packages\/(ui-core|search)\/(src|dist)\//g, (_, old, dir) => 'packages/' + mappings[old][0] + '/' + dir + '/' + mappings[old][1] + '/');
  const format = text => text.replace(/,\s*}/g, '}').replace(/\s+/g, '');
  invariant(rewritten !== before.toString('utf8') && format(rewritten) === format(after.toString('utf8')), 'UI/search migration changed more than import specifiers: ' + path);
}
export function verifyUISearchSource(path, beforeSha, afterSha) {
  const row = bySource.get(path);
  if (!row) return false;
  invariant(row.product === 'podium' && path.startsWith('platforms/podium/'), 'Unexpected UI/search migration product: ' + path);
  invariant(beforeSha === row.originalSha && afterSha === row.adaptedSha, 'UI/search migration source hash mismatch: ' + path);
  const original = archived(path), adapted = read(path);
  invariant(gitBlob(original) === row.originalSha && original.length === row.originalSize, 'UI/search migration original missing: ' + path);
  invariant(gitBlob(adapted) === row.adaptedSha && adapted.length === row.adaptedSize, 'UI/search migrated source mismatch: ' + path);
  assertUISearchRewrite(path, original, adapted);
  return true;
}
export function verifyUISearchDestination(product, inventory, content) {
  const row = byDestination.get(inventory.destination);
  if (!row) return false;
  invariant(row.product === product && row.source === inventory.source && row.originalSha === inventory.sha && row.originalSize === inventory.size, 'UI/search migration original inventory mismatch: ' + inventory.destination);
  const original = archived(inventory.destination);
  invariant(gitBlob(original) === inventory.sha && original.length === inventory.size, 'UI/search original mirror missing: ' + inventory.destination);
  invariant(gitBlob(content) === row.adaptedSha && content.length === row.adaptedSize, 'UI/search migrated mirror hash mismatch: ' + inventory.destination);
  invariant(read(row.source).equals(content), 'UI/search mirror differs from product: ' + inventory.destination);
  verifyUISearchSource(row.source, row.originalSha, row.adaptedSha);
  return true;
}
