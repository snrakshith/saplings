import type {
  ConsoleSession,
  ConsoleWorkspaceContext,
  ProjectSummary,
} from '@saplings/types/console';
import { environments } from '../../environments.js';

export function workspaceEnvironments(operator: ConsoleSession): string[] {
  return [...environments, 'shared', 'default'].filter(
    (environment) => !operator.environments || operator.environments.includes(environment),
  );
}

/** Revalidate persisted selection against the currently authenticated inventory and grant. */
export function restoreWorkspaceContext(
  projects: ProjectSummary[],
  operator: ConsoleSession,
  saved: unknown,
): ConsoleWorkspaceContext {
  const candidate =
    saved && typeof saved === 'object' ? (saved as Partial<ConsoleWorkspaceContext>) : {};
  const project = projects.find((item) => item.id === candidate.projectId) ?? projects[0];
  const tenant =
    project?.tenants.find((item) => item.id === candidate.tenantId) ?? project?.tenants[0];
  return {
    projectId: project?.id ?? '',
    tenantId: tenant?.id,
    environment:
      typeof candidate.environment === 'string' &&
      workspaceEnvironments(operator).includes(candidate.environment)
        ? candidate.environment
        : '',
  };
}
