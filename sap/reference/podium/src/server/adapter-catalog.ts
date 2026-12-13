import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

/** Read the installed package's canonical catalog, not an operator-supplied path or version. */
export function installedAdapterCatalog() {
  const root = resolve(dirname(createRequire(import.meta.url).resolve('@saplings/adapters')), '..');
  const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const catalog: unknown = JSON.parse(
    readFileSync(resolve(root, 'expansion-catalog.json'), 'utf8'),
  );
  if (
    manifest.name !== '@saplings/adapters' ||
    typeof manifest.version !== 'string' ||
    !manifest.exports ||
    !Array.isArray(catalog)
  )
    throw Error('Invalid installed adapter catalog.');
  for (const item of catalog) {
    if (
      item?.package === manifest.name &&
      item.status === 'implemented' &&
      (typeof item.entry !== 'string' || !Object.hasOwn(manifest.exports, item.entry))
    )
      throw Error('Adapter catalog entry is not an installed export.');
  }
  return { catalog, version: manifest.version as string };
}
