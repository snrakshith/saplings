// Reconcile existing source-migration flags with exact source declaration excerpts.
// The canonical AST generator remains scripts/generate-feature-specs.mjs.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { reconcileRecord } from './feature-dossier-snapshot.mjs';
const root = 'docs/features';
const path = root + '/manifest.json';
const manifest = JSON.parse(fs.readFileSync(path, 'utf8'));
const pending = manifest.features.filter((record) => record.sourceReconciliation);
if (pending.some((record) => record.group === 'saas'))
  throw Error(
    'Reconcile SaaS sources in the canonical inventory and regenerate the consolidated handbook',
  );
if (!pending.length) {
  console.log('No source-reconciliation flags remain.');
  process.exit(0);
}
const baseline = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const read = (file) => fs.readFileSync(file, 'utf8');
const results = pending.map((record) => reconcileRecord(record, manifest.version, read, baseline));
const by = new Map(results.map((result) => [result.record.directory, result]));
for (const result of results)
  for (const doc of result.docs) {
    if (!fs.existsSync(doc.path)) throw Error('Missing existing dossier ' + doc.path);
  }
manifest.features = manifest.features.map((record) => by.get(record.directory)?.record ?? record);
let index =
  '# Feature specifications and engineering backlog — ' +
  manifest.version +
  '\n\nSaaS features share one consolidated handbook; other dossiers retain product, technical and gap documents. A generated dossier is not implementation completion. Review owner, acceptance and source references before closing a task.\n\n**' +
  manifest.total +
  ' dossiers / ' +
  manifest.documents +
  ' feature documents.**\n\n[Package migration history](../architecture/PACKAGE_MIGRATION_HISTORY.md) records original package-level acceptance and links to historical Git revisions. Migrated records have current-source declaration snapshots, not full AST signatures or runtime proof.\n\n';
for (const [group, count] of Object.entries(manifest.counts)) {
  if (group === 'saas') {
    index +=
      '## saas (' +
      count +
      ')\n\n[Consolidated SaaS feature handbook](saas/README.md) — all features by domain.\n\n';
    continue;
  }
  index +=
    '## ' +
    group +
    ' (' +
    count +
    ')\n\n| ID / name | Product | Technical | Gaps |\n|---|---|---|---|\n';
  for (const record of manifest.features.filter((f) => f.group === group)) {
    const dir = record.directory.replace(root + '/', '');
    index +=
      '| ' +
      record.id +
      ' — ' +
      record.name.replaceAll('|', '\\|') +
      ' | [Product](' +
      dir +
      '/PRODUCT_SPECIFICATION.md) | [Technical](' +
      dir +
      '/TECHNICAL_SPECIFICATION.md) | [Gaps](' +
      dir +
      '/GAPS_AND_IMPROVEMENTS.md) |\n';
  }
  index += '\n';
}
for (const result of results)
  for (const doc of result.docs) fs.writeFileSync(doc.path, doc.content);
fs.writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(root + '/README.md', index.trimEnd() + '\n');
console.log(JSON.stringify({ reconciled: results.length, documents: results.length * 3 }));
