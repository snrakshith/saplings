import { createInfisicalPlan, type InfisicalBinding } from './infisical.js';
import {
  createBackupSchedulePlan,
  createManagedIngressPlan,
  type BackupScheduleInput,
  type ManagedIngressInput,
} from './operations.js';
import { createTelemetryStackPlan, type TelemetryStackInput } from './telemetry-stack.js';
import { createWorkloadPlan, type InfrastructurePlan } from './workload.js';

/** Shared CLI/SDK plan dispatcher; planning never executes a provider. */
export function createInfrastructurePlan(kind: string, input: unknown): InfrastructurePlan {
  switch (kind) {
    case 'workload':
      return createWorkloadPlan(input);
    case 'infisical':
      return createInfisicalPlan(input as InfisicalBinding);
    case 'telemetry':
      return createTelemetryStackPlan(input as TelemetryStackInput);
    case 'backup':
      return createBackupSchedulePlan(input as BackupScheduleInput);
    case 'ingress': {
      if (!input || typeof input !== 'object' || Array.isArray(input))
        throw Error('Expected workload and ingress options');
      const value = input as { workload: unknown; options: ManagedIngressInput };
      return createManagedIngressPlan(value.workload, value.options);
    }
    default:
      throw Error('Unknown infrastructure plan kind');
  }
}
