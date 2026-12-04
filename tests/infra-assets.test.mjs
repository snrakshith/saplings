import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readInfrastructureAssets } from '../packages/infra/scripts/assets.mjs';
import {
  createBundledReferencePlan,
  listBundledAssets,
  loadBundledAssets,
} from '../packages/infra/dist/assets.js';
import { createKubectlRunner } from '../packages/infra/dist/node.js';

test('published asset snapshot matches canonical package assets', () => {
  const source = readInfrastructureAssets('.');
  for (const id of listBundledAssets()) assert.deepEqual(loadBundledAssets(id), source[id]);
  for (const root of ['aws', 'aws-state-bootstrap']) {
    const files = createBundledReferencePlan(root).files;
    const locks = files.filter(({ path }) => path.endsWith('/.terraform.lock.hcl'));
    assert.equal(locks.length, 1);
    assert.match(locks[0].content, /registry\.opentofu\.org\/hashicorp\/aws/);
  }
  const aws = createBundledReferencePlan('aws');
  for (const name of ['network', 'eks', 'data', 'flow-logs', 'waf', 'ec2', 'storage', 'identity'])
    assert.ok(aws.files.some(({ path }) => path.endsWith('/modules/' + name + '/main.tf')));
  assert.ok(loadBundledAssets('application-helm').some(({ path }) => path.endsWith('Chart.yaml')));
  assert.ok(loadBundledAssets('aws-state-bootstrap').some(({ path }) => path.endsWith('main.tf')));
  assert.throws(() => loadBundledAssets('../secret'));
});

test('node runner bounds output, errors and deadline without a shell', async () => {
  const options = {
    binary: process.execPath,
    kubeconfig: process.execPath,
    timeoutMs: 2000,
    maxOutputBytes: 1024,
  };
  const run = createKubectlRunner(options);
  assert.deepEqual(await run(['-e', 'process.stdout.write("ok")']), { stdout: 'ok' });
  await assert.rejects(run(['-e', 'process.exit(3)']), /failed/);
  await assert.rejects(run(['-e', 'process.stdout.write("x".repeat(4096))']), /output limit/);
  const bounded = createKubectlRunner({ ...options, timeoutMs: 100 });
  await assert.rejects(bounded(['-e', 'setTimeout(() => {}, 5000)']), /deadline/);
  assert.throws(() => createKubectlRunner({ ...options, binary: 'kubectl' }));
});
