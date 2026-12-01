import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { saasFeatures, securityScanners } from '../packages/catalog/src/index.ts';
import { buildConsoleCatalog } from '../scripts/console-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig({
  build: { outDir: 'dist/web' },
  plugins: [
    {
      name: 'saplings-console-catalog',
      resolveId(id) {
        if (id === 'virtual:saplings-console-catalog') return '\0' + id;
      },
      load(id) {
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
