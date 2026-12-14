import type { ConsoleGrant } from './operator-policy.js';
import { environmentAllowed, scopeForProject } from './operator-policy.js';
import { isDeliveryPath, canonicalDeliveryPath } from './delivery-access-policy.js';
import type { enterpriseAuthenticator } from './enterprise-auth.js';

export function resourcePermission(method: string, path: string) {
  const runtime = /^\/projects\/([a-z0-9][a-z0-9-]{0,39})\/tenants\/[^/]+\/environments\/(?:development|staging|production|test)\/delivery-platform\/runtime\/(?:flow|altair)(?:\/(?:profiles|services|dashboard|observations|preview|[a-f0-9-]{36}(?:\/(?:history|diagnostics|approve|cancel|health|reconcile|rollout))?))?\/?$/.exec(path);
  if(runtime)return {project:runtime[1]!,permission:method==='GET'||method==='HEAD'?'applications:read':'applications:write'};
  const delivery = /^\/projects\/([a-z0-9][a-z0-9-]{0,39})\/tenants\/[^/]+\/environments\/(?:development|staging|production|test)\/delivery-platform(?:\/websites(?:\/(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/(?:approve|history|select))?|previews\/pr-[1-9][0-9]{0,9}(?:\/retire)?|domains(?:\/verify)?))?)?\/?$/.exec(path);
  if (delivery) return { project: delivery[1]!, permission: method === 'GET' || method === 'HEAD' ? 'applications:read' : 'applications:write' };
  const releaseScorecard =
    /^\/projects\/([a-z0-9][a-z0-9-]{0,39})\/scorecards\/(?:development|staging|production)\/release\/[^/]+\/?$/.exec(
      path,
    );
  if (releaseScorecard) return { project: releaseScorecard[1]!, permission: 'releases:read' };
  const match =
    /^\/projects\/([a-z0-9][a-z0-9-]{0,39})\/(catalog-components|software-releases|applications|application-operations)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/.*)?$/.exec(
      path,
    );
  if (!match) return undefined;
  const [, project, resource, , action] = match;
  const read = method === 'GET' || method === 'HEAD';
  const prefix =
    resource === 'catalog-components'
      ? 'catalog'
      : resource === 'software-releases'
        ? 'releases'
        : 'applications';
  const permission = read
    ? prefix + ':read'
    : prefix === 'catalog' && action === 'archive'
      ? 'catalog:archive'
      : prefix === 'releases' && match[3]
        ? 'releases:publish'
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
  const deliveryEnvironment=/^\/projects\/[^/]+\/tenants\/[^/]+\/environments\/(development|staging|production|test)\/delivery-platform(?:\/|$)/.exec(path)?.[1];
  if(isDeliveryPath(path)) {
    if(!canonicalDeliveryPath(path)||!deliveryEnvironment||!target||actor.machinePrincipal||actor.id.startsWith('emergency:'))return false;
    // Do not silently turn a live organization-enforced delivery request into
    // a claim-only grant when the membership service is unavailable.
    if(actor.role!=='admin'&&actor.organizationEnforced&&!enterprise?.organizationAdminEnabled)return false;
  }
  const accessEnvironment=deliveryEnvironment??'shared';
  if (
    !target ||
    actor.role === 'admin' ||
    actor.machinePrincipal ||
    !actor.organizationEnforced ||
    !enterprise?.organizationAdminEnabled
  )
    return true;
  const org = actor.platformOrganizations?.find((item) => item.projects.includes(target.project));
  if (
    !org ||
    !authorization ||
    !environmentAllowed(scopeForProject(actor, target.project), accessEnvironment)
  )
    return false;
  try {
    const permissions = [target.permission];
    // Application journey returns linked release metadata AND source-derived handoff.
    // Application read is not authority to read the release through an alternate path.
    if (
      /^\/projects\/[^/]+\/applications\/[^/]+\/(?:journey|wizard(?:\/candidates|\/review)?|bind|start)\/?$/.test(
        path,
      )
    )
      permissions.push('releases:read');
    const allowedProjects = org.projects.filter((project) =>
      environmentAllowed(scopeForProject(actor, project), accessEnvironment),
    );
    for (const permission of permissions) {
      const result = await enterprise.organizationOperation(
        authorization,
        org.id,
        { action: 'project-access', projectId: target.project, permission },
        allowedProjects,
      );
      if (
        result.status !== 200 ||
        typeof result.data !== 'object' ||
        result.data === null ||
        (result.data as { allowed?: unknown }).allowed !== true
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type NativeOwner = {
  organizationId: string;
  projectId: string;
  revision: number;
  team: { id: string; name: string; revision: number };
};
export type NativeTeamPage = { items: { id: string; name: string }[]; next: string | null };
export function nativeDirectory(
  enterprise: ReturnType<typeof enterpriseAuthenticator> | undefined,
  actor: ConsoleGrant,
  authorization: string | undefined,
) {
  const enabled = !!(
    enterprise?.organizationAdminEnabled &&
    actor.organizationEnforced &&
    actor.role !== 'admin'
  );
  async function query(project: string, operation: Record<string, unknown>) {
    const org = actor.platformOrganizations?.find((item) => item.projects.includes(project));
    if (
      !enabled ||
      !enterprise ||
      !authorization ||
      !org ||
      !environmentAllowed(scopeForProject(actor, project), 'shared')
    )
      return undefined;
    try {
      const result = await enterprise.organizationOperation(
        authorization,
        org.id,
        { ...operation, projectId: project },
        org.projects.filter((id) => environmentAllowed(scopeForProject(actor, id), 'shared')),
      );
      if (result.status !== 200 || !result.data || typeof result.data !== 'object')
        return undefined;
      return { org, data: result.data };
    } catch {
      return undefined;
    }
  }
  const teamId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  const validTeam = (value: unknown): value is { id: string; name: string } =>
    !!value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string' &&
    teamId.test(value.id) &&
    'name' in value &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    value.name.length <= 100;
  return {
    enabled,
    async owner(project: string): Promise<NativeOwner | null> {
      const result = await query(project, { action: 'ownership-detail' });
      if (!result) return null;
      const row = result.data as Partial<NativeOwner>;
      if (
        row.projectId !== project ||
        row.organizationId !== result.org.id ||
        !Number.isSafeInteger(row.revision) ||
        (row.revision ?? 0) < 1 ||
        !validTeam(row.team) ||
        !Number.isSafeInteger(row.team.revision) ||
        row.team.revision < 1
      )
        return null;
      return {
        projectId: project,
        organizationId: row.organizationId,
        revision: row.revision!,
        team: { id: row.team.id, name: row.team.name, revision: row.team.revision },
      };
    },
    async search(project: string, search: string, after: string): Promise<NativeTeamPage> {
      const result = await query(project, {
        action: 'team-search',
        search,
        ...(after && { after }),
      });
      const empty = { items: [], next: null };
      if (!result) return empty;
      const page = result.data as Partial<NativeTeamPage>;
      if (
        !Array.isArray(page.items) ||
        page.items.length > 50 ||
        !page.items.every(validTeam) ||
        !(page.next === null || (typeof page.next === 'string' && teamId.test(page.next)))
      )
        return empty;
      if (
        page.items.some(
          (item, index) => item.id <= after || (index > 0 && item.id <= page.items![index - 1]!.id),
        ) ||
        (page.next !== null && page.next !== page.items.at(-1)?.id)
      )
        return empty;
      return { items: page.items.map(({ id, name }) => ({ id, name })), next: page.next };
    },
  };
}
