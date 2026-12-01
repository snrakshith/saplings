import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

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

const packages = [];
for (const name of readdirSync('packages').sort()) {
  const directory = join('packages', name);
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
const scaffoldManifest = JSON.parse(readFileSync('starter/scaffolds/manifest.json', 'utf8'));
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
    profile.packages.some((name) => !packages.some((pkg) => pkg.name === '@saplings/' + name)) ||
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
const groups = {
  ...scaffoldGroups,
  kingsman: ['starter/examples/platform/RealmConfig-full.json'],
  harbor: ['starter/examples/platform/GatewayConfig.json'],
  helm: [
    'infra/helm/sapling-quality/Chart.yaml',
    'infra/helm/sapling-quality/values.yaml',
    'infra/helm/sapling-quality/templates/runner.yaml',
  ],
  kubernetes: ['deploy/kubernetes/api.example.yaml'],
  quality: [
    'starter/examples/configs/fullstack-quality-profile.ts',
    'starter/examples/configs/openapi.yaml',
    'infra/kubernetes/chaos-pod.yaml',
  ],
  observability: [
    'starter/examples/observability/README.md',
    'starter/examples/observability/compose.yaml',
    'starter/examples/observability/grafana/dashboard.json',
    'starter/examples/observability/grafana/provider.yaml',
    'starter/examples/observability/prometheus/alerts.yaml',
    'starter/examples/observability/prometheus/prometheus.yaml',
    'starter/examples/observability/slos.md',
  ],
  aws: readdirSync('infra/opentofu/aws')
    .filter((name) => name.endsWith('.tf') || name === 'README.md')
    .sort()
    .map((name) => 'infra/opentofu/aws/' + name),
};
const templates = Object.fromEntries(
  Object.entries(groups).map(([name, paths]) => [
    name,
    paths.map((path) => {
      const content = readFileSync(path, 'utf8');
      if (Buffer.byteLength(content) > 65536) throw Error('MCP template too large: ' + path);
      return { path, content };
    }),
  ]),
);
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
  JSON.stringify({ packages, templates, scaffolds: scaffoldManifest.profiles, adapters }) + '\n',
);
