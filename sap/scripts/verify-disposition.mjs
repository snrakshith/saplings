import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const bytes = path => readFileSync(new URL(path, root));
const json = path => JSON.parse(bytes(path));
const products = ['siza', 'podium', 'harbor', 'kingsman', 'pigeon', 'pulse', 'kubera'];
const categories = ['retain-pending-capability-review', 'retain-verification-input', 'retain-native-exact', 'retain-source-document', 'retain-template-payload'];
const invariant = (condition, message) => { if (!condition) throw new Error(message); };

export function verifyDisposition() {
  const register = json('sap/docs/SOURCE-DISPOSITION-REGISTER.json');
  const baseline = json('sap/docs/source-baseline.json');
  const changes = json('sap/docs/source-verification-adaptations.json').adaptations;
  const adapted = new Map(changes.map(row => [row.destination, row]));
  invariant(adapted.size === changes.length, 'Duplicate verification input adaptation');
  const gitBlob = content => createHash('sha1').update('blob ' + content.length + '\0').update(content).digest('hex');
  const records = new Map();
  const counts = Object.fromEntries(products.map(product => [product, Object.fromEntries(categories.map(category => [category, 0]))]));
  for (const item of register.records) {
    const key = item.product + '\0' + item.source;
    invariant(products.includes(item.product) && categories.includes(item.disposition), 'Unknown disposition: ' + item.source);
    invariant(!records.has(key), 'Duplicate disposition: ' + item.source);
    records.set(key, item);
    counts[item.product][item.disposition]++;
  }
  const active = /^sap\/(ui|server|shared)\//;
  const pending = [];
  for (const product of products) {
    for (const row of json('sap/docs/' + product + '-source-import.json').files) {
      const key = product + '\0' + row.source;
      const item = records.get(key);
      invariant(item && item.sha === row.sha && item.destination === row.destination, 'Missing or inconsistent source disposition: ' + row.source);
      invariant((row.state === 'native-exact') === (item.disposition === 'retain-native-exact'), 'Native exact classification mismatch: ' + row.source);
      if (row.state === 'native-exact') invariant(active.test(row.destination) && !row.destination.includes('/_source/'), 'Native destination is not active: ' + row.destination);
      const content = bytes(row.destination);
      const sha = gitBlob(content);
      const change = adapted.get(row.destination);
      if (change) {
        const original = baseline.products.find(p => p.id === product);
        invariant(item.disposition === 'retain-verification-input' && change.product === product && change.source === row.source, 'Only reviewed verification inputs can be adapted: ' + row.destination);
        invariant(change.originalSha === row.sha && change.originalSize === row.size && change.snapshotCommit === baseline.snapshotCommit && change.snapshotPath === original.snapshot + row.source.slice(original.original.length), 'Adaptation original provenance mismatch: ' + row.destination);
        const archived = execFileSync('git', ['show', change.snapshotCommit + ':' + change.snapshotPath], {cwd:fileURLToPath(root),maxBuffer:10*1024*1024});
        invariant(archived.length === row.size && gitBlob(archived) === row.sha, 'Historical verification input missing: ' + row.destination);
        invariant(content.length === change.adaptedSize && sha === change.adaptedSha, 'Adapted verification input mismatch: ' + row.destination);
        invariant(bytes(row.source).equals(content), 'Adapted verification fixture differs from its original product: ' + row.destination);
        adapted.delete(row.destination);
      } else {
        invariant(content.length === row.size && sha === row.sha, 'Source byte integrity failed: ' + row.destination);
      }
      if (item.disposition === 'retain-pending-capability-review') pending.push({ product, source: row.source, destination: row.destination });
      records.delete(key);
    }
  }
  invariant(records.size === 0, 'Orphaned source disposition');
  invariant(adapted.size === 0, 'Orphaned verification input adaptation');
  const total = Object.values(counts).flatMap(Object.values).reduce((sum, n) => sum + n, 0);
  invariant(total === 1550, 'Unexpected source inventory size');
  return { total, counts, pending };
}

const report = verifyDisposition();
console.log(JSON.stringify({ total: report.total, counts: report.counts, awaitingCapabilityReview: report.pending.length }, null, 2));
if (process.argv.includes('--require-complete') && report.pending.length) {
  console.error('C08-03 is not closed: retained sources still require verified capability review.');
  process.exitCode = 1;
}
