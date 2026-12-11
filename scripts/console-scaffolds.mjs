import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { referenceTemplates } from './reference-templates.mjs';
import { readScaffoldManifest, readScaffoldAssets } from './scaffold-assets.mjs';

/** Public build inputs for the same MCP generators. No declarations or runtime configuration. */
export function consoleScaffoldSnapshot(root) {
  const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const packages = ['packages', 'packages/uikit']
    .flatMap((base) =>
      readdirSync(join(root, base), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map(({ name }) => base + '/' + name),
    )
    .flatMap((directory) => {
      let manifest;
      try {
        manifest = read(directory + '/package.json');
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
      if (manifest.private) return [];
      return [
        {
          name: manifest.name,
          version: manifest.version,
          description: manifest.description ?? '',
          exports: Object.keys(manifest.exports ?? { '.': manifest.main }),
          dependencies: manifest.dependencies ?? {},
          readme: '',
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const scaffolds = readScaffoldManifest(root).profiles;
  const templates = readScaffoldAssets(root, scaffolds);
  return { packages, templates: { ...templates, ...referenceTemplates(root) }, scaffolds };
}
