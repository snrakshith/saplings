import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { enumeration, identifier, schema, string, text } from '../../validation/index.js';
import { projectManagementPlan } from '../../generators/project-management.js';
import { availableScaffolds } from '../../generators/scaffolds.js';
import type { ToolDefinition } from '../../types.js';

export function scaffoldingTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const create = (name: string, profile: string) => {
    if (!availableScaffolds(catalog).some((entry) => entry.id === profile))
      throw new Error('Scaffold unavailable');
    return profile === 'project-management'
      ? projectManagementPlan(catalog, name)
      : generators.application(name, profile);
  };
  return [
    {
      name: 'list_scaffolds',
      description:
        'Discover available starter profiles and their exact-version package requirements.',
      inputSchema: schema(),
      run: () => availableScaffolds(catalog),
    },
    {
      name: 'create_application',
      description: 'Preview a canonical React, Node or project management starter. No writes.',
      inputSchema: schema(
        { name: text(64), profile: enumeration('react', 'node', 'project-management') },
        ['name', 'profile'],
      ),
      run: (args) => create(identifier(args), string(args, 'profile')),
    },
    {
      name: 'scaffold_project_management',
      description: 'Compatibility alias for create_application with profile project-management.',
      inputSchema: schema({ name: text(48) }, ['name']),
      run: (args) => create(identifier(args), 'project-management'),
    },
  ];
}
