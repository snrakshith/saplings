import type { Catalog } from '../../catalog.js';
import { schema } from '../../validation/index.js';
import type { ToolDefinition } from '../../types.js';

export function securityTools(catalog: Catalog): ToolDefinition[] {
  return [
    {
      name: 'configure_auth',
      description: 'Preview the actual Kingsman example realm and required integration guide.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('kingsman'),
        guide: catalog.moduleGuide('kingsman'),
        notes: [
          'Development example only; replace sample values and configure durable identity providers.',
        ],
      }),
    },
    {
      name: 'configure_gateway',
      description: 'Preview the actual Harbor example gateway and integration guide.',
      inputSchema: schema(),
      run: () => ({
        files: catalog.template('harbor'),
        guide: catalog.moduleGuide('harbor'),
        notes: ['Configure TLS, shared rate limits, upstream allowlists and verified identity.'],
      }),
    },
  ];
}
