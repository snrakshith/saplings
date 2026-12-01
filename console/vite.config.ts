import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { saasFeatures, securityScanners } from '../packages/catalog/src/index.ts';
import { createCatalog } from '../packages/mcp/src/catalog.ts';
import { scaffoldingTools } from '../packages/mcp/src/tools/scaffolding/index.ts';
import { consoleScaffoldSnapshot } from '../scripts/console-scaffolds.mjs';
import { buildConsoleCatalog } from '../scripts/console-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig({
  build: { outDir: 'dist/web' },
  plugins: [
    {
      name: 'saplings-console-catalog',
      resolveId(id) {
        if (
          id === 'virtual:saplings-console-catalog' ||
          id === 'virtual:saplings-console-scaffolds'
        )
          return '\0' + id;
      },
      async load(id) {
        if (id === '\0virtual:saplings-console-scaffolds') {
          const catalog = createCatalog(consoleScaffoldSnapshot(root));
          const tools = scaffoldingTools(catalog);
          const list = tools.find((tool) => tool.name === 'list_scaffolds')!;
          const create = tools.find((tool) => tool.name === 'create_application')!;
          const profiles = (await list.run({})) as { id: string }[];
          const plans = await Promise.all(
            profiles.map(async ({ id }) => ({
              id,
              plan: await create.run({ profile: id, name: 'saplings-console-preview' }),
            })),
          );
          return 'export default ' + JSON.stringify(plans);
        }
        if (id === '\0virtual:saplings-console-catalog') {
          return (
            'export default ' +
            JSON.stringify(buildConsoleCatalog(root, saasFeatures, securityScanners))
          );
        }
      },
    },
  ],
});
