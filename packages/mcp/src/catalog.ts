import { readFileSync } from 'node:fs';
import {
  saasFeatures,
  securityScanners,
  coverageSummary,
  expansionCandidates,
  planExpansionProfile,
} from '@saplings/catalog';
import type { PackageSnapshot } from './types.js';

export function loadSnapshot(): PackageSnapshot {
  return JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));
}

export function createCatalog(snapshot: PackageSnapshot) {
  const entries = new Map(snapshot.packages.map((entry) => [entry.name, entry]));
  return {
    list() {
      return [...entries.values()].map(
        ({
          readme: _readme,
          moduleGuides: _guides,
          declarations: _declarations,
          declarationSnapshot: _files,
          ...entry
        }) => entry,
      );
    },
    get(name: string) {
      const entry = entries.get(name);
      if (!entry) throw new Error('Unknown package');
      return entry;
    },
    moduleGuide(name: string) {
      const guides = entries.get('@saplings/sdk')?.moduleGuides;
      if (!guides || !Object.hasOwn(guides, name)) throw new Error('Unknown SDK module guide');
      return guides[name];
    },
    search(query: string, limit: number) {
      const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
      return saasFeatures
        .filter((feature) => {
          const text = JSON.stringify(feature).toLowerCase();
          return terms.every((term) => text.includes(term));
        })
        .slice(0, limit);
    },
    feature(id: string) {
      const feature = saasFeatures.find((item) => item.id === id);
      if (!feature) throw new Error('Unknown feature');
      return feature;
    },
    scaffolds: () => snapshot.scaffolds ?? [],
    adapters: () =>
      (snapshot.adapters ?? []).filter((item) => {
        if (item.status === 'planned') return true;
        const pkg = item.package && entries.get(item.package);
        return Boolean(pkg && item.entry && pkg.exports.includes(item.entry));
      }),
    template(name: string) {
      if (!snapshot.templates || !Object.hasOwn(snapshot.templates, name))
        throw new Error('Unknown template');
      return snapshot.templates[name];
    },
    expansion: () => expansionCandidates,
    expansionPlan: (id: string) => planExpansionProfile(id),
    scanners: () => securityScanners,
    summary: () => coverageSummary(),
  };
}

export type Catalog = ReturnType<typeof createCatalog>;
