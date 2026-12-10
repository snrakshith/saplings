/** Explicit isolated-checkout regression and evidence runner. No live provider calls or sign-off. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
if (process.argv.slice(2).join(' ') !== '--confirm-isolated-checkout')
  throw Error('Use a clean, isolated checkout and --confirm-isolated-checkout.');
function git(...args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 10000 });
  if (result.status !== 0) throw Error('Git identity unavailable.');
  return result.stdout.trim();
}
const commit = git('rev-parse', 'HEAD');
if (!/^[a-f0-9]{40}$/.test(commit) || git('status', '--porcelain'))
  throw Error('Clean checkout required.');
const env = {
  ...process.env,
  SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING: '0',
  SAPLINGS_CONSOLE_PROJECT_BACKGROUND_LIVE: '0',
};
const steps = [
  ['workspace-build', ['run', 'build:all']],
  ['workspace-regression', ['test']],
  ['provisioning-node', ['--filter', '@saplings/console', 'test:project-self-service']],
  ['provisioning-browser', ['--filter', '@saplings/console', 'test:project-self-service:browser']],
  ['legacy-console-browser', ['exec', 'node', 'console/test/browser.mjs']],
  ['golden-path-browser', ['exec', 'node', 'console/test/golden-path-browser.mjs']],
];
const results = [];
let blocked = false;
for (const [name, args] of steps) {
  if (blocked) {
    results.push({ name, status: 'not-run', durationMs: 0 });
    continue;
  }
  const start = Date.now();
  // Child output to stderr keeps the stdout evidence record machine-readable.
  const result = spawnSync('pnpm', args, {
    cwd: root,
    env,
    stdio: ['ignore', 2, 2],
    timeout: 1800000,
    shell: false,
  });
  const status = result.status === 0 ? 'passed' : 'failed';
  results.push({ name, status, durationMs: Date.now() - start });
  if (name === 'workspace-build' && status !== 'passed') blocked = true;
}
const unchanged = git('rev-parse', 'HEAD') === commit && !git('status', '--porcelain');
console.log(
  JSON.stringify(
    {
      schema: 'saplings-project-self-service-regression-v1',
      commit,
      unchanged,
      results,
      liveQualification: 'parked',
      releaseSignoff: 'not-approved',
    },
    null,
    2,
  ),
);
if (!unchanged || results.some((result) => result.status !== 'passed')) process.exitCode = 1;
