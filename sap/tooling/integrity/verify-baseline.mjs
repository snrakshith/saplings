import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { verifyMiddlewareAdoptionSource } from './middleware-adoption-integrity.mjs';
import { verifyPackageMigrationSource } from '../migration/package-migration-integrity.mjs';

const cwd = fileURLToPath(new URL('../../../', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../../docs/source-baseline.json', import.meta.url), 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const invariant = (condition, message) => { if (!condition) throw new Error(message); };
const entries = (revision, recursive = false) => new Map(git('ls-tree', ...(recursive ? ['-r'] : []), '-z', revision).split('\0').filter(Boolean).map((line) => {
  const separator = line.indexOf('\t');
  return [line.slice(separator + 1), line.slice(0, separator)];
}));
const tree = (revision, path) => git('rev-parse', revision + ':' + path);

// The baseline records historical inputs; the comparison base defaults to the
// original main commit and can be set to a new main merge-base after a rebase.
const ongoing = process.argv.includes('--ongoing');
const comparison = process.argv.slice(2).find(value => !value.startsWith('--')) ?? manifest.baseline;
const adaptations = JSON.parse(readFileSync(new URL('../docs/source-verification-adaptations.json', import.meta.url), 'utf8')).adaptations;
const reviewed = new Map(adaptations.map(row => [row.source, row]));
invariant(reviewed.size === adaptations.length, 'Duplicate source verification adaptation');
try {
  git('cat-file', '-e', manifest.baseline + '^{commit}');
  git('cat-file', '-e', manifest.snapshotCommit + '^{commit}');
  git('cat-file', '-e', comparison + '^{commit}');
} catch {
  throw new Error('Baseline history unavailable. Fetch the original commits and use a non-shallow checkout.');
}
invariant(git('merge-base', comparison, 'HEAD') === git('rev-parse', comparison), 'Comparison base is not an ancestor of HEAD');
const originalRoot = entries(comparison, true);
const currentRoot = entries('HEAD', true);
// The only infrastructure exception is the standalone SAP qualification workflow.
for (const entries of [originalRoot, currentRoot]) {
  for (const path of entries.keys()) {
    if (path.startsWith('sap/') || path === '.github/workflows/sap-qualification.yml') entries.delete(path);
  }
}
// The original migration-only check remains the default. Ongoing repository
// PRs may change independent packages and workflows after migration; the
// historical product snapshots and current original product trees remain protected.
if (!ongoing) {
  invariant(originalRoot.size === currentRoot.size, 'Unexpected root additions or removals outside sap/');
  for (const [path, value] of originalRoot) invariant(currentRoot.get(path) === value, 'Original path changed: ' + path);
}

for (const product of manifest.products) {
  invariant(tree(manifest.baseline, product.original) === product.tree, 'Historical source mismatch: ' + product.id);
  invariant(tree(manifest.snapshotCommit, product.snapshot) === product.tree, 'Historical copy mismatch: ' + product.id);
  const original = tree(comparison, product.original);
  if (tree('HEAD', product.original) !== original) {
    invariant(ongoing, 'Original product changed: ' + product.id);
    const before = [...originalRoot].filter(([path]) => path.startsWith(product.original + '/'));
    const after = [...currentRoot].filter(([path]) => path.startsWith(product.original + '/'));
    invariant(before.length === after.length, 'Original product file inventory changed: ' + product.id);
    for (const [path, value] of before) {
      if (currentRoot.get(path) === value) continue;
      // Only hash-pinned SDK package import and manifest rewrites are allowed.
      const previousSha = value.split(' ')[2];
      const currentValue = currentRoot.get(path);
      const currentSha = currentValue?.split(' ')[2];
      if (currentValue && (verifyMiddlewareAdoptionSource(path, previousSha, currentSha) || verifyPackageMigrationSource(path, previousSha, currentSha))) {
        invariant(currentValue === value.replace(previousSha, currentSha), 'Package migration changed file mode or type: ' + path);
        continue;
      }
      const row = reviewed.get(path);
      invariant(row && row.product === product.id, 'Unreviewed original product change: ' + path);
      invariant(row.snapshotCommit === manifest.snapshotCommit && tree(row.snapshotCommit, row.snapshotPath) === row.originalSha, 'Original reviewed fixture missing: ' + path);
      invariant(tree(comparison, path) === row.originalSha && tree('HEAD', path) === row.adaptedSha, 'Reviewed fixture hash mismatch: ' + path);
      invariant(currentRoot.get(path) === value.replace(row.originalSha, row.adaptedSha), 'Reviewed fixture mode or type changed: ' + path);
    }
  }
}
for (const path of manifest.excluded) {
  invariant(tree('HEAD', path) === tree(comparison, path), 'Excluded product changed: ' + path);
}
const sapPaths = git('ls-tree', '--name-only', 'HEAD:sap').split('\n');
for (const forbidden of ['reference', 'legacy', 'atlas', 'apps', 'platforms', 'ports']) {
  invariant(!sapPaths.includes(forbidden), 'Duplicate or excluded runtime tree: sap/' + forbidden);
}
console.log('SAP source baseline verified: seven historical product trees, exact reviewed ongoing fixture adaptations, no duplicate source roots.');
