import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createIsolatedHostOperation } from '../../../../packages/mcp/dist/isolated-host-operation.js';
import { createBatch9McpGuard } from '../../../../packages/mcp/dist/batch-9-guard.js';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'saplings-isolated-host-'));
  t.onTestFinished(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'host.mjs');
  await writeFile(
    path,
    "export const echo=input=>({input,pid:process.pid,secret:process.env.SAPLINGS_TEST_SECRET??null});\nexport function blocked(){while(true){}}\nexport function bad(){throw Error('secret');}\n",
  );
  return pathToFileURL(path);
}
test('runs trusted module in separate process with explicit environment', async (t) => {
  const module = await fixture(t);
  const run = createIsolatedHostOperation({
    module,
    exportName: 'echo',
    env: { SAPLINGS_TEST_SECRET: 'explicit' },
  });
  const result = await run({ value: 42 });
  assert.deepEqual(result.input, { value: 42 });
  assert.notEqual(result.pid, process.pid);
  assert.equal(result.secret, 'explicit');
  assert.equal(
    (await createIsolatedHostOperation({ module, exportName: 'echo' })({})).secret,
    null,
  );
});
test('kills blocking noncooperative child on external cancellation', async (t) => {
  const module = await fixture(t),
    run = createIsolatedHostOperation({ module, exportName: 'blocked', timeoutMs: 3000 });
  const controller = new AbortController();
  const promise = run(null, controller.signal);
  const timer = setTimeout(() => controller.abort(), 300);
  t.onTestFinished(() => clearTimeout(timer));
  await assert.rejects(promise, /cancelled/);
});
test('deadline bounds isolated child and guard never authorizes mutation from arguments', async (t) => {
  const module = await fixture(t),
    run = createIsolatedHostOperation({ module, exportName: 'blocked', timeoutMs: 300 });
  await assert.rejects(run(null), /timed out/);
  const guard = createBatch9McpGuard();
  let dispatched = false;
  await assert.rejects(
    guard.run('invoke_host_plugin', { confirm: true }, () => {
      dispatched = true;
      return run(null);
    }),
    /confirmation/,
  );
  assert.equal(dispatched, false);
});
test('rejects invalid module and suppresses child error details', async (t) => {
  const module = await fixture(t);
  assert.throws(
    () => createIsolatedHostOperation({ module: new URL('https://example.invalid/tool.js') }),
    /configuration/,
  );
  await assert.rejects(
    createIsolatedHostOperation({ module, exportName: 'bad' })(null),
    /operation failed/,
  );
});
