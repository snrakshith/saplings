import { readFileSync } from 'node:fs';

// One checked-in definition set for UIKit geometry and both platform renderers.
export const entries = Object.entries(
  JSON.parse(readFileSync(new URL('../src/core/icons/icons.json', import.meta.url), 'utf8')),
);

export const componentName = (name) => {
  const result = name
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
  return /^\d/.test(result) ? `Icon${result}` : result;
};

if (entries.length !== 600) throw new Error('Expected exactly 600 icons');
const names = entries.map(([name]) => componentName(name));
if (new Set(names).size !== names.length) throw new Error('Icon component name collision');
