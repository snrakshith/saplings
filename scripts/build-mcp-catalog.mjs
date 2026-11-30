import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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
    declarations: (() => {
      const path = join(directory, manifest.types ?? 'dist/index.d.ts');
      return existsSync(path) ? readFileSync(path, 'utf8').slice(0, 48000) : null;
    })(),
  });
}
const groups = {
  kingsman: ['examples/platform/RealmConfig-full.json'],
  harbor: ['examples/platform/GatewayConfig.json'],
  helm: [
    'infra/helm/sapling-quality/Chart.yaml',
    'infra/helm/sapling-quality/values.yaml',
    'infra/helm/sapling-quality/templates/runner.yaml',
  ],
  kubernetes: ['deploy/kubernetes/api.example.yaml'],
  quality: ['examples/configs/fullstack-quality-profile.ts'],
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
writeFileSync('packages/mcp/dist/catalog.json', JSON.stringify({ packages, templates }) + '\n');
