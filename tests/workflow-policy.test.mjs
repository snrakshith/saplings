import { test } from 'vitest';
import assert from 'node:assert/strict';
import { checkWorkflowSource } from '../scripts/workflow-policy.mjs';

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
    '    pnpm install --no-frozen-lockfile',
    '  - run: pnpm install --frozen-lockfile=false',
    '  # pnpm install',
  ].join('\n');
  assert.equal(checkWorkflowSource(source, 'ci.yml').length, 5);
});
