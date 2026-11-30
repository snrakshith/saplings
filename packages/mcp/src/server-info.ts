import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const serverInfo = { name: 'saplings-mcp', version: String(manifest.version) };
