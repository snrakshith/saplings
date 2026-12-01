import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { enumeration, identifier, schema, string, text } from '../../validation/index.js';
import { projectManagementPlan } from '../../generators/project-management.js';
import type { ToolDefinition } from '../../types.js';

export function scaffoldingTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  return [
    {
      name: 'scaffold_project_management',
      description:
        'Preview a multi-tenant project management reference scaffold and integration evidence.',
      inputSchema: schema({ name: text(48) }, ['name']),
      run: (args) => projectManagementPlan(catalog, identifier(args)),
    },
    {
      name: 'create_application',
      description:
        'Return a preview of a minimal React dashboard or Node HTTP application. No writes.',
      inputSchema: schema({ name: text(64), profile: enumeration('react', 'node') }, [
        'name',
        'profile',
      ]),
      run: (args) => generators.application(identifier(args), string(args, 'profile')),
    },
  ];
}
