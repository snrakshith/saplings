import { readFileSync } from 'node:fs';
import { createInfrastructurePlan } from '@saplings/infra';

const [path, kind = 'workload', ...extra] = process.argv.slice(2);
if (!path || extra.length) {
  console.error(
    'Usage: pnpm infra:plan <input.json> [workload|infisical|telemetry|backup|ingress]',
  );
  process.exitCode = 2;
} else {
  try {
    const plan = createInfrastructurePlan(kind, JSON.parse(readFileSync(path, 'utf8')));
    process.stdout.write(JSON.stringify(plan, null, 2) + '\n');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid infrastructure input');
    process.exitCode = 1;
  }
}
