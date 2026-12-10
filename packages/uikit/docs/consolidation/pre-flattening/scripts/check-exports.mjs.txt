import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
for (const [key, mapping] of Object.entries(pkg.exports)) {
  const target = mapping.node ?? mapping;
  const module = await import(pkg.name + (key === '.' ? '' : key.slice(1)));
  assert.ok(Object.keys(module).length > 0, 'Empty public entry: ' + key);
  await readFile(new URL('../' + target.types, import.meta.url));
}
const { v } = await import(pkg.name + '/validation');
assert.equal(v.string().parse('ok'), 'ok');
const { sha256 } = await import(pkg.name + '/server');
assert.equal(sha256('abc').length, 64);
console.log(
  'Verified all ' + Object.keys(pkg.exports).length + ' public ESM and declaration entry points',
);
