import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { identifier, schema, text } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function backendTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  const nameSchema = schema({ name: text(64) }, ['name']);
  return [
    {
      name: 'generate_module',
      description: 'Preview an authorization-first TypeScript business module skeleton.',
      inputSchema: nameSchema,
      run: (args) => generators.module(identifier(args)),
    },
    {
      name: 'generate_api',
      description: 'Preview a typed Saplings client endpoint contract.',
      inputSchema: nameSchema,
      run: (args) => generators.api(identifier(args)),
    },
    {
      name: 'configure_billing',
      description: 'Discover actual billing capability contracts and provider requirements.',
      inputSchema: schema(),
      run: () => ({
        features: catalog.search('billing', 100),
        guide: catalog.get('@saplings/sdk').readme,
        notes: [
          'Configure the application billing provider and test idempotency and webhook verification.',
        ],
      }),
    },
  ];
}
