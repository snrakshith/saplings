import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { enumeration, identifier, schema, string, text } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function frontendTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const nameSchema = schema({ name: text(64) }, ['name']);
  return [
    {
      name: 'generate_component',
      description: 'Preview a reusable grid or chart component.',
      inputSchema: schema({ name: text(64), kind: enumeration('grid', 'chart') }, ['name', 'kind']),
      run: (args) => generators.component(identifier(args), string(args, 'kind')),
    },
    {
      name: 'generate_data_grid',
      description: 'Preview a reusable React data grid using the published API.',
      inputSchema: nameSchema,
      run: (args) => generators.component(identifier(args), 'grid'),
    },
    {
      name: 'generate_dashboard',
      description: 'Preview a React chart component using the published API.',
      inputSchema: nameSchema,
      run: (args) => generators.component(identifier(args), 'chart'),
    },
  ];
}
