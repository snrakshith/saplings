import { readFileSync } from 'node:fs';
import { verifySourceBytes, verificationAdaptations } from '../integrity/source-integrity.mjs';
import { middlewarePilotRecords, packageMigrationRecords } from '../migration/package-migration-integrity.mjs';

const root = new URL('../../../', import.meta.url);
const bytes = path => readFileSync(new URL(path, root));
const json = path => JSON.parse(bytes(path));
const products = ['siza', 'podium', 'harbor', 'kingsman', 'pigeon', 'pulse', 'kubera'];
const categories = ['retain-pending-capability-review', 'retain-verification-input', 'retain-native-exact', 'retain-source-document', 'retain-template-payload'];
const invariant = (condition, message) => { if (!condition) throw new Error(message); };

export function verifyDisposition() {
  const register = json('sap/docs/SOURCE-DISPOSITION-REGISTER.json');
  const adapted = new Set([...verificationAdaptations, ...middlewarePilotRecords, ...packageMigrationRecords.filter(row => row.destination)].map(row => row.destination));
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
      if (verifySourceBytes(product,row,item.disposition)) adapted.delete(row.destination);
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
