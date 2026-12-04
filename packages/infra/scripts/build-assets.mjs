import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readInfrastructureAssets } from './assets.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = new URL('../dist/', import.meta.url);
mkdirSync(dist, { recursive: true });
writeFileSync(
  new URL('assets.json', dist),
  JSON.stringify(readInfrastructureAssets(root)) + '\n',
);
