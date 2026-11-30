import { readFileSync } from 'node:fs';
import { saasFeatures } from '@saplings/catalog';
import { z } from 'zod/v4';

const packageSchema = z.object({
  name: z.string().startsWith('@saplings/'),
  version: z.string().min(1),
  exports: z.record(z.string(), z.unknown()),
  types: z.string().nullable(),
  dependencies: z.record(z.string(), z.string()),
  documentation: z.string(),
  repositoryPath: z.string(),
});
export type PackageContract = z.infer<typeof packageSchema>;

export function loadPackages(): PackageContract[] {
  return z
    .array(packageSchema)
    .parse(JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8')));
}

export function searchCapabilities(query: string, limit = 20) {
  const terms = z.string().trim().min(1).max(200).parse(query).toLowerCase().split(/\s+/);
  const size = z.number().int().min(1).max(50).parse(limit);
  return saasFeatures
    .filter((feature) => {
      const text = [feature.id, feature.name, feature.module, feature.category, feature.operations]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => text.includes(term));
    })
    .slice(0, size);
}

export function getPackageContract(packages: PackageContract[], name: string, version: string) {
  return packages.find((item) => item.name === name && item.version === version);
}
