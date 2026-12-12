import fs from 'node:fs';
import { buildSaasHandbook, featureDocumentCount, saasDocument } from './saas-handbook.mjs';
const m = JSON.parse(fs.readFileSync('docs/features/manifest.json', 'utf8'));
const ids = new Set();
const groupCounts = {};
const recordIds = new Set();
const pendingReconciliation = [];
const expectedFiles = new Set();
const files = [
  'PRODUCT_SPECIFICATION.md',
  'TECHNICAL_SPECIFICATION.md',
  'GAPS_AND_IMPROVEMENTS.md',
];
for (const f of m.features) {
  if (ids.has(f.directory)) throw Error('Duplicate directory ' + f.directory);
  ids.add(f.directory);
  if (f.directory !== `docs/features/${f.group}/${f.id}` || recordIds.has(f.group + '/' + f.id))
    throw Error('Invalid dossier identity ' + f.id);
  recordIds.add(f.group + '/' + f.id);
  groupCounts[f.group] = (groupCounts[f.group] ?? 0) + 1;
  if (typeof f.acceptance !== 'string' || !f.acceptance.trim())
    throw Error('Missing acceptance ' + f.id);
  if (f.sourceReconciliation) pendingReconciliation.push(f.id);
  if (f.declarationSnapshot) {
    const snap = f.declarationSnapshot;
    if (!f.source.some((source) => source.replace(/:\d+$/, '') === snap.path))
      throw Error('Snapshot path mismatch ' + f.id);
    const source = fs.readFileSync(snap.path, 'utf8');
    if (snap.kind === 'declaration') {
      const line = source.split('\n')[snap.line - 1]?.trim();
      if (line !== snap.declaration || !line.includes(snap.symbol))
        throw Error('Stale declaration snapshot ' + f.id);
    } else if (snap.kind === 'exports') {
      const manifest = JSON.parse(source);
      if (
        manifest.dependencies?.zod !== snap.dependency ||
        snap.exports.some((key) => !manifest.exports?.[key])
      )
        throw Error('Stale compatibility exports ' + f.id);
    } else throw Error('Unknown snapshot kind ' + f.id);
  }
  if (f.group === 'saas') {
    if (f.document !== `${saasDocument}#${f.id.toLowerCase()}`)
      throw Error('Invalid SaaS document anchor ' + f.id);
  } else
    for (const name of files) {
      const file = f.directory + '/' + name;
      expectedFiles.add(file);
      const s = fs.readFileSync(file, 'utf8');
      if (!s.includes(f.id) || !s.includes(m.version) || s.length < 800)
        throw Error('Invalid dossier: ' + file);
    }
  for (const p of f.source) {
    if (!fs.existsSync(p.replace(/:\d+$/, ''))) throw Error('Missing source ' + p);
  }
}
for (const [group, count] of Object.entries({
  saas: 182,
  scanner: 41,
  quality: 32,
  defender: 27,
  packages: fs
    .readdirSync('packages')
    .filter((name) => fs.existsSync(`packages/${name}/package.json`)).length,
}))
  if (m.counts[group] !== count) throw Error('Count mismatch ' + group);
if (m.total !== ids.size || m.documents !== featureDocumentCount(ids.size, groupCounts.saas))
  throw Error('Total mismatch');
for (const group of new Set([...Object.keys(groupCounts), ...Object.keys(m.counts)])) {
  if (groupCounts[group] !== m.counts[group]) throw Error('Manifest group count mismatch ' + group);
}
const currentPackages = fs
  .readdirSync('packages')
  .filter((name) => fs.existsSync(`packages/${name}/package.json`))
  .sort()
  .map((name) => {
    const source = `packages/${name}`;
    const manifest = JSON.parse(fs.readFileSync(`${source}/package.json`, 'utf8'));
    return {
      package: manifest.name,
      version: manifest.version,
      dependencies: manifest.dependencies ?? {},
      peerDependencies: manifest.peerDependencies ?? {},
      source,
    };
  });
const inventory = JSON.parse(
  fs.readFileSync('docs/technical-specifications/package-inventory.json', 'utf8'),
);
if (JSON.stringify(inventory) !== JSON.stringify(currentPackages))
  throw Error('Stale package inventory: run pnpm run docs:features');
const declared = m.features
  .filter((f) => f.group === 'packages')
  .map((f) => f.source[0])
  .sort();
const current = currentPackages.map((p) => p.source + '/package.json').sort();
if (JSON.stringify(declared) !== JSON.stringify(current))
  throw Error('Package dossier identity mismatch');
function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = directory + '/' + entry.name;
    if (entry.isDirectory()) visit(file);
    else if (files.includes(entry.name) && !expectedFiles.has(file))
      throw Error('Unindexed generated dossier ' + file);
  }
}
visit('docs/features');
const saasFiles = fs.readdirSync('docs/features/saas', { withFileTypes: true });
if (saasFiles.length !== 1 || !saasFiles[0].isFile() || saasFiles[0].name !== 'README.md')
  throw Error('SaaS directory must contain only the consolidated handbook');
if (fs.readFileSync(saasDocument, 'utf8').trimEnd() !== buildSaasHandbook(m).trimEnd())
  throw Error('Stale SaaS handbook: run pnpm run docs:features');
if (pendingReconciliation.length)
  throw Error(
    `Regenerate ${pendingReconciliation.length} source-reconciled dossiers with pnpm run docs:features; declaration-level content is not yet verified`,
  );
for (const f of m.features) {
  if (f.group === 'saas') continue;
  const technical = fs.readFileSync(f.directory + '/TECHNICAL_SPECIFICATION.md', 'utf8');
  const sourceSection = technical.split('## Source of truth\n')[1]?.split('\n## ')[0] ?? '';
  for (const source of f.source)
    if (!sourceSection.includes('`' + source + '`'))
      throw Error('Technical dossier source mismatch: ' + f.id + ': ' + source);
}
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
if (m.version !== version) throw Error('Version mismatch');
console.log(
  JSON.stringify(
    {
      version,
      dossiers: m.total,
      documents: m.documents,
      counts: m.counts,
      status:
        'consolidated SaaS handbook, remaining triplets and source references present; not functional certification',
    },
    null,
    2,
  ),
);
