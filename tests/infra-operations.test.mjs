import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createMonitoringPlan, createPipelinePlan } from '../packages/infra/dist/index.js';

test('monitoring plans use scoped selectors and explicit operator prerequisites', () => {
  const input = {
    name: 'api',
    namespace: 'sample',
    environment: 'production',
    image: 'example.invalid/api@sha256:' + 'a'.repeat(64),
    healthPath: '/health',
    port: 3000,
  };
  const plan = createMonitoringPlan(input);
  assert.equal(plan.files.length, 2);
  const monitor = JSON.parse(plan.files[0].content);
  assert.deepEqual(monitor.spec.namespaceSelector.matchNames, ['sample']);
  assert.equal(monitor.spec.endpoints[0].port, 'http');
  assert.throws(() => createMonitoringPlan(input, 'https://example.invalid'));
});

test('pipeline profiles preserve least privilege and immutable installation', () => {
  const npm = createPipelinePlan('npm').files[0].content;
  const pnpm = createPipelinePlan('pnpm').files[0].content;
  assert.match(npm, /npm ci/);
  assert.match(pnpm, /pnpm install --frozen-lockfile/);
  for (const workflow of [npm, pnpm]) {
    assert.match(workflow, /contents: read/);
    assert.match(workflow, /persist-credentials: false/);
    assert.doesNotMatch(workflow, /pull_request_target|id-token: write/);
  }
  assert.throws(() => createPipelinePlan('unknown'));
});
