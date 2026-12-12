import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sourceAliases } from './podium-source-aliases.mjs';

const podium = 'platforms/podium/';
const templatePath =
  /^templates(?:\/(?:starter|_shared|mobile-saas|api-as-a-service|internal-enterprise-tools|manifest\.json|starter-assets\.json|README\.md)(?:\/|$)|\/$|$)/;
const textDecoder = new TextDecoder('utf-8', { fatal: true });
const legacyDirectories = ['ops', 'storage-broker', 'template-governance', 'test', 'fixtures'];
const ignored = new Set([
  'scripts/podium-layout-audit.mjs',
  'scripts/podium-source-aliases.mjs',
  'tests/podium-layout-audit.test.mjs',
  'tests/console-source-structure.test.mjs',
]);
const relativeTo = (file, target) => {
  const result = posix.relative(posix.dirname(file), target);
  return result.startsWith('.') ? result : './' + result;
};

// Audit-only mapping: retired paths remain detectable after their files are deleted.
const retiredPaths = {
  'ops/BATCH_38_LIVE_ACCEPTANCE.md': 'tools/acceptance/BATCH_38_LIVE_ACCEPTANCE.md',
  'ops/backup.mjs': 'tools/backup/backup.mjs',
  'ops/batch-38-acceptance.mjs': 'tools/acceptance/batch-38-acceptance.mjs',
  'ops/batch-38-acceptance.test.mjs': 'tools/acceptance/batch-38-acceptance.suite.mjs',
  'ops/native-identity-export.mjs': 'tools/identity/native-identity-export.mjs',
  'ops/production-evidence/policy.mjs': 'tools/acceptance/production-evidence/policy.mjs',
  'ops/production-evidence/prepare.mjs': 'tools/acceptance/production-evidence/prepare.mjs',
  'ops/production-evidence/probes.mjs': 'tools/acceptance/production-evidence/probes.mjs',
  'ops/production-evidence/verify.mjs': 'tools/acceptance/production-evidence/verify.mjs',
  'ops/production-evidence/verify.test.mjs':
    'tools/acceptance/production-evidence/verify.suite.mjs',
  'storage-broker/native-broker.mjs': 'runtime/storage/native-broker.mjs',
  'storage-broker/native-broker.test.mjs': 'runtime/storage/native-broker.suite.mjs',
  'storage-broker/server.mjs': 'runtime/storage/server.mjs',
  'template-governance/compatibility-matrix.mjs': 'shared/templates/compatibility-matrix.mjs',
  'template-governance/compatibility-matrix.d.mts': 'shared/templates/compatibility-matrix.d.mts',
  'template-governance/core.mjs': 'shared/templates/core.mjs',
  'template-governance/core.d.mts': 'shared/templates/core.d.mts',
  'template-governance/review-evidence.mjs': 'shared/templates/review-evidence.mjs',
  'template-governance/review-evidence.d.mts': 'shared/templates/review-evidence.d.mts',
  'template-governance/wizard-binding.mjs': 'shared/templates/wizard-binding.mjs',
  'template-governance/wizard-binding.d.mts': 'shared/templates/wizard-binding.d.mts',
  'src/web/app/workspace-context.ts': 'src/web/app/workspace/workspace-context.ts',
  'src/web/tenants/environment-comparison.ts':
    'src/web/tenants/configuration/environment-comparison.ts',
  'src/server/application-lifecycle.ts': 'src/server/applications/application-lifecycle.ts',
  'src/server/native-aws-inventory.ts': 'src/server/infrastructure/native-aws-inventory.ts',
  'src/server/native-deployment-preflight.ts':
    'src/server/infrastructure/native-deployment-preflight.ts',
};

