import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { identifier, schema, text } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function testingTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const nameSchema = schema({ name: text(64) }, ['name']);
  return [
    {
      name: 'generate_unit_tests',
      description: 'Preview a Vitest HTTP fixture test.',
      inputSchema: nameSchema,
      run: (args) => generators.tests(identifier(args), 'unit'),
    },
    {
      name: 'generate_e2e_tests',
      description: 'Preview a Playwright health endpoint test.',
      inputSchema: nameSchema,
      run: (args) => generators.tests(identifier(args), 'e2e'),
    },
  ];
}
