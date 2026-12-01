import type { Catalog } from '../../catalog.js';
import { createGenerators } from '../../generators/index.js';
import { enumeration, identifier, schema, string, text } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function scaffoldingTools(catalog: Catalog): ToolDefinition[] {
  const generators = createGenerators(catalog);
  return [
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
