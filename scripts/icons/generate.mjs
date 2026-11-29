import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// The checked-in icon set is the single source for both renderers.
const entries = Object.entries(
  JSON.parse(readFileSync('packages/icons-core/src/icons.json', 'utf8')),
);
const componentName = (name) => {
  const result = name
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
  return /^\d/.test(result) ? `Icon${result}` : result;
};
if (entries.length !== 600) throw new Error('Expected exactly 600 icons');
const names = entries.map(([name]) => componentName(name));
if (new Set(names).size !== names.length) throw new Error('Icon component name collision');
for (const target of ['icons-core', 'icons-web', 'icons-native']) {
  const dist = join('packages', target, 'dist');
  const icons = join(dist, 'icons');
  rmSync(icons, { recursive: true, force: true });
  mkdirSync(icons, { recursive: true });
  const exports = [];
  for (const [name, nodes] of entries) {
    const component = componentName(name);
    if (target === 'icons-core') {
      writeFileSync(join(icons, `${name}.js`), `export default ${JSON.stringify(nodes)};\n`);
      writeFileSync(
        join(icons, `${name}.d.ts`),
        `import type { IconNode } from '../types.js';\ndeclare const nodes: readonly IconNode[];\nexport default nodes;\n`,
      );
      exports.push(`export { default as ${component} } from './icons/${name}.js';`);
    } else {
      writeFileSync(
        join(icons, `${name}.js`),
        `import { createIcon } from '../factory.js';\nimport nodes from '@saplings/icons-core/icons/${name}';\nexport const ${component} = createIcon('${name}', nodes);\n`,
      );
      writeFileSync(
        join(icons, `${name}.d.ts`),
        `import type { IconComponent } from '../factory.js';\nexport declare const ${component}: IconComponent;\n`,
      );
      exports.push(`export { ${component} } from './icons/${name}.js';`);
    }
  }
  const extra =
    target === 'icons-core'
      ? "export type { IconNode } from './types.js';\n"
      : "export type { IconProps, IconComponent } from './factory.js';\n";
  writeFileSync(join(dist, 'index.js'), exports.join('\n') + '\n');
  writeFileSync(join(dist, 'index.d.ts'), extra + exports.join('\n') + '\n');
}
console.log(`Generated ${entries.length} shared icons for web and native`);
