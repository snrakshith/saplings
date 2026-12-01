import type { McpServer } from '@modelcontextprotocol/server';
import type { Catalog } from '../catalog.js';

export function registerResources(server: McpServer, catalog: Catalog) {
  server.registerResource(
    'package-catalog',
    'saplings://packages',
    { mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: 'application/json', text: JSON.stringify(catalog.list()) },
      ],
    }),
  );
  server.registerResource(
    'catalog-summary',
    'saplings://catalog',
    { mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: 'application/json', text: JSON.stringify(catalog.summary()) },
      ],
    }),
  );
  for (const entry of catalog.list()) {
    server.registerResource(
      entry.name,
      'saplings://package/' + encodeURIComponent(entry.name),
      { mimeType: 'text/markdown' },
      async (uri) => ({
        contents: [
          { uri: uri.href, mimeType: 'text/markdown', text: catalog.get(entry.name).readme },
        ],
      }),
    );
  }
}
