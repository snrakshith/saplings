import type { Catalog } from '../catalog.js';
import type { GeneratedFile } from '../types.js';

const script = "import { readFileSync } from 'node:fs';\nimport { createWorkloadPlan } from '@saplings/infra';\n\nconst [path, ...extra] = process.argv.slice(2);\nif (!path || extra.length) {\n  console.error('Usage: pnpm infra:plan <workload.json>');\n  process.exitCode = 2;\n} else {\n  try {\n    const plan = createWorkloadPlan(JSON.parse(readFileSync(path, 'utf8')));\n    process.stdout.write(JSON.stringify(plan, null, 2) + '\\n');\n  } catch (error) {\n    console.error(error instanceof Error ? error.message : 'Invalid workload');\n    process.exitCode = 1;\n  }\n}\n";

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
