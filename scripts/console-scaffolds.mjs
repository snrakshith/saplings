import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { referenceTemplates } from './reference-templates.mjs';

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
  const scaffolds = read('platforms/podium/templates/starter/scaffolds/manifest.json').profiles;
  const templates = Object.fromEntries(
    scaffolds.map((profile) => {
      if (!/^[a-z][a-z0-9-]*$/.test(profile.id)) throw new Error('Invalid scaffold profile');
      return [
        'scaffold-' + profile.id,
        profile.files.map((file) => {
          if (file.split('/').some((part) => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part)))
            throw new Error('Invalid scaffold file');
          const path = 'starter/scaffolds/' + profile.id + '/' + file;
          const content = readFileSync(join(root, 'platforms/podium/templates', path), 'utf8');
          if (Buffer.byteLength(content) > 65536) throw new Error('Scaffold asset exceeds limit');
          return { path, content };
        }),
      ];
    }),
  );
  return { packages, templates: { ...templates, ...referenceTemplates(root) }, scaffolds };
}
