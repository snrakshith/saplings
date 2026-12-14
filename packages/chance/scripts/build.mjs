import { copyFileSync, mkdirSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
mkdirSync(dist, { recursive: true });
copyFileSync(new URL('../src/vendor/index.js', import.meta.url), new URL('index.js', dist));
copyFileSync(new URL('../src/vendor/index.d.ts', import.meta.url), new URL('index.d.ts', dist));
