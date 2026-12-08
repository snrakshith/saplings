import type { ConsoleGrant } from './operator-policy.js';
import { environmentAllowed, scopeForProject } from './operator-policy.js';
import type { enterpriseAuthenticator } from './enterprise-auth.js';

export function resourcePermission(method: string, path: string) {
  const match = /^\/projects\/([a-z0-9][a-z0-9-]{0,39})\/(catalog-components|software-releases|applications|application-operations)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/.*)?$/.exec(path);
  if (!match) return undefined;
  const [, project, resource, , action] = match;
  const read = method === 'GET' || method === 'HEAD';
  const prefix = resource === 'catalog-components' ? 'catalog' : resource === 'software-releases' ? 'releases' : 'applications';
  const permission = read ? prefix + ':read'
    : prefix === 'catalog' && action === 'archive' ? 'catalog:archive'
    : prefix === 'releases' && match[3] ? 'releases:publish'
    : prefix + ':write';
  return { project: project!, permission };
}

/** Native resource decisions can only narrow the already verified host role and project scope. */
export async function nativeResourceAllowed(
  enterprise: ReturnType<typeof enterpriseAuthenticator> | undefined,
  actor: ConsoleGrant,
  authorization: string | undefined,
  method: string,
  path: string,
) {
  const target = resourcePermission(method, path);
  if (!target || actor.role === 'admin' || actor.machinePrincipal ||
      !actor.organizationEnforced || !enterprise?.organizationAdminEnabled) return true;
  const org = actor.platformOrganizations?.find((item) => item.projects.includes(target.project));
  if (!org || !authorization || !environmentAllowed(scopeForProject(actor, target.project), 'shared')) return false;
  try {
    const result = await enterprise.organizationOperation(authorization, org.id, {
      action: 'project-access', projectId: target.project, permission: target.permission,
    }, org.projects.filter((project) => environmentAllowed(scopeForProject(actor, project), 'shared')));
    return result.status === 200 &&
      typeof result.data === 'object' && result.data !== null &&
      (result.data as { allowed?: unknown }).allowed === true;
  } catch {
    return false;
  }
}
