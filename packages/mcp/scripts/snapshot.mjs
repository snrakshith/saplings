import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const records = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
  .flatMap(({ name }) => {
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(new URL(name + '/package.json', root), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
    if (!manifest.name?.startsWith('@saplings/')) return [];
    return [
      {
        name: manifest.name,
        version: manifest.version,
        exports: manifest.exports ?? {},
        types: manifest.types ?? null,
        dependencies: manifest.dependencies ?? {},
        documentation: 'https://saplings.mintlify.app/packages/' + name,
        repositoryPath: 'packages/' + name,
      },
    ];
  })
  .sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(new URL('../dist/catalog.json', import.meta.url), JSON.stringify(records));
