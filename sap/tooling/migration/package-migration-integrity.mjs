/** Narrow, hash-pinned source adaptation for the greenfield SDK package consolidation. */
import { previousMiddlewareAdoptionBytes } from '../integrity/middleware-adoption-integrity.mjs';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const manifest = JSON.parse(read('sap/docs/source-package-migration.json'));
const pilots = JSON.parse(read('sap/docs/source-middleware-pilots.json'));
const invariant = (condition, message) => { if (!condition) throw Error(message); };
const hash = content => createHash('sha1').update('blob ' + content.length + '\0').update(content).digest('hex');
const oldNames = ['harbor', 'kingsman', 'miner'];
const uiModules = { 'ui-core': 'uikit/core', search: 'utils/search' };
const qualityModules = {
  'backend-quality': 'quality/backend',
  'frontend-quality': 'quality/frontend',
  'quality-core': 'quality/core',
  'quality-contracts': 'quality',
  'quality-browser-runtime': 'quality/browser',
  'quality-node-diagnostics': 'quality/node-diagnostics',
};
const canonical = value => JSON.stringify(value, (_, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
    : item);

export const packageMigrationRecords = manifest.records;
const bySource = new Map(packageMigrationRecords.map(row => [row.source, row]));
export const middlewarePilotRecords = pilots.records;
const pilotSources = new Map(middlewarePilotRecords.map(row => [row.source,row]));
const pilotDestinations = new Map(middlewarePilotRecords.map(row => [row.destination,row]));
const byDestination = new Map(packageMigrationRecords.filter(row => row.destination).map(row => [row.destination, row]));
invariant(manifest.schemaVersion === 1 && /^[0-9a-f]{40}$/.test(manifest.baseCommit), 'Invalid package migration manifest');
invariant(bySource.size === packageMigrationRecords.length, 'Duplicate package migration source');
invariant(byDestination.size === packageMigrationRecords.filter(row => row.destination).length, 'Duplicate package migration destination');

function archived(path) {
  return execFileSync('git', ['show', manifest.baseCommit + ':' + path], {
    cwd: fileURLToPath(root), maxBuffer: 10 * 1024 * 1024,
  });
}

// No new behavior is allowed: only the three old package specifiers may
// change, with formatting adjustments to long imports and workspace dependencies.
export function assertPackageImportRewrite(path, before, after) {
  if (path.endsWith('/scaffolds/manifest.json')) {
    const expected = JSON.parse(before.toString('utf8'));
    for (const profile of expected.profiles)
      profile.packages = [...new Set(profile.packages.map(name => oldNames.includes(name) ? 'sdk' : name))];
    invariant(canonical(expected) === canonical(JSON.parse(after.toString('utf8'))), 'Unrelated scaffold manifest change: ' + path);
    return;
  }
  if (path.endsWith('/package.json')) {
    const expected = JSON.parse(before.toString('utf8'));
    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const dependencies = expected[section];
      if (!dependencies) continue;
      for (const name of [...oldNames, ...Object.keys(qualityModules), ...Object.keys(uiModules)]) {
        const old = '@saplings/' + name;
        if (!(old in dependencies)) continue;
        const version = dependencies[old];
        invariant(version === 'workspace:*', 'Unexpected migrated dependency range: ' + path + ':' + old);
        delete dependencies[old];
        dependencies[oldNames.includes(name) ? '@saplings/sdk' : uiModules[name] ? '@saplings/' + uiModules[name].split('/')[0] : '@saplings/quality'] ??= version;
      }
    }
    invariant(canonical(expected) === canonical(JSON.parse(after.toString('utf8'))), 'Package migration changed unrelated manifest fields: ' + path);
    return;
  }
  let rewritten = before.toString('utf8')
    .replace(/@saplings\/(harbor|kingsman|miner)(?![\w-])/g, '@saplings/sdk/$1')
    .replace(/packages\/(harbor|kingsman|miner)\/(src|dist)\//g, 'packages/sdk/$2/$1/');
  rewritten = rewritten
    .replace(/@saplings\/quality-browser-runtime\/react\b/g, '@saplings/quality/react')
    .replace(/@saplings\/frontend-quality\/(?:browser|react|register)\b/g, match =>
      ({'browser':'@saplings/quality/browser','react':'@saplings/quality/react','register':'@saplings/quality/frontend'})[match.split('/').at(-1)])
    .replace(/@saplings\/(backend-quality|frontend-quality|quality-core|quality-contracts|quality-browser-runtime|quality-node-diagnostics)(?![\w-])/g,
      (_, name) => '@saplings/' + qualityModules[name])
    .replace(/packages\/backend-quality\/(assets|examples|docker|helm)\//g, 'packages/quality/$1/')
    .replace(/@saplings\/(ui-core|search)(?![\w-])/g, (_, name) => '@saplings/' + uiModules[name])
    .replace(/packages\/(ui-core|search)\/(src|dist)\//g, (_, name, dir) => { const [owner, module] = uiModules[name].split('/'); return 'packages/' + owner + '/' + dir + '/' + module + '/'; });
  // The consolidated root build already compiles the browser runtime.
  if (path.endsWith('/Dockerfile.web'))
    rewritten = rewritten.replace(' && pnpm exec tsc -p packages/quality-browser-runtime', '');
  // Prettier can wrap an import and introduce a trailing comma. Exact accepted
  // output remains pinned by adaptedSha; normalization only allows formatting.
  const normalized = text => text.replace(/,\s*}/g, '}').replace(/\s+/g, '');
  invariant(rewritten !== before.toString('utf8') && normalized(rewritten) === normalized(after.toString('utf8')), 'Package migration changed more than import specifiers: ' + path);
}

// Separate functional review from import-only migrations. Preserve both the archived
// original and the exact pre-pilot package rewrite; permit only the four reviewed
// MW05/MW07 starter source/mirror pairs. No generic behavior rewrite exception.
const allowedPilots = new Set([
  'src/deployment/providers/routes.ts',
  'test/cashfree.mjs',
  'src/http/request-policy.ts',
  'src/server.ts',
].map(path => 'platforms/podium/templates/starter/backend/' + path));
invariant(pilots.snapshotCommit === JSON.parse(read('sap/docs/source-baseline.json')).snapshotCommit, 'Middleware pilot snapshot must match SAP historical baseline');
invariant(pilots.schemaVersion === 1 && /^[0-9a-f]{40}$/.test(pilots.baselineCommit) && /^[0-9a-f]{40}$/.test(pilots.snapshotCommit), 'Invalid middleware pilot manifest');
invariant(pilotSources.size === middlewarePilotRecords.length && pilotDestinations.size === middlewarePilotRecords.length && pilotSources.size === allowedPilots.size, 'Duplicate or unexpected middleware pilot');
const archivedBlob = (revision,path) => execFileSync('git',['show',revision+':'+path], {cwd:fileURLToPath(root),maxBuffer:10*1024*1024});
const matches = (content,sha,size) => hash(content) === sha && content.length === size;
function verifyMiddlewarePilot(entry,beforeSha,afterSha) {
  invariant(entry.product === 'podium' && allowedPilots.has(entry.source) && entry.destination === entry.source.replace('platforms/podium/','sap/'), 'Unexpected middleware pilot path: '+entry.source);
  invariant((beforeSha===entry.priorSha || beforeSha===entry.originalSha) && afterSha===entry.adaptedSha, 'Middleware pilot source hash mismatch: '+entry.source);
  const original = archivedBlob(pilots.snapshotCommit,entry.source.replace('platforms/podium/','sap/reference/podium/'));
  const prior = archivedBlob(pilots.baselineCommit,entry.source);
  const priorMirror = archivedBlob(pilots.baselineCommit,entry.destination);
  invariant(matches(original,entry.originalSha,entry.originalSize), 'Middleware pilot archived source mismatch: '+entry.source);
  invariant(matches(prior,entry.priorSha,entry.priorSize) && prior.equals(priorMirror), 'Middleware pilot prior source/mirror mismatch: '+entry.source);
  const migration = bySource.get(entry.source);
  if (migration) {
    invariant(migration.originalSha===entry.originalSha && migration.originalSize===entry.originalSize && migration.adaptedSha===entry.priorSha && migration.adaptedSize===entry.priorSize, 'Middleware pilot must preserve earlier package migration: '+entry.source);
    invariant(archived(entry.source).equals(original), 'Earlier package migration original mismatch: '+entry.source);
    assertPackageImportRewrite(entry.source,original,prior);
  } else {
    invariant(original.equals(prior), 'Unexpected unrecorded middleware pilot precursor: '+entry.source);
  }
  const current=read(entry.source);
  invariant(matches(current,entry.adaptedSha,entry.adaptedSize) && current.equals(read(entry.destination)), 'Middleware pilot current source/mirror mismatch: '+entry.source);
  return true;
}

export function verifyPackageMigrationSource(path, beforeSha, afterSha) {
  const pilot = pilotSources.get(path);
  if (pilot) return verifyMiddlewarePilot(pilot,beforeSha,afterSha);
  const entry = bySource.get(path);
  if (!entry) return false;
  invariant(entry.product === 'podium' && path.startsWith('platforms/podium/'), 'Unexpected migration product: ' + path);
  invariant((beforeSha === entry.originalSha || (entry.priorAdaptedSha && beforeSha === entry.priorAdaptedSha)) && afterSha === entry.adaptedSha, 'Package migration source hash mismatch: ' + path);
  // Overlapping reviewed files were already adapted on main. Pin and verify that exact intermediate tree.
  if (entry.priorAdaptedSha) {
    invariant(/^[0-9a-f]{40}$/.test(manifest.priorCommit), 'Missing prior migration commit');
    const prior = execFileSync('git', ['show', manifest.priorCommit + ':' + path], { cwd: fileURLToPath(root), maxBuffer: 10 * 1024 * 1024 });
    invariant(hash(prior) === entry.priorAdaptedSha && prior.length === entry.priorAdaptedSize, 'Prior migration source mismatch: ' + path);
  }
  const original = archived(path), adapted = previousMiddlewareAdoptionBytes(path,entry.adaptedSha) ?? read(path);
  invariant(hash(original) === entry.originalSha && original.length === entry.originalSize, 'Package migration original missing: ' + path);
  invariant(hash(adapted) === entry.adaptedSha && adapted.length === entry.adaptedSize, 'Package migration adapted source mismatch: ' + path);
  assertPackageImportRewrite(path, original, adapted);
  return true;
}

export function verifyPackageMigrationDestination(product, row, content) {
  const pilot = pilotDestinations.get(row.destination);
  if (pilot) {
    invariant(product===pilot.product && row.source===pilot.source && row.state==='template-payload' && row.sha===pilot.originalSha && row.size===pilot.originalSize, 'Middleware pilot source inventory mismatch: '+row.destination);
    invariant(matches(content,pilot.adaptedSha,pilot.adaptedSize), 'Middleware pilot destination hash mismatch: '+row.destination);
    return verifyMiddlewarePilot(pilot,pilot.originalSha,pilot.adaptedSha);
  }
  const entry = byDestination.get(row.destination);
  if (!entry) return false;
  invariant(entry.product === product && entry.source === row.source && entry.originalSha === row.sha && entry.originalSize === row.size, 'Package migration source inventory mismatch: ' + row.destination);
  const original = archived(row.destination);
  invariant(hash(original) === row.sha && original.length === row.size, 'Package migration original mirror missing: ' + row.destination);
  invariant(hash(content) === entry.adaptedSha && content.length === entry.adaptedSize, 'Package migration mirror hash mismatch: ' + row.destination);
  invariant(read(row.source).equals(content), 'Package migration mirror differs from product: ' + row.destination);
  verifyPackageMigrationSource(row.source, entry.originalSha, entry.adaptedSha);
  return true;
}
