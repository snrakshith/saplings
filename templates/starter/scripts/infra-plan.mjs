import { readFileSync } from 'node:fs';
import { createWorkloadPlan } from '@saplings/infra';

const [path, ...extra] = process.argv.slice(2);
if (!path || extra.length) {
  console.error('Usage: pnpm infra:plan <workload.json>');
  process.exitCode = 2;
} else {
  try {
    const plan = createWorkloadPlan(JSON.parse(readFileSync(path, 'utf8')));
    process.stdout.write(JSON.stringify(plan, null, 2) + '\n');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid workload');
    process.exitCode = 1;
  }
}
