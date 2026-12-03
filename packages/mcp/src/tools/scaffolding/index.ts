import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { enumeration, identifier, schema, string, text } from '../../validation/index.js';
import { projectManagementPlan } from '../../generators/project-management.js';
import { availableScaffolds } from '../../generators/scaffolds.js';
import { categoryTemplates, categoryApplication } from '../../generators/category-templates.js';
import {
  availableReferenceBundles,
  referenceBundleIds,
  withReferenceBundles,
} from '../../generators/reference-bundles.js';
import type { ToolDefinition } from '../../types.js';

export function scaffoldingTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const create = (name: string, profile: string, references?: unknown) => {
    if (!availableScaffolds(catalog).some((entry) => entry.id === profile))
      throw new Error('Scaffold unavailable');
    const plan =
      profile === 'project-management'
        ? projectManagementPlan(catalog, name)
        : generators.application(name, profile);
    return withReferenceBundles(catalog, plan, references);
  };
  return [
    {
      name: 'list_category_templates',
      description: 'List source-backed category monorepo starters and remaining production work.',
      inputSchema: schema(),
      run: () => categoryTemplates(catalog),
    },
    {
      name: 'create_category_application',
      description:
        'Preview a runnable category-specific pnpm monorepo and capability plan. No writes.',
      inputSchema: schema(
        { name: text(64), category: text(64), foundation: enumeration('starter', 'local') },
        ['name', 'category'],
      ),
      run: (args) =>
        categoryApplication(
          catalog,
          identifier(args),
          string(args, 'category', 64),
          args.foundation as 'starter' | 'local' | undefined,
        ),
    },
    {
      name: 'list_scaffolds',
      description:
        'Discover available starter profiles and their exact-version package requirements.',
      inputSchema: schema(),
      run: () =>
        availableScaffolds(catalog).map((profile) => ({
          ...profile,
          references: availableReferenceBundles(catalog),
        })),
    },
    {
      name: 'create_application',
      description:
        'Preview a canonical React, Node or project management starter with optional reference bundles. No writes.',
      inputSchema: schema(
        {
          name: text(64),
          profile: enumeration('react', 'node', 'project-management'),
          references: {
            type: 'array',
            items: enumeration(...referenceBundleIds),
            maxItems: referenceBundleIds.length,
            uniqueItems: true,
          },
        },
        ['name', 'profile'],
      ),
      run: (args) => create(identifier(args), string(args, 'profile'), args.references),
    },
    {
      name: 'scaffold_project_management',
      description: 'Compatibility alias for create_application with profile project-management.',
      inputSchema: schema({ name: text(48) }, ['name']),
      run: (args) => create(identifier(args), 'project-management'),
    },
  ];
}
