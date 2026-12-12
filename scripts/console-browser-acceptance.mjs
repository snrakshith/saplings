import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

const suites = [
  ['developer-customer', 'platforms/podium/tests/browser.mjs'],
  ['console-ux', 'platforms/podium/tests/ux-browser.mjs'],
  ['browser-identity', 'platforms/podium/tests/browser-identity.mjs'],
  ['starter-operator', 'platforms/podium/templates/starter/frontend/test/starter-browser.mjs'],
  ['generated-application', 'packages/mcp/tests/browser.mjs'],
  ['offline-recovery', 'tests/offline-browser.mjs'],
  ['mock-payments', 'platforms/podium/templates/starter/backend/test/cashfree.mjs'],
  ['platform-failures', 'platforms/podium/templates/starter/backend/test/platform-config.mjs'],
];
const results = [];
mkdirSync('quality-results', { recursive: true });
for (const [name, file] of suites) {
  const start = performance.now();
  console.log('Starting browser acceptance suite: ' + name);
  const result = spawnSync(process.execPath, [file], { stdio: 'inherit', timeout: 180000 });
  if (result.status !== 0 || result.error)
    console.error(
      'Browser suite failed:',
      name,
      result.error?.message ?? result.signal ?? result.status,
    );
  results.push({
    name,
    status: result.status === 0 && !result.error ? 'passed' : 'failed',
    durationMs: Math.round(performance.now() - start),
    exitCode: result.status,
    signal: result.signal ?? null,
  });
  writeFileSync(
    'quality-results/console-browser-acceptance.json',
    JSON.stringify(
      {
        schema: 'saplings-console-acceptance-v1',
        commit: process.env.GITHUB_SHA ?? null,
        results,
      },
      null,
      2,
    ) + '\n',
  );
}
if (results.some((result) => result.status !== 'passed')) process.exitCode = 1;
