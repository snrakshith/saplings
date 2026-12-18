import { test } from 'vitest';
import assert from 'node:assert/strict';
import { checkWorkflowSource, checkWorkflowTriggers } from '../scripts/workflow-policy.mjs';

test('workflow policy accepts pinned and local actions with explicit frozen installs', () => {
  const sha = 'a'.repeat(40);
  assert.deepEqual(
    checkWorkflowSource(
      `steps:\n  - uses: actions/checkout@${sha} # version\n  - uses: './local-action'\n  - run: pnpm install --frozen-lockfile`,
      'ci.yml',
    ),
    [],
  );
});

test('workflow policy rejects mutable refs and missing or negated frozen flags', () => {
  const source = [
    '  - uses: actions/checkout@v7',
    '  - uses: "actions/setup-node@main"',
    '  - run: pnpm install',
    '    run: pnpm install',
    '    pnpm install --no-frozen-lockfile',
    '  - run: pnpm install --frozen-lockfile=false',
    '  # pnpm install',
  ].join('\n');
  assert.equal(checkWorkflowSource(source, 'ci.yml').length, 6);
});

test('workflow triggers permit main PR checks and explicit manual operations', () => {
  const source = 'on:\n  pull_request:\n    branches: [main]\n  workflow_dispatch:\n\njobs:\n';
  assert.deepEqual(checkWorkflowTriggers(source, 'ci.yml'), []);
});

test('workflow trigger policy rejects push, develop PRs, path filters and unapproved schedules', () => {
  for (const source of [
    'on:\n  push:\n    branches: [main]\n',
    'on:\n  pull_request:\n    branches: [develop]\n',
    'on:\n  pull_request:\n    branches: [main]\n    paths:\n      - docs/**\n',
    'on:\n  schedule:\n    - cron: "0 0 * * *"\n',
    'on: [push, pull_request]\n',
  ]) {
    assert.ok(checkWorkflowTriggers(source, 'ci.yml').length > 0, source);
  }
});

test('npm release alone may trigger on unfiltered pushes to main', () => {
  const allowed = 'on:\n  push:\n    branches: [main]\n  workflow_dispatch:\n\njobs:\n';
  assert.deepEqual(checkWorkflowTriggers(allowed, 'npm-release.yml'), []);
  assert.ok(checkWorkflowTriggers(allowed, 'ci.yml').length > 0);
  for (const source of [
    allowed.replace('[main]', '[main, develop]'),
    allowed.replace('branches: [main]', 'tags: [v*]'),
    allowed.replace('branches: [main]', 'branches: [main]\n    paths: [packages/**]'),
    allowed.replace('  workflow_dispatch:', '  pull_request:\n    branches: [main]'),
  ]) {
    assert.ok(checkWorkflowTriggers(source, 'npm-release.yml').length > 0, source);
  }
});
