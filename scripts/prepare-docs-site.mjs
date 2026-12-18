import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { writePackageArchitecture } from './package-architecture.mjs';

const read = (path) => readFileSync(path, 'utf8');
const json = (path) => JSON.parse(read(path));
const inlineCode = (value) => '`' + value.replaceAll('|', '\\|') + '`';
const source = resolve('docs/sites');
const destination = resolve(process.argv[2] ?? '');
// A fresh staging directory avoids editing committed docs or leaving generated content in npm.
assert.ok(process.argv[2] && !existsSync(destination), 'Provide a new staging directory');
assert.ok(!destination.startsWith(source + sep), 'Stage outside the source site');
cpSync(source, destination, {
  recursive: true,
  filter: (path) =>
    !relative(source, path)
      .split(sep)
      .some((part) => ['storybook', 'node_modules', '.git', '.mint'].includes(part)),
});

const diagramCount = writePackageArchitecture(destination);
console.log('Generated ' + diagramCount * 2 + ' package architecture diagrams');

const configPath = join(destination, 'docs.json');
const config = json(configPath);
const packageNames = readdirSync('packages')
  .filter((name) => name !== 'xlox-ui' && existsSync(join('packages', name, 'package.json')))
  .sort();
const routes = [];
const index = [];
const out = join(destination, 'reference', 'packages');
mkdirSync(out, { recursive: true });

function typeEntries(value, condition = '') {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, entry]) =>
    key === 'types' && typeof entry === 'string'
      ? [{ condition: condition || 'types', path: entry }]
      : typeEntries(entry, condition ? condition + '/' + key : key),
  );
}

function relativeDeclaration(file, specifier) {
  if (!specifier.startsWith('.')) return undefined;
  const target = resolve(dirname(file), specifier);
  const candidates = [
    target
      .replace(/\.mjs$/, '.d.mts')
      .replace(/\.cjs$/, '.d.cts')
      .replace(/\.js$/, '.d.ts'),
    target + '.d.ts',
    join(target, 'index.d.ts'),
  ];
  return candidates.find((path) => /\.d\.(ts|mts|cts)$/.test(path) && existsSync(path));
}

function declarationFence(content) {
  // Use a longer fence when a declaration's JSDoc contains a Markdown example.
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return fence + 'ts\n' + content.trimEnd() + '\n' + fence;
}

