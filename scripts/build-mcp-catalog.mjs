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
  });
}
writeFileSync('packages/mcp/dist/catalog.json', JSON.stringify({ packages }) + '\n');
