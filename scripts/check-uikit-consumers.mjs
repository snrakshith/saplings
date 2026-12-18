import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const former =
  '(?:ui-core|icons-core|client|forms|hooks|i18n|react|remote-config|state|storage|support|validations)';
const legacyImport = new RegExp('@saplings/' + former + '(?=[/\'"\x60\\s),;]|$)');
const legacyPath = new RegExp(
  'packages/(?:uikit/)?' +
    former +
    '/(?:src|dist|compat|package\\.json|tsconfig\\.json)(?:/|[\\s\'"\x60]|$)',
);
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const active = files.filter(
  (path) =>
    /^(?:packages|platforms\/podium|templates\/starter|tests|scripts|docs\/sites\/storybook)\//.test(
      path,
    ) &&
    /\.(?:[cm]?[jt]sx?|json|ya?ml)$/.test(path) &&
    !/(?:^|\/)(?:docs|dist|node_modules|coverage|compat|archive|fixtures)\//.test(
      path.replace(/^docs\/sites\/storybook\//, 'storybook/'),
    ) &&
    // The migration inventory intentionally names retired packages to assert their absence.
    !/(?:package-lock\.json|pnpm-lock\.yaml|check-uikit-consumers\.mjs|verify-v017-consolidation\.mjs)$/.test(
      path,
    ),
);
let findings = 0;
for (const path of active) {
  const lines = readFileSync(path, 'utf8').split('\n');
  for (const [index, line] of lines.entries()) {
    if (legacyImport.test(line) || legacyPath.test(line)) {
      console.error(path + ':' + (index + 1) + ': ' + line.trim());
      findings++;
    }
  }
}
if (findings) {
  console.error(findings + ' possible stale UI kit references; review and migrate before merge.');
  process.exitCode = 1;
} else console.log('No old UI kit references found in checked active source/config files.');
