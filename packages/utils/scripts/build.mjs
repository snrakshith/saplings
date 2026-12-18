import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const src = new URL('../src/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const sourceOnly = new Set(['marked', 'rrule', 'dayjs', 'search']);
for (const { name } of readdirSync(src, { withFileTypes: true }).filter((entry) =>
  entry.isDirectory(),
)) {
  if (sourceOnly.has(name)) continue;
  cpSync(new URL(name + '/', src), new URL(name + '/', dist), { recursive: true });
}
for (const name of ['marked', 'rrule']) {
  const source = new URL(name + '/', src);
  const target = new URL(name + '/', dist);
  mkdirSync(target, { recursive: true });
  for (const metadata of readdirSync(source).filter((file) =>
    /^(UPSTREAM\.md|package\.json)$/.test(file),
  )) {
    copyFileSync(new URL(metadata, source), new URL(metadata, target));
  }
}

function compile(name, entry, options) {
  const source = new URL(name + '/', src);
  const output = new URL(name + '/', dist);
  execFileSync(
    process.execPath,
    [
      require.resolve('typescript/bin/tsc'),
      '--target',
      'ES2022',
      '--declaration',
      '--skipLibCheck',
      '--esModuleInterop',
      '--noEmitOnError',
      '--rootDir',
      fileURLToPath(source),
      '--outDir',
      fileURLToPath(output),
      ...options,
      fileURLToPath(new URL(entry, source)),
    ],
    { stdio: 'inherit' },
  );
}

compile('marked', 'marked.ts', [
  '--module',
  'NodeNext',
  '--moduleResolution',
  'NodeNext',
  '--strict',
  '--rewriteRelativeImportExtensions',
]);
compile('rrule', 'index.ts', [
  '--module',
  'CommonJS',
  '--moduleResolution',
  'node',
  '--noImplicitAny',
]);

compile('search', 'index.ts', [
  '--module',
  'NodeNext',
  '--moduleResolution',
  'NodeNext',
  '--strict',
  '--types',
  'node',
]);

// Preserve upstream Day.js source in git; compile each module into one CommonJS
// package, retaining a single core instance shared by every locale and plugin.
const dayjs = new URL('dayjs/', src);
const dayjsDist = new URL('dayjs/', dist);
mkdirSync(dayjsDist, { recursive: true });
const inputRoot = fileURLToPath(new URL('src/', dayjs));
const outputRoot = fileURLToPath(dayjsDist);
function walk(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}
for (const path of walk(inputRoot)) {
  if (!path.endsWith('.js')) continue;
  const name = relative(inputRoot, path);
  const target = join(outputRoot, name);
  mkdirSync(dirname(target), { recursive: true });
  const source = readFileSync(path, 'utf8').replace(/from (['"])dayjs\1/g, "from '../index'");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: {
      allowJs: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  const unwrapDefault =
    "\nif (Object.prototype.hasOwnProperty.call(exports, 'default')) module.exports = exports.default;\n";
  writeFileSync(target, outputText + unwrapDefault);
}
cpSync(new URL('types/', dayjs), dayjsDist, { recursive: true });
for (const path of walk(join(outputRoot, 'plugin'))) {
  if (!path.endsWith('.d.ts')) continue;
  const source = readFileSync(path, 'utf8').replace(/(['"])dayjs\1/g, "'../index'");
  writeFileSync(path, source);
}
const localeDeclaration = join(outputRoot, 'locale', 'index.d.ts');
writeFileSync(
  localeDeclaration,
  readFileSync(localeDeclaration, 'utf8').replace(
    'dayjs/locale/*',
    '@saplings/utils/dayjs/locale/*',
  ),
);
for (const file of readdirSync(join(outputRoot, 'locale'))) {
  if (!file.endsWith('.js')) continue;
  const path = join(outputRoot, 'locale', file.replace(/\.js$/, '.d.ts'));
  writeFileSync(
    path,
    '/// <reference path="./types.d.ts" />\ndeclare const locale: ILocale;\nexport = locale;\n',
  );
}
writeFileSync(new URL('package.json', dayjsDist), '{ "type": "commonjs" }\n');
copyFileSync(new URL('UPSTREAM.md', dayjs), new URL('UPSTREAM.md', dayjsDist));

for (const name of ['index.js', 'index.d.ts']) {
  copyFileSync(new URL('../src/' + name, import.meta.url), new URL(name, dist));
}
