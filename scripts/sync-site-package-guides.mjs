import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';

import { packageGuideLinks } from './site-package-links.mjs';

const read = (path) => readFileSync(path, 'utf8');
const readJson = (path) => JSON.parse(read(path));
const check = process.argv.includes('--check');

// The README owns the textual guide. The site owns its checked-in visual prelude.
// Preserve only this tightly bounded image/caption block, never arbitrary prose.
function operationalPrelude(path) {
  if (!existsSync(path)) return '';
  const guide = read(path);
  const frontmatterEnd = guide.indexOf('\n---\n', 4);
  if (frontmatterEnd < 0) return '';
  const body = guide.slice(frontmatterEnd + 5).trimStart();
  if (!body.startsWith('## Operational diagrams\n')) return '';
  const intro =
    '(?:Conceptual integration views of the documented package behavior; host prerequisites are explicit.\\n\\n)?';
  const figure =
    '### [^\\n]+\\n\\n!\\[[^\\]\\n]+\\]\\(/assets/architecture/[a-z0-9-]+\\.svg\\)\\n\\n[^\\n]+\\n\\n';
  const match = body.match(
    new RegExp('^## Operational diagrams\\n\\n' + intro + '(?:' + figure + ')+'),
  );
  assert.ok(match, 'Malformed operational diagrams: ' + path);
  return match[0];
}

const { navigation } = readJson('docs/sites/docs.json');
const pages = navigation.groups.flatMap(({ pages }) => pages);
assert.equal(new Set(pages).size, pages.length, 'Duplicate Mintlify navigation page');

const packageNames = readdirSync('packages', { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      entry.name !== 'xlox-ui' &&
      existsSync(`packages/${entry.name}/package.json`),
  )
  .map(({ name }) => name);
const nestedUikit = readdirSync('packages/uikit', { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(`packages/uikit/${entry.name}/package.json`))
  .map(({ name }) => name);
packageNames.push(...nestedUikit);
assert.deepEqual(
  pages.filter((page) => page.startsWith('packages/')).sort(),
  packageNames.map((name) => `packages/${name}`).sort(),
  'Update the Mintlify package navigation to match the npm workspaces',
);

for (const name of packageNames) {
  const root = nestedUikit.includes(name) ? `packages/uikit/${name}` : `packages/${name}`;
  const manifest = readJson(`${root}/package.json`);
  const [heading, intro, ...sections] = read(`${root}/README.md`).trim().split('\n\n');
  assert.equal(heading, `# ${manifest.name}`, `Use the npm package name in ${root}/README.md`);
  assert.ok(intro && sections.length, `Add an introduction and examples to ${root}/README.md`);

  const path = `docs/sites/packages/${name}.mdx`;
  const visual = operationalPrelude(path);
  const page = [
    '---',
    `title: ${JSON.stringify(manifest.name)}`,
    `description: ${JSON.stringify(intro)}`,
    '---',
    '',
    // Package-relative links remain valid in README files and point to source from the site.
    visual +
      packageGuideLinks(
        sections.join('\n\n'),
        nestedUikit.includes(name) ? `uikit/${name}` : name,
        (target) => {
          if (!existsSync(target)) return undefined;
          return statSync(target).isDirectory() ? 'tree' : 'blob';
        },
      ),
    '',
  ].join('\n');
  if (check) {
    assert.ok(
      existsSync(path) && read(path) === page,
      `Regenerate ${path} with pnpm run docs:site:sync`,
    );
  } else {
    writeFileSync(path, page);
  }
}

for (const route of pages)
  assert.ok(existsSync(`docs/sites/${route}.mdx`), `Missing Mintlify page ${route}`);
console.log(`Verified ${pages.length} Mintlify pages and ${packageNames.length} package guides`);