function retiredAliases() {
  const aliases = new Map();
  for (const [from, to] of Object.entries({ ...retiredPaths, ...sourceAliases })) {
    aliases.set(podium + from, podium + to);
    if (!/\.tsx?$/.test(from)) continue;
    aliases.set(podium + from.replace(/\.tsx?$/, '.js'), podium + to.replace(/\.tsx?$/, '.js'));
    if (from.startsWith('src/web/')) {
      const extensionless = (path) => path.replace(/\.tsx?$/, '');
      aliases.set(podium + extensionless(from), podium + extensionless(to));
    } else if (from.startsWith('src/server/')) {
      const dist = (path) => podium + path.replace(/^src\//, 'dist/').replace(/\.tsx?$/, '.js');
      aliases.set(dist(from), dist(to));
    }
  }
  return aliases;
}

export function discoverWrappers(files) {
  const aliases = retiredAliases();
  const wrappers = [];
  for (const [file, content] of files) {
    if (!file.startsWith(podium) || file.includes('/templates/')) continue;
    const match = content.match(
      /^\/\/ (?:Compatibility|Stable module) entry point(?:;| for)[^\n]*\n(?:export \* from |import )['"](\.\.?\/[^'"\n]+)['"];\s*$/,
    );
    if (!match) continue;
    const target = posix.normalize(posix.join(posix.dirname(file), match[1]));
    const candidates = [target, target.replace(/\.js$/, '.ts'), target.replace(/\.js$/, '.tsx')];
    if (file.endsWith('.d.mts'))
      candidates.splice(0, candidates.length, target.replace(/\.mjs$/, '.d.mts'));
    const actual = candidates.find((candidate) => candidate !== file && files.has(candidate));
    if (!actual) continue;
    wrappers.push({ file, target: actual });
    aliases.set(file, actual);
    if (/\.tsx?$/.test(file)) {
      const emitted = (path) => path.replace(/\.tsx?$/, '.js');
      aliases.set(emitted(file), emitted(actual));
      if (file.startsWith(podium + 'src/web/')) {
        const extensionless = (path) => path.replace(/\.tsx?$/, '');
        aliases.set(extensionless(file), extensionless(actual));
      }
      if (file.startsWith(podium + 'src/server/')) {
        const dist = (path) => emitted(path).replace(podium + 'src/', podium + 'dist/');
        aliases.set(dist(file), dist(actual));
      }
    }
  }
  return { aliases, wrappers };
}

function canonical(path, aliases) {
  const seen = new Set();
  while (aliases.has(path)) {
    if (seen.has(path)) throw Error('Circular Podium wrapper: ' + path);
    seen.add(path);
    path = aliases.get(path);
  }
  if (path === podium + 'test' || path.startsWith(podium + 'test/'))
    return path.replace(podium + 'test', podium + 'tests');
  if (path === podium + 'fixtures' || path.startsWith(podium + 'fixtures/'))
    return path.replace(podium + 'fixtures', podium + 'tests/fixtures');
  return templatePath.test(path) ? podium + path : path;
}

/** Rewrite only unambiguous import/URL references and root-scoped filesystem reads. */
export function inspectFile(file, content, aliases) {
  const findings = [];
  const record = (index, path, kind) => {
    findings.push({ file, line: content.slice(0, index).split('\n').length, path, kind });
  };
  const updated = content.replace(
    /(['"])((?:\.{1,2}\/)?[A-Za-z0-9_./@-]+)\1/g,
    (all, quote, value, offset) => {
      const before = content.slice(Math.max(0, offset - 120), offset);
      const after = content.slice(offset + all.length, offset + all.length + 100);
      const isRelative = value.startsWith('./') || value.startsWith('../');
      const resolved = isRelative ? posix.normalize(posix.join(posix.dirname(file), value)) : value;
      const target = canonical(resolved, aliases);
      if (target === resolved) return all;
      const moduleRef = /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)$/.test(before);
      const fileUrl = /\bnew URL\(\s*$/.test(before) && /^\s*,\s*import\.meta\.url\b/.test(after);
      const rootRead =
        /\b(?:readFileSync|readFile|lstatSync|existsSync|statSync|readdirSync|accessSync)\(\s*$/.test(
          before,
        ) || /\b(?:join|resolve)\(\s*root\s*,\s*$/.test(before);
      // Template archive paths are a public generator contract, not checkout paths.
      // Only rewrite bare paths when the call site establishes a repository filesystem read.
      const safe = /\.[cm]?[jt]sx?$/.test(file) && (isRelative ? moduleRef || fileUrl : rootRead);
      record(offset, value, safe ? 'rewrite' : 'review');
      return safe ? quote + (isRelative ? relativeTo(file, target) : target) + quote : all;
    },
  );
  // Report unquoted, historical, shell, YAML, escaped and constructed paths for review.
  // Do not change route names, archive keys, generated paths or historical patches blindly.
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const pattern =
      /(?:^|[^\w./-])((?:\.\.\/)*templates\/(?:starter(?:-assets\.json)?|_shared|mobile-saas|api-as-a-service|internal-enterprise-tools|manifest\.json|README\.md)(?:[\w./-]*))|(?:^|[^\w./-])(platforms\/podium\/(?:ops|storage-broker|template-governance|test|fixtures)\/[\w./-]+)/g;
    for (const match of line.matchAll(pattern)) {
      const path = match[1] ?? match[2];
      if (
        !findings.some(
          (entry) => entry.line === i + 1 && (entry.path === path || entry.path.endsWith(path)),
        )
      )
        findings.push({ file, line: i + 1, path, kind: 'review' });
    }
  }
  return { updated, findings };
}

export function audit(root, { rewrite = false } = {}) {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const files = new Map();
  const skipped = [];
  for (const file of tracked) {
    if (ignored.has(file)) continue;
    const path = resolve(root, file);
    if (!lstatSync(path).isFile()) {
      skipped.push(file);
      continue;
    }
    const bytes = readFileSync(path);
    if (bytes.includes(0)) {
      skipped.push(file);
      continue;
    }
    try {
      files.set(file, textDecoder.decode(bytes));
    } catch {
      skipped.push(file);
    }
  }
  const { aliases, wrappers } = discoverWrappers(files);
  const wrapperFiles = new Set(wrappers.map(({ file }) => file));
  const findings = [];
  const changed = [];
  for (const [file, content] of files) {
    if (wrapperFiles.has(file)) continue;
    const result = inspectFile(file, content, aliases);
    if (rewrite && result.updated !== content) {
      writeFileSync(resolve(root, file), result.updated);
      changed.push(file);
    }
    findings.push(...result.findings);
  }
  return {
    trackedFiles: tracked.length,
    scannedTextFiles: files.size,
    skipped,
    rootTemplateAlias: tracked.includes('templates'),
    retiredSourceEntries: tracked.filter(
      (file) => Object.hasOwn(sourceAliases, file.slice(podium.length)) && file.startsWith(podium),
    ),
    legacyEntries: tracked.filter((file) =>
      legacyDirectories.some(
        (directory) => file === podium + directory || file.startsWith(podium + directory + '/'),
      ),
    ),
    wrappers,
    changed,
    findings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.some((arg) => !['--rewrite', '--check'].includes(arg)) || args.length > 1)
    throw Error('Usage: node scripts/podium-layout-audit.mjs [--rewrite|--check]');
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const report = audit(root, { rewrite: args.includes('--rewrite') });
  console.log(JSON.stringify(report, null, 2));
  if (
    args.includes('--check') &&
    (report.rootTemplateAlias ||
      report.legacyEntries.length ||
      report.retiredSourceEntries.length ||
      report.wrappers.length ||
      report.findings.some(({ kind }) => kind === 'rewrite'))
  )
    process.exitCode = 1;
}
