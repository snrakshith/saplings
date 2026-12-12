import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { audit, discoverWrappers, inspectFile } from '../scripts/podium-layout-audit.mjs';

const source = 'platforms/podium/src/server/';
const wrapper = source + 'access-preview.ts';
const implementation = source + 'governance/access-preview.ts';
const entries = new Map([
  [
    wrapper,
    "// Stable module entry point; implementation is grouped by capability.\nexport * from './governance/access-preview.js';\n",
  ],
  [implementation, 'export const access = true;\n'],
]);

test('recognizes verified re-exports and redirects source and emitted references', () => {
  const { aliases, wrappers } = discoverWrappers(entries);
  assert.equal(wrappers.length, 1);
  assert.equal(wrappers[0].target, implementation);
  assert.equal(
    inspectFile(source + 'app.ts', "import { access } from './access-preview.js';", aliases)
      .updated,
    "import { access } from './governance/access-preview.js';",
  );
  assert.equal(
    inspectFile(
      'tests/a.test.mjs',
      "import { access } from '../platforms/podium/dist/server/access-preview.js';",
      aliases,
    ).updated,
    "import { access } from '../platforms/podium/dist/server/governance/access-preview.js';",
  );
});

test('changes physical paths without altering generated archive keys or route paths', () => {
  const { aliases } = discoverWrappers(entries);
  const input =
    "import { runtime } from '../templates/starter/backend/runtime.ts';\nconst archive = 'templates/starter/backend/runtime.ts';\nrouter.get('/templates', handler);\nconst file = readFileSync(join(root, 'templates/manifest.json'), 'utf8');\n";
  const result = inspectFile('tests/a.test.mjs', input, aliases);
  assert.match(result.updated, /from '\.\.\/platforms\/podium\/templates\/starter/);
  assert.match(result.updated, /archive = 'templates\/starter\/backend\/runtime.ts'/);
  assert.match(result.updated, /router.get\('\/templates'/);
  assert.match(result.updated, /join\(root, 'platforms\/podium\/templates\/manifest.json'\)/);
  assert.ok(result.findings.some(({ kind }) => kind === 'review'));
});

test('scans tracked files, rewrites callers and leaves aliases for explicit review', () => {
  const root = mkdtempSync(join(tmpdir(), 'podium-layout-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    const files = new Map([
      ...entries,
      [
        'tests/a.test.mjs',
        "import { access } from '../platforms/podium/src/server/access-preview.ts';\n",
      ],
      ['platforms/podium/templates/manifest.json', '{}'],
    ]);
    for (const [file, content] of files) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    }
    symlinkSync('platforms/podium/templates', join(root, 'templates'), 'dir');
    execFileSync('git', ['add', '.'], { cwd: root });
    const before = audit(root);
    assert.equal(before.rootTemplateAlias, true);
    assert.equal(before.wrappers.length, 1);
    assert.deepEqual(before.changed, []);
    const applied = audit(root, { rewrite: true });
    assert.deepEqual(applied.changed, ['tests/a.test.mjs']);
    assert.match(
      readFileSync(join(root, 'tests/a.test.mjs'), 'utf8'),
      /governance\/access-preview\.ts/,
    );
    assert.equal(audit(root).findings.filter(({ kind }) => kind === 'rewrite').length, 0);
    assert.equal(audit(root).wrappers.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('recognizes side-effect test wrappers and extensionless frontend imports', () => {
  const prefix = 'platforms/podium/';
  const legacySuite = prefix + 'storage-broker/native-broker.test.mjs';
  const suite = prefix + 'runtime/storage/native-broker.suite.mjs';
  const legacyWeb = prefix + 'src/web/app/Sidebar.tsx';
  const web = prefix + 'src/web/app/navigation/Sidebar.tsx';
  const map = new Map([
    [
      legacySuite,
      "// Compatibility entry point; relocated.\nimport '../runtime/storage/native-broker.suite.mjs';\n",
    ],
    [suite, 'export const suite = true;'],
    [
      legacyWeb,
      "// Compatibility entry point; relocated.\nexport * from './navigation/Sidebar.js';\n",
    ],
    [web, 'export const Sidebar = () => null;'],
  ]);
  const { aliases, wrappers } = discoverWrappers(map);
  assert.equal(wrappers.length, 2);
  assert.equal(aliases.get(legacySuite), suite);
  assert.equal(
    inspectFile(prefix + 'src/web/app/App.tsx', "import { Sidebar } from './Sidebar';", aliases)
      .updated,
    "import { Sidebar } from './navigation/Sidebar';",
  );
});

test('declaration wrappers require a canonical declaration, not only a runtime module', () => {
  const prefix = 'platforms/podium/';
  const old = prefix + 'template-governance/core.d.mts';
  const map = new Map([
    [
      old,
      "// Compatibility entry point; relocated.\nexport * from '../shared/templates/core.mjs';\n",
    ],
    [prefix + 'shared/templates/core.mjs', 'export const value = true;'],
  ]);
  assert.equal(discoverWrappers(map).wrappers.length, 0);
  map.set(prefix + 'shared/templates/core.d.mts', 'export declare const value: boolean;');
  assert.equal(discoverWrappers(map).aliases.get(old), prefix + 'shared/templates/core.d.mts');
});

test('retired physical aliases remain detectable without their former files', () => {
  const { aliases, wrappers } = discoverWrappers(new Map());
  assert.equal(wrappers.length, 0);
  assert.equal(
    inspectFile(
      'tests/a.test.mjs',
      "import { broker } from '../platforms/podium/storage-broker/native-broker.mjs';",
      aliases,
    ).updated,
    "import { broker } from '../platforms/podium/runtime/storage/native-broker.mjs';",
  );
  assert.equal(
    inspectFile(
      'tests/a.test.mjs',
      "import { preflight } from '../platforms/podium/dist/server/native-deployment-preflight.js';",
      aliases,
    ).updated,
    "import { preflight } from '../platforms/podium/dist/server/infrastructure/native-deployment-preflight.js';",
  );
});

test('all retired TSX paths resolve in source, emitted and extensionless frontend imports', () => {
  const { aliases } = discoverWrappers(new Map());
  const file = 'platforms/podium/src/web/app/App.tsx';
  for (const extension of ['.tsx', '.js', '']) {
    const old = "import { Sidebar } from './Sidebar" + extension + "';";
    const expected = "import { Sidebar } from './navigation/Sidebar" + extension + "';";
    assert.equal(inspectFile(file, old, aliases).updated, expected);
  }
});
