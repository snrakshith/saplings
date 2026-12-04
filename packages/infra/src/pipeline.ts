import type { PipelineProfile } from '@saplings/types/infra';
export type { PipelineProfile } from '@saplings/types/infra';

import type { InfrastructurePlan } from './workload.js';

/** Fixed, read-only CI profiles. No untrusted command interpolation or deployment credentials. */
export function createPipelinePlan(profile: PipelineProfile = 'pnpm'): InfrastructurePlan {
  if (profile !== 'npm' && profile !== 'pnpm') throw Error('Unknown pipeline profile');
  const setup =
    profile === 'pnpm'
      ? '      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115\n'
      : '';
  const commands =
    profile === 'pnpm'
      ? [
          'pnpm install --frozen-lockfile',
          'pnpm audit --prod --audit-level=high',
          'pnpm test',
          'pnpm run build',
        ]
      : ['npm ci', 'npm audit --omit=dev --audit-level=high', 'npm test'];
  const content = `name: CI
on: [push, pull_request]
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
${setup}      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1
        with:
          node-version: '22'
${commands.map((command) => '      - run: ' + command).join('\n')}
`;
  return {
    files: [{ path: '.github/workflows/ci.yml', content }],
    commands: [],
    notes: [
      'Requires a committed lockfile and project scripts; pnpm also requires packageManager.',
      'This is a least-privilege CI/SCA baseline, not a complete DevSecOps or release pipeline.',
      'Configure independent SAST, DAST, container and IaC scanning and approved release gates.',
    ],
  };
}
