import type { Catalog } from '../catalog.js';
import type { GenerationPlan } from '../types.js';
import { availableScaffolds } from './scaffolds.js';
import { createGenerators } from './index.js';
import { projectManagementPlan } from './project-management.js';

interface Category {
  id: string;
  base: 'react' | 'node' | 'project-management';
  scope: string;
  remaining: string;
}

export function categoryTemplates(catalog: Catalog): Category[] {
  let files;
  try {
    files = catalog.template('saas-category-templates');
  } catch {
    return [];
  }
  if (files.length !== 1 || files[0].path !== 'Templates/manifest.json')
    throw Error('Invalid category manifest asset');
  const manifest = JSON.parse(files[0].content) as {
    schemaVersion: number;
    categories: Category[];
  };
  if (
    manifest.schemaVersion !== 1 ||
    !Array.isArray(manifest.categories) ||
    manifest.categories.length > 50 ||
    new Set(manifest.categories.map(({ id }) => id)).size !== manifest.categories.length
  )
    throw Error('Invalid category manifest');
  const available = new Set(availableScaffolds(catalog).map(({ id }) => id));
  for (const category of manifest.categories) {
    if (
      !/^[a-z][a-z0-9-]{0,63}$/.test(category.id) ||
      !['react', 'node', 'project-management'].includes(category.base) ||
      typeof category.scope !== 'string' ||
      typeof category.remaining !== 'string'
    )
      throw Error('Invalid category definition');
    catalog.expansionPlan(category.id);
  }
  return manifest.categories.filter(({ base }) => available.has(base));
}

export function categoryApplication(
  catalog: Catalog,
  name: string,
  id: string,
): GenerationPlan {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) || name.length > 64)
    throw Error('Invalid application name');
  const category = categoryTemplates(catalog).find((item) => item.id === id);
  if (!category) throw Error('Category template unavailable');
  const base =
    category.base === 'project-management'
      ? projectManagementPlan(catalog, name)
      : createGenerators(catalog).application(name, category.base);
  const path = 'docs/saas-category-plan.json';
  if (base.files.some((file) => file.path === path)) throw Error('Category path collision');
  return {
    ...base,
    files: [
      ...base.files,
      {
        path,
        content: JSON.stringify(
          { category, ...catalog.expansionPlan(id), productionReady: false },
          null,
          2,
        ),
      },
    ],
    notes: [
      ...base.notes,
      'Category composition uses the existing local reference; additional business functions are not generated.',
      'Remaining integration: ' + category.remaining,
    ],
  };
}