for (const name of packageNames) {
  const root = resolve('packages', name);
  const manifest = json(join(root, 'package.json'));
  const exports = manifest.exports ?? { '.': { types: manifest.types, default: manifest.main } };
  const entries = Object.entries(exports);
  const roots = new Set();
  const missing = [];
  const lines = [
    '---',
    'title: ' + JSON.stringify(manifest.name + ' API'),
    'description: ' + JSON.stringify('Compiler-emitted declaration reference for ' + manifest.name),
    '---',
    '',
    'Package version: **' + manifest.version + '**. Generated from this checkout.',
    '',
    'Read the [package guide](/packages/' + name + ') for setup, behavior and limitations.',
    '',
    '## Public import paths',
    '',
    '| Import path | Type conditions and targets |',
    '| --- | --- |',
  ];
  for (const [subpath, value] of entries) {
    const types = typeEntries(value);
    if (subpath === '.' && !types.length && manifest.types)
      types.push({ condition: 'types', path: manifest.types });
    const specifier = manifest.name + (subpath === '.' ? '' : subpath.slice(1));
    const targets = types
      .map(({ condition, path }) => inlineCode(condition + ': ' + path))
      .join('; ');
    lines.push(
      '| ' + inlineCode(specifier) + ' | ' + (targets || 'No explicit type target') + ' |',
    );
    for (const { path } of types) {
      if (path.includes('*')) continue;
      const target = resolve(root, path);
      assert.ok(target.startsWith(root + sep), 'Type target outside package: ' + path);
      if (existsSync(target)) roots.add(target);
      else missing.push(path);
    }
  }
  assert.ok(roots.size, 'No built declaration entry points for ' + manifest.name);
  assert.equal(
    missing.length,
    0,
    'Missing declaration targets for ' + manifest.name + ': ' + missing,
  );

  lines.push('', '## Runtime and peers', '');
  const peers = Object.entries(manifest.peerDependencies ?? {});
  if (manifest.engines?.node) lines.push('Node engine: ' + inlineCode(manifest.engines.node), '');
  if (peers.length) {
    lines.push('| Peer | Supported range | Optional |', '| --- | --- | --- |');
    for (const [peer, range] of peers)
      lines.push(
        '| ' +
          peer +
          ' | ' +
          inlineCode(range) +
          ' | ' +
          (manifest.peerDependenciesMeta?.[peer]?.optional ? 'Yes' : 'No') +
          ' |',
      );
  } else {
    lines.push('No peer dependencies declared in this manifest.');
  }
  lines.push(
    '',
    '## Declaration contracts',
    '',
    'These are package-local emitted types, including supporting types reachable through relative imports. Third-party types are not reproduced. Only the export paths above are public import paths.',
    '',
  );

  // Repeated icon/locale families are covered by their published import map and catalog.
  // Bound page size for very large catalogs, and explicitly disclose any omitted files.
  const queue = [...roots].sort();
  const seen = new Set();
  let bytes = 0;
  let rendered = 0;
  let omitted = 0;
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.ok(file.startsWith(root + sep), 'Declaration outside package: ' + file);
    const content = read(file);
    const local = relative(root, file).split(sep).join('/');
    const repeated = /^(?:dist\/icons\/|compat\/locales\/)/.test(local);
    const size = Buffer.byteLength(content);
    if ((!repeated || rendered === 0) && bytes + size <= 768 * 1024 && rendered < 160) {
      lines.push('### ' + local, '', declarationFence(content), '');
      bytes += size;
      rendered++;
    } else {
      omitted++;
    }
    if (repeated) continue;
    for (const { fileName } of ts.preProcessFile(content, true, true).importedFiles) {
      const target = relativeDeclaration(file, fileName);
      if (target?.startsWith(root + sep) && !seen.has(target)) queue.push(target);
    }
  }
  lines.push(
    '## Coverage and limits',
    '',
    'Rendered declaration files: ' +
      rendered +
      '. Omitted repeated or size-bounded files: ' +
      omitted +
      '.',
    '',
    'Wildcard families are not enumerated into declaration pages. For exact installed types inspect the package archive or use the MCP declaration discovery described in the [MCP guide](/packages/mcp). A declaration is not a runtime test.',
    '',
    '[Package source and manifest](https://github.com/snrakshith/saplings/tree/main/packages/' +
      name +
      ')',
    '',
  );
  if (name === 'uikit' || name.startsWith('icons-'))
    lines.push(
      '[Full icon catalog](https://github.com/snrakshith/saplings/blob/main/packages/uikit/docs/modules/core/icons/ICONS.md)',
      '',
    );
  const route = 'reference/packages/' + name;
  routes.push(route);
  index.push('| [' + manifest.name + '](/' + route + ') | ' + manifest.version + ' |');
  writeFileSync(join(out, name + '.mdx'), lines.join('\n'));
  const guide = join(destination, 'packages', name + '.mdx');
  writeFileSync(
    guide,
    read(guide).trimEnd() +
      '\n\n## Versioned API reference\n\n[Browse import paths and TypeScript declarations](/' +
      route +
      ').\n',
  );
}
config.navigation.groups.push({ group: 'Generated package APIs', pages: routes });
const pages = config.navigation.groups.flatMap(({ pages }) => pages);
assert.equal(new Set(pages).size, pages.length, 'Duplicate generated navigation route');
for (const page of pages)
  assert.ok(existsSync(join(destination, page + '.mdx')), 'Missing staged page: ' + page);
writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
const indexPath = join(destination, 'reference', 'api.mdx');
writeFileSync(
  indexPath,
  read(indexPath).trimEnd() +
    '\n\n## Package declaration directory\n\n| Package | Version |\n| --- | --- |\n' +
    index.join('\n') +
    '\n',
);
console.log(
  'Prepared ' + pages.length + ' site pages, including ' + routes.length + ' package APIs.',
);
