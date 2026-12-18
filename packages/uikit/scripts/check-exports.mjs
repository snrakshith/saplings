import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
assert.equal(pkg.name, '@saplings/uikit');
const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
// Export-map values may only identify regular package metadata or emitted artifacts.
// Reject traversal, URL schemes, percent encoding, query/fragment strings, and symlink escapes.
async function readExport(target, sampleIcon = false) {
  if (sampleIcon && target === './dist/core/icons/definitions/*.d.ts')
    target = './dist/core/icons/definitions/house.d.ts';
  if (sampleIcon && target === './dist/core/icons/definitions/*.js')
    target = './dist/core/icons/definitions/house.js';
  assert.equal(typeof target, 'string');
  assert.ok(
    target === './package.json' ||
      /^\.\/dist\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(target),
    'Invalid export target',
  );
  const file = await realpath(resolve(root, target));
  const within = relative(root, file);
  assert.ok(
    within && within !== '..' && !within.startsWith('..' + sep) && !isAbsolute(within),
    'Export escapes package',
  );
  return readFile(file);
}
let checked = 0;
for (const [key, mapping] of Object.entries(pkg.exports)) {
  const sampleIcon = key === './core/icons/*';
  assert.ok(
    sampleIcon ||
      key === '.' ||
      /^\.\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(key),
    'Invalid public subpath',
  );
  const specifier = sampleIcon
    ? '@saplings/uikit/core/icons/house'
    : '@saplings/uikit' + (key === '.' ? '' : key.slice(1));
  if (typeof mapping === 'string') {
    await readExport(mapping, sampleIcon);
    continue;
  }
  const target = mapping.node ?? mapping;
  if (key === './storage') {
    // This optional SDK peer is not required for other exports.
    await readExport(target.types);
    await readExport(target.import);
    continue;
  }
  // Qualify targets before the runtime import (including CJS conditional targets).
  const runtime =
    typeof target.import === 'string' ? target.import : (target.import?.default ?? target.default);
  if (runtime) await readExport(runtime, sampleIcon);
  const types = target.types ?? target.import?.types;
  if (types) await readExport(types, sampleIcon);
  if (target.require) {
    const cjs = typeof target.require === 'string' ? target.require : target.require.default;
    if (cjs) await readExport(cjs, sampleIcon);
    if (typeof target.require === 'object' && target.require.types)
      await readExport(target.require.types, sampleIcon);
  }
  const module = await import(specifier);
  assert.ok(Object.keys(module).length > 0, 'Empty public entry: ' + key);
  if (target.require) assert.ok(require(specifier), 'Missing CJS export: ' + key);
  checked++;
}
const { v } = await import('@saplings/uikit/validation');
assert.equal(v.string().parse('ok'), 'ok');
const { sha256 } = await import('@saplings/uikit/server');
assert.equal(sha256('abc').length, 64);
console.log('Verified ' + checked + ' public runtime entries and declaration targets');
