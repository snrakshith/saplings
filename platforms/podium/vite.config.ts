import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { saasFeatures, securityScanners } from '../../packages/catalog/src/index.ts';
import {
  expansionCandidates,
  expansionProfiles,
  planExpansionProfile,
  packageExpansions,
  crossCuttingExpansions,
} from '../../packages/catalog/src/expansion.ts';
import { createCatalog } from '../../packages/mcp/src/catalog.ts';
import { infrastructureTools } from '../../packages/mcp/src/tools/infrastructure/index.ts';
import { scaffoldingTools } from '../../packages/mcp/src/tools/scaffolding/index.ts';
import { consoleScaffoldSnapshot } from '../../scripts/console-scaffolds.mjs';
import { buildConsoleCatalog } from '../../scripts/console-catalog.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  build: { outDir: 'dist/web' },
  plugins: [
    {
      name: 'saplings-console-catalog',
      resolveId(id) {
        if (
          id === 'virtual:saplings-console-catalog' ||
          id === 'virtual:saplings-console-scaffolds' ||
          id === 'virtual:saplings-console-infrastructure' ||
          id === 'virtual:saplings-console-icons'
        )
          return '\0' + id;
      },
      async load(id) {
        if (id === '\0virtual:saplings-console-icons') {
          const source = JSON.parse(
            readFileSync(
              new URL('../../packages/uikit/src/core/icons/icons.json', import.meta.url),
              'utf8',
            ),
          );
          const manifest = JSON.parse(
            readFileSync(new URL('../../packages/uikit/package.json', import.meta.url), 'utf8'),
          );
          const names = [
            'check',
            'info',
            'triangle-exclamation-point',
            'activity',
            'alarm-clock',
            'settings',
            'shield',
            'search',
          ];
          if (names.some((name) => !Object.hasOwn(source, name)))
            throw Error('Missing shared icon');
          return (
            'export default ' +
            JSON.stringify({
              version: manifest.version,
              icons: Object.fromEntries(names.map((name) => [name, source[name]])),
            })
          );
        }
        if (id === '\0virtual:saplings-console-infrastructure') {
          const tools = infrastructureTools(createCatalog(consoleScaffoldSnapshot(root)));
          const plans = await Promise.all(
            tools.map(async (tool) => {
              const plan = (await tool.run({})) as {
                files: { path: string; content: string }[];
                notes: string[];
                commands?: string[];
              };
              return {
                id: tool.name,
                description: tool.description,
                plan: { ...plan, commands: plan.commands ?? [] },
              };
            }),
          );
          return 'export default ' + JSON.stringify(plans);
        }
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
          const listCategories = tools.find((tool) => tool.name === 'list_category_templates')!;
          const createCategory = tools.find((tool) => tool.name === 'create_category_application')!;
          const categories = (await listCategories.run({})) as { id: string }[];
          const categoryPlans = await Promise.all(
            categories.map(async ({ id }) => ({
              id: 'category/' + id,
              plan: await createCategory.run({ category: id, name: 'saplings-console-preview' }),
            })),
          );
          return 'export default ' + JSON.stringify([...plans, ...categoryPlans]);
        }
        if (id === '\0virtual:saplings-console-catalog') {
          return (
            'export default ' +
            JSON.stringify(
              buildConsoleCatalog(
                root,
                saasFeatures,
                securityScanners,
                expansionCandidates,
                expansionProfiles.map(({ id }) => planExpansionProfile(id)),
                packageExpansions,
                crossCuttingExpansions,
              ),
            )
          );
        }
      },
    },
  ],
});
