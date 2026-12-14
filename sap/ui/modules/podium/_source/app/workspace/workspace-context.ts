import type {
  ConsoleSession,
  ConsoleWorkspaceContext,
  ProjectSummary,
} from '@saplings/types/console';
import { environments } from '../../../environments.js';

export function workspaceEnvironments(operator: ConsoleSession, projectId?: string): string[] {
  const scoped =
    projectId &&
    operator.projectEnvironments &&
    Object.hasOwn(operator.projectEnvironments, projectId)
      ? operator.projectEnvironments[projectId]
      : undefined;
  return [...environments, 'shared', 'default'].filter(
    (environment) =>
      (!operator.environments || operator.environments.includes(environment)) &&
      (!scoped || scoped.includes(environment)),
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
      project &&
      project.id === candidate.projectId &&
      typeof candidate.environment === 'string' &&
      workspaceEnvironments(operator, project.id).includes(candidate.environment)
        ? candidate.environment
        : '',
  };
}

export function validProjectPreferences(
  projects: ProjectSummary[],
  operator: ConsoleSession,
  saved: unknown,
): Record<string, string> {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
  return Object.fromEntries(
    Object.entries(saved).filter(
      ([key, value]) =>
        typeof value === 'string' &&
        projects.some((project) => project.id === key) &&
        workspaceEnvironments(operator, key).includes(value),
    ),
  );
}

export function projectEnvironment(
  projects: ProjectSummary[],
  operator: ConsoleSession,
  projectId: string,
  preferences: Record<string, string>,
): string {
  if (!projects.some((project) => project.id === projectId)) return '';
  const allowed = workspaceEnvironments(operator, projectId);
  const saved = Object.hasOwn(preferences, projectId) ? preferences[projectId] : '';
  return allowed.includes(saved) ? saved : allowed.includes('shared') ? 'shared' : '';
}
