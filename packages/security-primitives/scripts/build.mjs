import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(new URL('../src/vendor/', import.meta.url), dist, { recursive: true });
for (const name of ['index.js', 'index.d.ts']) {
  copyFileSync(new URL('../src/' + name, import.meta.url), new URL(name, dist));
}
