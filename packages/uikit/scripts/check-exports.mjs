import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
let checked = 0;
for (const [key, mapping] of Object.entries(pkg.exports)) {
  const specifier = pkg.name + (key === '.' ? '' : key.slice(1).replace('*', 'house'));
  if (typeof mapping === 'string') {
    await readFile(new URL('../' + mapping, import.meta.url));
    continue;
  }
  const target = mapping.node ?? mapping;
  if (key === './storage') {
    // This optional SDK peer is not required for other exports.
    await readFile(new URL('../' + target.types, import.meta.url));
    await readFile(new URL('../' + target.import, import.meta.url));
    continue;
  }
  const module = await import(specifier);
  assert.ok(Object.keys(module).length > 0, 'Empty public entry: ' + key);
  const types = target.types ?? target.import?.types;
  if (types) await readFile(new URL('../' + types.replace('*', 'house'), import.meta.url));
  if (target.require && typeof target.require === 'object') {
    assert.ok(require(specifier), 'Missing CJS export: ' + key);
    if (target.require.types)
      await readFile(new URL('../' + target.require.types, import.meta.url));
  }
  checked++;
}
const { v } = await import(pkg.name + '/validation');
assert.equal(v.string().parse('ok'), 'ok');
const { sha256 } = await import(pkg.name + '/server');
assert.equal(sha256('abc').length, 64);
console.log('Verified ' + checked + ' public runtime entries and declaration targets');
