import type { Catalog } from '../catalog.js';
import type { GeneratedFile, ScaffoldProfile } from '../types.js';

export function availableScaffolds(catalog: Catalog) {
  const entries = new Map(catalog.list().map((entry) => [entry.name, entry.version]));
  const definitions = catalog.scaffolds();
  return definitions
    .filter(
      (profile) =>
        profile.packages.every((name) => entries.has('@saplings/' + name)) &&
        profile.sources.every((source) => {
          const definition = definitions.find((entry) => entry.id === source);
          if (!definition) return false;
          try {
            const files = catalog.template('scaffold-' + source);
            return (
              files.length === definition.files.length &&
              definition.files.every((path) =>
                files.some((file) => file.path === 'starter/scaffolds/' + source + '/' + path),
              )
            );
          } catch {
            return false;
          }
        }),
    )
    .map(({ id, description, packages }) => ({
      id,
      description,
      packages: packages.map((name) => ({
        name: '@saplings/' + name,
        version: entries.get('@saplings/' + name)!,
      })),
      source: 'starter/scaffolds/' + id,
      previewOnly: true,
    }));
}

export function scaffoldFiles(catalog: Catalog, profile: string, name: string): GeneratedFile[] {
  const definition: ScaffoldProfile | undefined = catalog.scaffolds().find((p) => p.id === profile);
  if (!definition || !availableScaffolds(catalog).some((entry) => entry.id === profile))
    throw new Error('Scaffold unavailable');
  const prefix = 'starter/scaffolds/' + profile + '/';
  const files = catalog.template('scaffold-' + profile);
  if (files.length !== definition.files.length) throw new Error('Incomplete scaffold');
  return definition.files.map((path) => {
    const file = files.find((entry) => entry.path === prefix + path);
    if (!file) throw new Error('Missing scaffold asset');
    return { path, content: file.content.replaceAll('__SAPLINGS_APP_NAME__', name) };
  });
}
