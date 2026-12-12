import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../../..', import.meta.url));
const testDir = 'platforms/podium/tests/';
const nodeTests = (...files) => ['--test', ...files.map(f => testDir + f)];
// Fixed repository-local commands, not caller-supplied shell or target arguments.
// These are development checks; a passing fixture never implies native qualification.
export const checks = Object.freeze([
  { task: 'PFA-12-02', id: 'identity-browser', args: [testDir + 'browser-identity.mjs'] },
  { task: 'PFA-12-03', id: 'tenant-boundaries', args: nodeTests('delivery-scope.test.mjs', 'runtime-scope-constraints.test.mjs', 'website-delivery.test.mjs', 'runtime-delivery.test.mjs') },
  { task: 'PFA-12-04', id: 'secret-boundaries', args: nodeTests('delivery-secret-bindings.test.mjs', 'provider-diagnostics.test.mjs', 'provider-observation.test.mjs') },
  { task: 'PFA-12-05', id: 'sandbox-contract', args: nodeTests('build-archive.test.mjs', 'artifact-bindings.test.mjs') },
  { task: 'PFA-12-06', id: 'sbom-contract', args: ['--test', 'tests/podium-delivery-sbom.test.mjs', 'platforms/podium/tools/acceptance/flow-altair/sbom-gate.suite.mjs'] },
  { task: 'PFA-12-07', id: 'artifact-attestation', args: nodeTests('delivery-native.test.mjs', 'batch-28-attestation.test.mjs') },
  { task: 'PFA-12-08', id: 'provider-boundaries', args: nodeTests('container-provider-profile.test.mjs', 'provisioner-identity.test.mjs', 'delivery-native.test.mjs') },
  { task: 'PFA-12-09', id: 'operator-contracts', args: nodeTests('mongo-provisioner.test.mjs', 'postgres-storage-evidence.test.mjs', 'parallel-altair-start.test.mjs') },
  { task: 'PFA-12-11', id: 'restore-contract', args: [...nodeTests('parallel-altair-start.test.mjs', 'runtime-delivery.test.mjs'), 'platforms/podium/tools/acceptance/flow-altair/journal-drill.suite.mjs'] },
  { task: 'PFA-12-12', id: 'capacity-contract', args: [...nodeTests('parallel-qualification-start.test.mjs', 'runtime-worker-safety.test.mjs', 'worker-lanes.test.mjs'), 'platforms/podium/tools/acceptance/flow-altair/journal-drill.suite.mjs'] },
  { task: 'PFA-12-15', id: 'evidence-gates', args: ['--test', 'platforms/podium/tools/acceptance/flow-altair/qualification-runner.suite.mjs', 'platforms/podium/tools/acceptance/flow-altair/release-gate.suite.mjs'] },
].map(row => Object.freeze({ ...row, args: Object.freeze(row.args) })));

export function summarizeChecks(commit, results) {
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit) || !Array.isArray(results)) throw Error('Invalid check identity');
  const byId = new Map();
  for (const r of results) {
    if (!r || !checks.some(c => c.id === r.id) || byId.has(r.id) ||
        !['pass', 'fail', 'blocked'].includes(r.outcome) ||
        !Number.isSafeInteger(r.durationMs) || r.durationMs < 0) throw Error('Invalid check result');
    byId.set(r.id, { id: r.id, outcome: r.outcome, durationMs: r.durationMs });
  }
  const rows = checks.map(c => ({ task: c.task, ...(byId.get(c.id) ?? { id: c.id, outcome: 'blocked', durationMs: 0 }) }));
  return { schema: 'saplings-pfa-t10-development-v1', commit, mode: 'fixture', results: rows,
    developmentGatePassed: rows.every(r => r.outcome === 'pass'), productionQualified: false };
}

export function runDevelopmentChecks(commit, execute) {
  const results = checks.map(c => {
    const started = Date.now();
    let outcome = 'blocked';
    try {
      const status = execute(c.args);
      if (status === 0) outcome = 'pass';
      else if (Number.isInteger(status)) outcome = 'fail';
    } catch { /* fixed blocked status only */ }
    return { id: c.id, outcome, durationMs: Math.max(0, Date.now() - started) };
  });
  return summarizeChecks(commit, results);
}

function main() {
  if (process.argv.length !== 3 || process.argv[2] !== '--confirm-local-fixtures') throw Error('Explicit local fixture confirmation required');
  const rev = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 5000 });
  if (rev.status !== 0) throw Error('Checkout identity unavailable');
  // Only the local runtime/tool lookup settings are inherited; do not pass cloud credentials.
  const env = Object.fromEntries(['PATH', 'HOME', 'USERPROFILE', 'SystemRoot', 'TMPDIR', 'TMP', 'TEMP', 'PLAYWRIGHT_BROWSERS_PATH', 'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'].filter(k => process.env[k] !== undefined).map(k => [k, process.env[k]]));
  const report = runDevelopmentChecks(rev.stdout.trim(), args => {
    const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'ignore', timeout: 180000 });
    return result.error ? null : result.status;
  });
  const out = resolve(root, 'quality-results');
  mkdirSync(out, { recursive: true });
  const bytes = JSON.stringify(report, null, 2) + '\n';
  writeFileSync(resolve(out, 'podium-t10-development.json'), bytes);
  writeFileSync(resolve(out, 'podium-t10-development.json.sha256'), createHash('sha256').update(bytes).digest('hex') + '\n');
  console.log(JSON.stringify(report));
  if (!report.developmentGatePassed) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch { console.error('T10 local qualification failed.'); process.exitCode = 1; }
}
