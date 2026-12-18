import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { componentName, entries } from '../../packages/uikit/scripts/icon-catalog.mjs';

for (const target of ['icons-web', 'icons-native']) {
  const dist = join('packages', target, 'dist');
  const icons = join(dist, 'icons');
  rmSync(icons, { recursive: true, force: true });
  mkdirSync(icons, { recursive: true });
  const exports = [];
  for (const [name] of entries) {
    const component = componentName(name);
    writeFileSync(
      join(icons, `${name}.js`),
      `import { createIcon } from '../factory.js';\nimport nodes from '@saplings/uikit/core/icons/${name}';\nexport const ${component} = createIcon('${name}', nodes);\n`,
    );
    writeFileSync(
      join(icons, `${name}.d.ts`),
      `import type { IconComponent } from '../factory.js';\nexport declare const ${component}: IconComponent;\n`,
    );
    exports.push(`export { ${component} } from './icons/${name}.js';`);
  }
  writeFileSync(join(dist, 'index.js'), exports.join('\n') + '\n');
  writeFileSync(
    join(dist, 'index.d.ts'),
    "export type { IconProps, IconComponent } from './factory.js';\n" + exports.join('\n') + '\n',
  );
}
console.log(`Generated ${entries.length} shared icons for web and native`);
