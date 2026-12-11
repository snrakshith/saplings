import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const podium = 'platforms/podium/';
const templatePath = /^templates(?:\/(?:starter|_shared|mobile-saas|api-as-a-service|internal-enterprise-tools|manifest\.json|starter-assets\.json|README\.md)(?:\/|$)|\/$|$)/;
const textDecoder = new TextDecoder('utf-8', { fatal: true });
const legacyDirectories = ['ops', 'storage-broker', 'template-governance', 'test', 'fixtures'];
const ignored = new Set(['scripts/podium-layout-audit.mjs', 'tests/podium-layout-audit.test.mjs']);
const relativeTo = (file, target) => {
  const result = posix.relative(posix.dirname(file), target);
  return result.startsWith('.') ? result : './' + result;
};

export function discoverWrappers(files) {
  const aliases = new Map();
  const wrappers = [];
  for (const [file, content] of files) {
    if (!file.startsWith(podium) || file.includes('/templates/')) continue;
    const match = content.match(
      /^\/\/ (?:Compatibility|Stable module) entry point;[^\n]*\n(?:export \* from |import )['"](\.\.?\/[^'"\n]+)['"];\s*$/,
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
  const updated = content.replace(/(['"])((?:\.{1,2}\/)?[A-Za-z0-9_./@-]+)\1/g, (all, quote, value, offset) => {
    const before = content.slice(Math.max(0, offset - 120), offset);
    const after = content.slice(offset + all.length, offset + all.length + 100);
    const isRelative = value.startsWith('./') || value.startsWith('../');
    const resolved = isRelative ? posix.normalize(posix.join(posix.dirname(file), value)) : value;
    const target = canonical(resolved, aliases);
    if (target === resolved) return all;
    const moduleRef = /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)$/.test(before);
    const fileUrl = /\bnew URL\(\s*$/.test(before) && /^\s*,\s*import\.meta\.url\b/.test(after);
    const rootRead = /\b(?:readFileSync|readFile|lstatSync|existsSync|statSync|readdirSync|accessSync)\(\s*$/.test(before) || /\b(?:join|resolve)\(\s*root\s*,\s*$/.test(before);
    // Template archive paths are a public generator contract, not checkout paths.
    // Only rewrite bare paths when the call site establishes a repository filesystem read.
    const safe = /\.[cm]?[jt]sx?$/.test(file) && (isRelative ? moduleRef || fileUrl : rootRead);
    record(offset, value, safe ? 'rewrite' : 'review');
    return safe ? quote + (isRelative ? relativeTo(file, target) : target) + quote : all;
  });
  // Report unquoted, historical, shell, YAML, escaped and constructed paths for review.
  // Do not change route names, archive keys, generated paths or historical patches blindly.
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const pattern = /(?:^|[^\w./-])((?:\.\.\/)*templates\/(?:starter(?:-assets\.json)?|_shared|mobile-saas|api-as-a-service|internal-enterprise-tools|manifest\.json|README\.md)(?:[\w./-]*))|(?:^|[^\w./-])(platforms\/podium\/(?:ops|storage-broker|template-governance|test|fixtures)\/[\w./-]+)/g;
    for (const match of line.matchAll(pattern)) {
      const path = match[1] ?? match[2];
      if (!findings.some((entry) => entry.line === i + 1 && (entry.path === path || entry.path.endsWith(path))))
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
    legacyEntries: tracked.filter((file) =>
      legacyDirectories.some((directory) =>
        file === podium + directory || file.startsWith(podium + directory + '/'),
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
      report.wrappers.length ||
      report.findings.some(({ kind }) => kind === 'rewrite'))
  )
    process.exitCode = 1;
}
