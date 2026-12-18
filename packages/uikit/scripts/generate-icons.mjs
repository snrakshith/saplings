import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { componentName, entries } from './icon-catalog.mjs';

const dist = new URL('../dist/core/icons/', import.meta.url);
const definitions = new URL('definitions/', dist);
rmSync(definitions, { recursive: true, force: true });
mkdirSync(definitions, { recursive: true });
const exports = [];
for (const [name, nodes] of entries) {
  writeFileSync(new URL(`${name}.js`, definitions), `export default ${JSON.stringify(nodes)};\n`);
  writeFileSync(
    new URL(`${name}.d.ts`, definitions),
    "import type { IconNode } from '../types.js';\ndeclare const nodes: readonly IconNode[];\nexport default nodes;\n",
  );
  exports.push(`export { default as ${componentName(name)} } from './definitions/${name}.js';`);
}
const barrel = exports.join('\n') + '\n';
writeFileSync(new URL('index.js', dist), barrel);
writeFileSync(
  new URL('index.d.ts', dist),
  "export type { IconNode } from './types.js';\n" + barrel,
);
console.log(`Generated ${entries.length} shared UIKit icon definitions`);
