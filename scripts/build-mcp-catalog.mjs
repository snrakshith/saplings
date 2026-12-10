import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { referenceTemplates } from './reference-templates.mjs';

function declarationSnapshot(directory) {
  const root = join(directory, 'dist');
  const paths = [];
  function walk(path) {
    if (!existsSync(path)) return;
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile() && /\.d\.(ts|mts|cts)$/.test(entry.name)) paths.push(child);
    }
  }
  walk(root);
  paths.sort();
  let bytes = 0;
  let incomplete = false;
  const files = [];
  for (const path of paths) {
    const content = readFileSync(path, 'utf8');
    const size = Buffer.byteLength(content);
    if (files.length >= 256 || size > 128 * 1024 || bytes + size > 2 * 1024 * 1024) {
      incomplete = true;
      continue;
    }
    bytes += size;
    files.push({ path: relative(directory, path).split(sep).join('/'), content });
  }
  return { files, incomplete: incomplete || paths.length === 0 };
}

// Only record a checkout commit for a clean source tree. Exported/dirty sources remain unknown.
let sourceCommit = null;
try {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
    timeout: 3000,
  }).trim();
  const status = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
    encoding: 'utf8',
    timeout: 3000,
  });
  if (!status.trim() && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head)) sourceCommit = head;
} catch {
  /* no Git checkout: never invent a source commit */
}
const packages = [];
const packageDirectories = [
  ...readdirSync('packages').map((name) => join('packages', name)),
].sort();
for (const directory of packageDirectories) {
  if (!existsSync(join(directory, 'package.json'))) continue;
  const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
  if (manifest.private) continue;
  const readme = readFileSync(join(directory, 'README.md'), 'utf8');
  packages.push({
    name: manifest.name,
    version: manifest.version,
    description: manifest.description ?? readme.split('\n\n')[1] ?? '',
    exports: Object.keys(manifest.exports ?? { '.': manifest.main }),
    dependencies: manifest.dependencies ?? {},
    readme: readme.slice(0, 24000),
    declarationSnapshot: declarationSnapshot(directory),
    declarations: (() => {
      const path = join(directory, manifest.types ?? 'dist/index.d.ts');
      return existsSync(path) ? readFileSync(path, 'utf8').slice(0, 48000) : null;
    })(),
  });
}
const scaffoldManifest = JSON.parse(
  readFileSync('templates/starter/scaffolds/manifest.json', 'utf8'),
);
const profileIds = scaffoldManifest.profiles.map(({ id }) => id);
if (
  new Set(profileIds).size !== profileIds.length ||
  profileIds.some((id) => !/^[a-z][a-z0-9-]*$/.test(id))
)
  throw Error('Invalid scaffold profile IDs');
for (const profile of scaffoldManifest.profiles) {
  if (
    !profile.sources.includes(profile.id) ||
    profile.sources.some((id) => !profileIds.includes(id)) ||
    profile.packages.some((name) => !packages.some((pkg) => pkg.name === '@saplings/' + (['client', 'forms', 'hooks', 'i18n', 'react', 'remote-config', 'state', 'storage', 'support', 'utils', 'validations'].includes(name) ? 'uikit' : name))) ||
    !profile.files.length ||
    new Set(profile.files).size !== profile.files.length ||
    profile.files.some((path) =>
      path.split('/').some((part) => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)),
    )
  )
    throw Error('Invalid scaffold profile: ' + profile.id);
}
const scaffoldGroups = Object.fromEntries(
  scaffoldManifest.profiles.map(({ id, files }) => [
    'scaffold-' + id,
    files.map((file) => 'starter/scaffolds/' + id + '/' + file),
  ]),
);
const templates = {
  ...Object.fromEntries(
    Object.entries(scaffoldGroups).map(([name, paths]) => [
      name,
      paths.map((path) => {
        const content = readFileSync('templates/' + path, 'utf8');
        if (Buffer.byteLength(content) > 65536) throw Error('MCP template too large: ' + path);
        return { path, content };
      }),
    ]),
  ),
  ...referenceTemplates('.'),
};
const adapters = JSON.parse(readFileSync('packages/adapters/expansion-catalog.json', 'utf8'));
if (new Set(adapters.map((item) => item.id)).size !== adapters.length)
  throw Error('Duplicate adapter ID');
for (const item of adapters) {
  if (item.status === 'planned') {
    if (item.package || item.entry) throw Error('Planned adapter advertises an import');
    continue;
  }
  const owner = packages.find((pkg) => pkg.name === item.package);
  if (!item.setup || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(item.setup.symbol))
    throw Error('Adapter setup unavailable: ' + item.id);
  if (!owner || !owner.exports.includes(item.entry))
    throw Error('Adapter entry unavailable: ' + item.id);
}
writeFileSync(
  'packages/mcp/dist/catalog.json',
  JSON.stringify({
    packages,
    templates,
    scaffolds: scaffoldManifest.profiles,
    adapters,
    sourceCommit,
  }) + '\n',
);
