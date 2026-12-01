import type { Catalog } from '../catalog.js';
import type { GeneratedFile, GenerationPlan } from '../types.js';

const groups = {
  observability: ['observability'],
  quality: ['quality'],
  platform: ['kingsman', 'harbor'],
  aws: ['aws'],
  kubernetes: ['kubernetes'],
  helm: ['helm'],
} as const;

export const referenceBundleIds = Object.keys(groups);
type Bundle = keyof typeof groups;

function bundleFiles(catalog: Catalog, bundle: Bundle): GeneratedFile[] {
  return groups[bundle].flatMap((group) => {
    const files = catalog.template(group);
    if (!files.length) throw new Error('Reference bundle unavailable');
    return files;
  });
}

export function availableReferenceBundles(catalog: Catalog) {
  return referenceBundleIds.filter((id) => {
    try {
      return bundleFiles(catalog, id as Bundle).length > 0;
    } catch {
      return false;
    }
  });
}

/** Compose allowlisted, read-only reference assets into the same generation plan. */
export function withReferenceBundles(
  catalog: Catalog,
  plan: GenerationPlan,
  selected: unknown,
): GenerationPlan {
  if (selected === undefined) return plan;
  if (
    !Array.isArray(selected) ||
    selected.length > referenceBundleIds.length ||
    new Set(selected).size !== selected.length ||
    selected.some((id) => typeof id !== 'string' || !referenceBundleIds.includes(id))
  )
    throw new Error('Invalid reference bundles');
  const available = availableReferenceBundles(catalog);
  if (selected.some((id) => !available.includes(id)))
    throw new Error('Reference bundle unavailable');
  const files = [...plan.files];
  const paths = new Set(files.map(({ path }) => path));
  // Canonical order independent of caller order, with collision rejection.
  for (const id of referenceBundleIds.filter((id) => selected.includes(id))) {
    for (const file of bundleFiles(catalog, id as Bundle)) {
      if (paths.has(file.path)) throw new Error('Reference path collision');
      paths.add(file.path);
      files.push(file);
    }
  }
  return {
    ...plan,
    files,
    notes: [
      ...plan.notes,
      'Selected reference assets are checked-in previews. Adapt targets, dependencies, secrets and provider policies; no commands or resources are executed.',
    ],
  };
}
