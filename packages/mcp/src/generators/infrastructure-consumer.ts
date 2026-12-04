import type { Catalog } from '../catalog.js';
import type { GeneratedFile } from '../types.js';

const script = `import { readFileSync } from 'node:fs';
import { createInfrastructurePlan } from '@saplings/infra';

const [path, kind = 'workload', ...extra] = process.argv.slice(2);
if (!path || extra.length) {
  console.error('Usage: pnpm infra:plan <input.json> [workload|infisical|telemetry|backup|ingress]');
  process.exitCode = 2;
} else {
  try {
    const plan = createInfrastructurePlan(kind, JSON.parse(readFileSync(path, 'utf8')));
    process.stdout.write(JSON.stringify(plan, null, 2) + '\\n');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid infrastructure input');
    process.exitCode = 1;
  }
}
`;

export function infrastructureConsumer(catalog: Catalog, name: string): GeneratedFile[] {
  let version: string;
  try {
    version = catalog.get('@saplings/infra').version;
  } catch {
    return [];
  }
  if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version))
    throw Error('Invalid infrastructure package version');
  return [
    { path: 'scripts/infra-plan.mjs', content: script },
    {
      path: 'infra/workload.example.json',
      content:
        JSON.stringify(
          {
            name: name.slice(0, 63).replace(/-+$/, ''),
            namespace: 'application',
            environment: 'staging',
            image: '',
            port: 3000,
            healthPath: '/health',
          },
          null,
          2,
        ) + '\n',
    },
  ];
}

export function addInfrastructureDependency(catalog: Catalog, content: string): string {
  const pkg = JSON.parse(content);
  pkg.devDependencies ??= {};
  pkg.devDependencies['@saplings/infra'] = catalog.get('@saplings/infra').version;
  pkg.scripts['infra:plan'] = 'node scripts/infra-plan.mjs';
  return JSON.stringify(pkg, null, 2) + '\n';
}
