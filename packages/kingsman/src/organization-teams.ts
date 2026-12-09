import { organizationAuditCorrelation } from './organization-audit-context.js';
import { randomUUID } from 'node:crypto';
import { IdentityError } from './config.js';
import { AccessService } from './saas-access.js';
import type { IdentityStore, RealmUser } from './types.js';

type Organization = { id: string; ownerId: string; members: Record<string, string> };
type Binding = { userId: string; roleId: string | null; expiresAt?: number; requestId?: string };
type AccessRequest = {
  id: string;
  organizationId: string;
  teamId: string;
  teamRevision: number;
  requester: string;
  reason: string;
  status: 'pending' | 'approved' | 'denied' | 'revoked';
  revision: number;
  expiresAt: number;
  decidedBy?: string;
};
const requests = 'platform-organization-access-requests';
const permissionRequests = 'platform-project-permission-requests';
type PermissionRequest = {
  id: string;
  organizationId: string;
  projectId: string;
  requester: string;
  permission: string;
  reason: string;
  ownershipRevision: number;
  bindingRevision: number;
  status: 'pending' | 'approved' | 'denied' | 'revoked';
  revision: number;
  expiresAt: number;
  decidedBy?: string;
};
const activeBinding = (binding: Binding, now: number) =>
  binding.expiresAt === undefined || binding.expiresAt > now;
type Team = {
  id: string;
  organizationId: string;
  name: string;
  projects: string[];
  members: Binding[];
  revision: number;
  archived: boolean;
  requestable?: boolean;
};
type CustomRole = {
  id: string;
  organizationId: string;
  name: string;
  permissions: string[];
  revision: number;
  archived: boolean;
};
const teams = 'platform-organization-teams';
const roles = 'platform-organization-roles';
const permissions = [
  'teams:read',
  'teams:rename',
  'ownership:read',
  'catalog:read',
  'catalog:write',
  'catalog:archive',
  'releases:read',
  'releases:write',
  'releases:publish',
  'applications:read',
  'applications:write',
] as const;
const resourcePermissions = new Set<string>(permissions.slice(3));
const projectRoles = 'platform-project-role-bindings';
type ProjectRole = {
  id: string;
  organizationId: string;
  projectId: string;
  userId: string;
  roleId: string | null;
  deny: string[];
  revision: number;
  revoked: boolean;
};
const ownership = 'platform-project-ownership';
type ProjectOwnership = {
  id: string;
  organizationId: string;
  projectId: string;
  teamId: string;
  revision: number;
};
const actions = new Set([
  'teams',
  'team-create',
  'ownership-list',
  'ownership-detail',
  'team-search',
  'team-access-review',
  'project-access',
  'project-access-review',
  'project-role-list',
  'project-permission-list',
  'project-permission-request',
  'project-permission-approve',
  'project-permission-deny',
  'project-permission-revoke',
  'project-role-set',
  'project-role-revoke',
  'ownership-assign',
  'team-rename',
  'team-projects',
  'team-archive',
  'team-member-set',
  'team-member-remove',
  'team-requestable',
  'access-list',
  'access-request',
  'access-approve',
  'access-deny',
  'access-revoke',
  'roles',
  'role-create',
  'role-update',
  'role-archive',
]);
export const isOrganizationTeamAction = (value: unknown) =>
  typeof value === 'string' && actions.has(value);
const fail = (message: string, status = 400): never => {
  throw new IdentityError('ORGANIZATION_TEAM', message, status);
};
const id = (value: unknown) => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_.:@-]{1,128}$/.test(value))
    return fail('Invalid identifier');
  return value;
};
const name = (value: unknown) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 100) return fail('Invalid name');
  return value.trim();
};
const revision = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    return fail('Invalid revision');
  return value;
};
function exact(op: Record<string, unknown>, ...keys: string[]) {
  const expected = ['action', ...keys];
  if (Object.keys(op).length !== expected.length || expected.some((key) => !Object.hasOwn(op, key)))
    fail('Invalid team operation fields');
}
function projectIds(value: unknown, ceiling: readonly string[]) {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > 50 ||
    value.some((project) => typeof project !== 'string' || !ceiling.includes(project)) ||
    new Set(value).size !== value.length
  )
    return fail('Project binding outside granted scope', 403);
  return [...value] as string[];
}
function rolePermissions(value: unknown) {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > permissions.length ||
    value.some((permission) => !permissions.includes(permission)) ||
    new Set(value).size !== value.length ||
    !value.includes('teams:read')
  )
    return fail('Select only supported team permissions, including read');
  return [...value] as string[];
}
async function event(
  tx: IdentityStore,
  realm: string,
  org: Organization,
  actor: string,
  action: string,
  target: string,
  now: number,
) {
  await tx.put(realm, 'organization-admin-audit', {
    id: randomUUID(),
    organizationId: org.id,
    actor,
    action,
    target,
    at: now,
    ...organizationAuditCorrelation(),
  });
}
/** Called inside the same native membership mutation transaction, including host-managed removal. */
export async function organizationHasActiveTeams(tx: IdentityStore, realm: string, orgId: string) {
  return (await tx.list<Team>(realm, teams)).some(
    (team) => team.organizationId === orgId && !team.archived,
  );
}

export async function removeOrganizationTeamMember(
  tx: IdentityStore,
  realm: string,
  orgId: string,
  userId: string,
) {
  for (const request of await tx.list<PermissionRequest>(realm, permissionRequests)) {
    if (
      request.organizationId === orgId &&
      request.requester === userId &&
      ['pending', 'approved'].includes(request.status)
    )
      await tx.put(realm, permissionRequests, {
        ...request,
        status: 'revoked',
        revision: request.revision + 1,
      });
  }
  for (const binding of await tx.list<ProjectRole>(realm, projectRoles)) {
    if (binding.organizationId === orgId && binding.userId === userId && !binding.revoked)
      await tx.put(realm, projectRoles, {
        ...binding,
        revoked: true,
        revision: binding.revision + 1,
      });
  }
  for (const team of await tx.list<Team>(realm, teams)) {
    if (team.organizationId !== orgId || !team.members.some((member) => member.userId === userId))
      continue;
    await tx.put(realm, teams, {
      ...team,
      members: team.members.filter((member) => member.userId !== userId),
      revision: team.revision + 1,
    });
  }
  for (const request of await tx.list<AccessRequest>(realm, requests)) {
    if (
      request.organizationId === orgId &&
      request.requester === userId &&
      (request.status === 'pending' || request.status === 'approved')
    )
      await tx.put(realm, requests, {
        ...request,
        status: 'revoked',
        revision: request.revision + 1,
      });
  }
}
/**
 * Canonical native org teams, shared across explicitly bound projects. The caller must
 * already have verified the current native user/session and confidential host scope.
 * AccessService evaluates delegated team permissions; no project grants are created.
 */
export async function organizationTeamOperation(input: {
  tx: IdentityStore;
  realm: string;
  org: Organization;
  actor: string;
  allowedProjects: readonly string[];
  bindingRevisions?: Readonly<Record<string, number>>;
  op: Record<string, unknown>;
  now: number;
}) {
  const { tx, realm, org, actor, allowedProjects, op, now, bindingRevisions } = input;
  if (!Object.hasOwn(org.members, actor)) return fail('Organization membership required', 403);
  const admin = ['org-owner', 'org-admin'].includes(org.members[actor]!);
  const requireAdmin = () => {
    if (!admin) fail('Organization administrator required', 403);
  };
  const scopedTeams = (await tx.list<Team>(realm, teams)).filter(
    (team) => team.organizationId === org.id,
  );
  const allOwnership = await tx.list<ProjectOwnership>(realm, ownership);
  const ownedProjects = allOwnership.filter((binding) => binding.organizationId === org.id);
  const scopedProjectRoles = (await tx.list<ProjectRole>(realm, projectRoles)).filter(
    (binding) => binding.organizationId === org.id,
  );
  const scopedRoles = (await tx.list<CustomRole>(realm, roles)).filter(
    (role) => role.organizationId === org.id,
  );
  const inScope = (team: Team) =>
    team.projects.every((project) => allowedProjects.includes(project));
  const access = new AccessService(tx, {
    enabled: true,
    defaultDecision: 'deny',
    enforceOnServices: true,
  });
  async function can(team: Team, permission: string, subject = actor) {
    if (!inScope(team) || team.archived || !Object.hasOwn(org.members, subject)) return false;
    if (['org-owner', 'org-admin'].includes(org.members[subject]!)) return true;
    const member = team.members.find(
      (binding) => binding.userId === subject && activeBinding(binding, now),
    );
    if (!member) return false;
    const role = member.roleId
      ? scopedRoles.find((item) => item.id === member.roleId && !item.archived)
      : undefined;
    return access.has(
      {
        tenantId: realm,
        actorId: subject,
        permissions: member.roleId ? (role?.permissions ?? []) : ['teams:read'],
      },
      permission,
    );
  }
  function getTeam() {
    const team = scopedTeams.find((item) => item.id === id(op.teamId));
    if (!team || !inScope(team) || team.archived) return fail('Team unavailable', 404);
    if (team.revision !== revision(op.revision)) return fail('Team changed', 409);
    return team;
  }
  function getRole() {
    const role = scopedRoles.find((item) => item.id === id(op.roleId));
    if (!role || role.archived) return fail('Role unavailable', 404);
    if (role.revision !== revision(op.revision)) return fail('Role changed', 409);
    return role;
  }
  async function saveTeam(team: Team, patch: Partial<Team>) {
    const updated = { ...team, ...patch, revision: team.revision + 1 };
    await tx.put(realm, teams, updated);
    await event(tx, realm, org, actor, String(op.action), team.id, now);
    return updated;
  }
  async function saveRole(role: CustomRole, patch: Partial<CustomRole>) {
    const updated = { ...role, ...patch, revision: role.revision + 1 };
    await tx.put(realm, roles, updated);
    await event(tx, realm, org, actor, String(op.action), role.id, now);
    return updated;
  }
  async function scopedRequests() {
    return (await tx.list<AccessRequest>(realm, requests)).filter(
      (request) => request.organizationId === org.id,
    );
  }
  function effectiveStatus(request: AccessRequest, team: Team) {
    if (
      request.status === 'pending' &&
      (team.archived || !team.requestable || team.revision !== request.teamRevision)
    )
      return 'superseded';
    if (
      request.status === 'approved' &&
      !team.members.some(
        (binding) => binding.requestId === request.id && binding.userId === request.requester,
      )
    )
      return 'superseded';
    if ((request.status === 'pending' || request.status === 'approved') && request.expiresAt <= now)
      return 'expired';
    return request.status;
  }
  async function projectPermissionRequests() {
    return (await tx.list<PermissionRequest>(realm, permissionRequests)).filter(
      (request) => request.organizationId === org.id,
    );
  }
  function currentPermissionOwner(projectId: string) {
    const binding = ownedProjects.find((item) => item.projectId === projectId);
    const team = scopedTeams.find((item) => item.id === binding?.teamId);
    return binding && team && !team.archived && team.projects.includes(projectId)
      ? binding
      : undefined;
  }
  function permissionStatus(request: PermissionRequest) {
    if (!['pending', 'approved'].includes(request.status)) return request.status;
    if (request.expiresAt <= now) return 'expired';
    if (
      currentPermissionOwner(request.projectId)?.revision !== request.ownershipRevision ||
      bindingRevisions?.[request.projectId] !== request.bindingRevision ||
      !Object.hasOwn(org.members, request.requester)
    )
      return 'superseded';
    return request.status;
  }
  /** One native policy evaluator for enforcement and administrative review. */
  async function projectAccessFor(subject: string, projectId: string, permission: string) {
    if (!allowedProjects.includes(projectId) || !Object.hasOwn(org.members, subject)) return false;
    const binding = ownedProjects.find((item) => item.projectId === projectId);
    const team = scopedTeams.find((item) => item.id === binding?.teamId);
    if (!team || team.archived || !team.projects.includes(projectId)) return false;
    const direct = scopedProjectRoles.find(
      (item) => item.projectId === projectId && item.userId === subject && !item.revoked,
    );
    if (direct?.deny.includes(permission)) return false;
    if (
      (await projectPermissionRequests()).some(
        (request) =>
          request.projectId === projectId &&
          request.requester === subject &&
          request.permission === permission &&
          permissionStatus(request) === 'approved',
      )
    ) {
      const user = await tx.get<RealmUser>(realm, 'users', subject);
      if (
        user?.enabled &&
        (await access.has(
          { tenantId: realm, actorId: subject, permissions: [permission] },
          permission,
        ))
      )
        return true;
    }
    const role = direct?.roleId
      ? scopedRoles.find((item) => item.id === direct.roleId && !item.archived)
      : undefined;
    if (
      role &&
      (await access.has(
        { tenantId: realm, actorId: subject, permissions: role.permissions },
        permission,
      ))
    )
      return true;
    return can(team, permission, subject);
  }
  switch (op.action) {
    case 'project-access-review': {
      exact(op, 'projectId', 'userId');
      requireAdmin();
      const projectId = id(op.projectId),
        subject = id(op.userId);
      if (!allowedProjects.includes(projectId) || !Object.hasOwn(org.members, subject))
        return fail('Review subject or project unavailable', 404);
      const owner = currentPermissionOwner(projectId);
      if (!owner) return fail('Project ownership unavailable', 404);
      const user = await tx.get<RealmUser>(realm, 'users', subject);
      const enabled = user?.enabled === true;
      const decisions = [];
      for (const permission of resourcePermissions)
        decisions.push({
          permission,
          allowed: enabled && (await projectAccessFor(subject, projectId, permission)),
        });
      return {
        organizationId: org.id,
        projectId,
        userId: subject,
        enabled,
        evaluatedAt: now,
        ownershipRevision: owner.revision,
        bindingRevision: bindingRevisions?.[projectId] ?? null,
        decisions,
        coverage: 'native-resource-policy' as const,
      };
    }
    case 'project-permission-list': {
      exact(op, ...(op.after === undefined ? [] : ['after']));
      const after = op.after === undefined ? '' : id(op.after);
      const rows = (await projectPermissionRequests())
        .filter(
          (request) =>
            request.id > after &&
            allowedProjects.includes(request.projectId) &&
            (admin || request.requester === actor),
        )
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, 31);
      return {
        items: rows
          .slice(0, 30)
          .map((request) => ({ ...request, status: permissionStatus(request) })),
        next: rows.length > 30 ? rows[29]!.id : null,
      };
    }
    case 'project-permission-request': {
      exact(op, 'projectId', 'permission', 'reason');
      const projectId = id(op.projectId),
        permission = op.permission;
      if (admin || !allowedProjects.includes(projectId) || !bindingRevisions?.[projectId])
        return fail('Scoped ordinary organization member required', 403);
      if (
        typeof permission !== 'string' ||
        !resourcePermissions.has(permission) ||
        typeof op.reason !== 'string' ||
        !op.reason.trim() ||
        op.reason.length > 200
      )
        return fail('Explicit supported permission and justification required');
      const owner = currentPermissionOwner(projectId);
      if (!owner) return fail('Project owner unavailable', 404);
      const previous = await projectPermissionRequests();
      if (
        previous.some(
          (request) =>
            request.projectId === projectId &&
            request.requester === actor &&
            request.permission === permission &&
            ['pending', 'approved'].includes(permissionStatus(request)),
        )
      )
        return fail('Existing active permission request', 409);
      // Retain the durable audit trail; remove only old terminal request payloads after 30 days.
      for (const request of previous) {
        if (
          !['pending', 'approved'].includes(permissionStatus(request)) &&
          request.expiresAt + 30 * 86400000 <= now
        )
          await tx.delete(realm, permissionRequests, request.id);
      }
      if ((await projectPermissionRequests()).length >= 200)
        return fail('Permission request retention limit reached', 429);
      const request: PermissionRequest = {
        id: randomUUID(),
        organizationId: org.id,
        projectId,
        requester: actor,
        permission,
        reason: op.reason.trim(),
        ownershipRevision: owner.revision,
        bindingRevision: bindingRevisions[projectId]!,
        status: 'pending',
        revision: 1,
        expiresAt: now + 86400000,
      };
      await tx.put(realm, permissionRequests, request);
      await event(tx, realm, org, actor, String(op.action), request.id, now);
      return request;
    }
    case 'project-permission-approve':
    case 'project-permission-deny':
    case 'project-permission-revoke': {
      exact(op, 'requestId', 'revision');
      const request = (await projectPermissionRequests()).find(
        (item) => item.id === id(op.requestId),
      );
      if (
        !request ||
        !allowedProjects.includes(request.projectId) ||
        (!admin && request.requester !== actor)
      )
        return fail('Permission request unavailable', 404);
      if (request.revision !== revision(op.revision))
        return fail('Permission request changed', 409);
      const status = permissionStatus(request);
      if (op.action !== 'project-permission-revoke') {
        requireAdmin();
        if (request.requester === actor) return fail('Independent approver required', 403);
        if (status !== 'pending') return fail('Permission request no longer pending', 409);
      } else if (!['pending', 'approved'].includes(request.status))
        return fail('Permission request already closed', 409);
      if (op.action === 'project-permission-approve') {
        const user = await tx.get<RealmUser>(realm, 'users', request.requester);
        if (!user?.enabled || !Object.hasOwn(org.members, request.requester))
          return fail('Active member required', 403);
      }
      const updated: PermissionRequest = {
        ...request,
        revision: request.revision + 1,
        decidedBy: actor,
        status:
          op.action === 'project-permission-approve'
            ? 'approved'
            : op.action === 'project-permission-deny'
              ? 'denied'
              : 'revoked',
        expiresAt: op.action === 'project-permission-approve' ? now + 28800000 : request.expiresAt,
      };
      await tx.put(realm, permissionRequests, updated);
      await event(tx, realm, org, actor, String(op.action), request.id, now);
      return updated;
    }
    case 'team-search': {
      exact(op, 'projectId', 'search', ...(op.after === undefined ? [] : ['after']));
      const projectId = id(op.projectId);
      if (!allowedProjects.includes(projectId)) return fail('Project outside granted scope', 403);
      if (typeof op.search !== 'string' || !op.search.trim() || op.search.length > 100)
        return fail('Invalid team search');
      const term = op.search.trim().toLowerCase();
      const after = op.after === undefined ? '' : id(op.after);
      const items: { id: string; name: string }[] = [];
      for (const team of [...scopedTeams].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      )) {
        if (
          team.id <= after ||
          !team.projects.includes(projectId) ||
          ![team.id, team.name].some((value) => value.toLowerCase().includes(term)) ||
          !(await can(team, 'teams:read'))
        )
          continue;
        items.push({ id: team.id, name: team.name });
        if (items.length === 51) break;
      }
      return { items: items.slice(0, 50), next: items.length > 50 ? items[49]!.id : null };
    }
    case 'team-access-review': {
      exact(op, 'teamId', 'revision', ...(op.after === undefined ? [] : ['after']));
      requireAdmin();
      const team = getTeam();
      const after = op.after === undefined ? '' : id(op.after);
      const page = team.members
        .filter((member) => member.userId > after)
        .sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
        .slice(0, 51);
      const items = [];
      for (const binding of page.slice(0, 50)) {
        const user = await tx.get<RealmUser>(realm, 'users', binding.userId);
        const role = scopedRoles.find((item) => item.id === binding.roleId && !item.archived);
        const active =
          Object.hasOwn(org.members, binding.userId) &&
          user?.enabled === true &&
          activeBinding(binding, now) &&
          (binding.roleId === null || !!role);
        items.push({
          userId: binding.userId,
          roleId: binding.roleId,
          roleName: binding.roleId === null ? 'Default member' : (role?.name ?? null),
          roleRevision: role?.revision ?? null,
          expiresAt: binding.expiresAt ?? null,
          active,
          teamPermissions: active
            ? binding.roleId === null
              ? ['teams:read']
              : (role?.permissions ?? [])
            : [],
        });
      }
      return {
        teamId: team.id,
        revision: team.revision,
        reviewedAt: now,
        projects: team.projects,
        ownedProjects: ownedProjects
          .filter(
            (binding) =>
              binding.teamId === team.id &&
              team.projects.includes(binding.projectId) &&
              allowedProjects.includes(binding.projectId),
          )
          .map(({ projectId, revision }) => ({ projectId, revision })),
        items,
        next: page.length > 50 ? page[49]!.userId : null,
        coverage: 'native-team-bindings-only',
      };
    }
    case 'ownership-detail': {
      exact(op, 'projectId');
      const projectId = id(op.projectId);
      if (!allowedProjects.includes(projectId)) return fail('Project outside granted scope', 403);
      const binding = ownedProjects.find((item) => item.projectId === projectId);
      const team = scopedTeams.find((item) => item.id === binding?.teamId);
      if (
        !binding ||
        !team ||
        !team.projects.includes(projectId) ||
        !(await can(team, 'ownership:read'))
      )
        return fail('Project ownership unavailable', 404);
      return {
        organizationId: org.id,
        projectId,
        revision: binding.revision,
        team: { id: team.id, name: team.name, revision: team.revision },
      };
    }
    case 'project-role-list': {
      exact(op, 'projectId', ...(op.after === undefined ? [] : ['after']));
      requireAdmin();
      const projectId = id(op.projectId);
      if (!allowedProjects.includes(projectId)) return fail('Project outside granted scope', 403);
      const after = op.after === undefined ? '' : id(op.after);
      const rows = scopedProjectRoles
        .filter((binding) => binding.projectId === projectId && binding.id > after)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, 51);
      return { items: rows.slice(0, 50), next: rows.length > 50 ? rows[49]!.id : null };
    }
    case 'project-role-set': {
      exact(op, 'projectId', 'userId', 'roleId', 'deny', 'revision');
      requireAdmin();
      const projectId = id(op.projectId),
        userId = id(op.userId);
      if (!allowedProjects.includes(projectId)) return fail('Project outside granted scope', 403);
      const user = await tx.get<RealmUser>(realm, 'users', userId);
      if (
        !Object.hasOwn(org.members, userId) ||
        !user?.enabled ||
        ['org-owner', 'org-admin'].includes(org.members[userId]!)
      )
        return fail('Active non-admin organization member required', 403);
      const roleId = op.roleId === null ? null : id(op.roleId);
      if (roleId && !scopedRoles.some((role) => role.id === roleId && !role.archived))
        return fail('Organization role unavailable', 404);
      if (
        !Array.isArray(op.deny) ||
        op.deny.length > resourcePermissions.size ||
        op.deny.some(
          (permission) => typeof permission !== 'string' || !resourcePermissions.has(permission),
        ) ||
        new Set(op.deny).size !== op.deny.length ||
        (!roleId && !op.deny.length)
      )
        return fail('Explicit supported permissions required');
      const previous = scopedProjectRoles.find(
        (binding) => binding.projectId === projectId && binding.userId === userId,
      );
      if (op.revision !== (previous?.revision ?? 0)) return fail('Project role changed', 409);
      if (!previous && scopedProjectRoles.length >= 1000)
        return fail('Project role limit reached', 429);
      const updated: ProjectRole = {
        id: previous?.id ?? randomUUID(),
        organizationId: org.id,
        projectId,
        userId,
        roleId,
        deny: [...op.deny] as string[],
        revision: (previous?.revision ?? 0) + 1,
        revoked: false,
      };
      await tx.put(realm, projectRoles, updated);
      await event(tx, realm, org, actor, 'project-role-set', updated.id, now);
      return updated;
    }
    case 'project-role-revoke': {
      exact(op, 'bindingId', 'revision');
      requireAdmin();
      const binding = scopedProjectRoles.find((item) => item.id === id(op.bindingId));
      if (!binding || !allowedProjects.includes(binding.projectId))
        return fail('Project role unavailable', 404);
      if (binding.revoked || binding.revision !== revision(op.revision))
        return fail('Project role changed', 409);
      const updated = { ...binding, revoked: true, revision: binding.revision + 1 };
      await tx.put(realm, projectRoles, updated);
      await event(tx, realm, org, actor, 'project-role-revoke', binding.id, now);
      return updated;
    }
    case 'project-access': {
      exact(op, 'projectId', 'permission');
      const projectId = id(op.projectId);
      if (typeof op.permission !== 'string' || !resourcePermissions.has(op.permission))
        return fail('Unsupported resource permission');
      return { allowed: await projectAccessFor(actor, projectId, op.permission) };
    }
    case 'ownership-list': {
      exact(op);
      const items: ProjectOwnership[] = [];
      for (const binding of ownedProjects) {
        if (!allowedProjects.includes(binding.projectId)) continue;
        const team = scopedTeams.find((item) => item.id === binding.teamId);
        if (
          team &&
          team.projects.includes(binding.projectId) &&
          (await can(team, 'ownership:read'))
        )
          items.push(binding);
      }
      return { items: items.sort((a, b) => a.projectId.localeCompare(b.projectId)) };
    }
    case 'ownership-assign': {
      exact(op, 'projectId', 'teamId', 'revision');
      requireAdmin();
      const projectId = id(op.projectId);
      if (!allowedProjects.includes(projectId)) return fail('Project outside granted scope', 403);
      const team = scopedTeams.find((item) => item.id === id(op.teamId));
      if (!team || team.archived || !inScope(team) || !team.projects.includes(projectId))
        return fail('Eligible owning team required', 404);
      if (
        allOwnership.some(
          (binding) => binding.projectId === projectId && binding.organizationId !== org.id,
        )
      )
        return fail('Project ownership already bound to another organization', 409);
      const previous = ownedProjects.find((binding) => binding.projectId === projectId);
      const oldTeam = scopedTeams.find((item) => item.id === previous?.teamId);
      if (previous && (!oldTeam || !inScope(oldTeam)))
        return fail('Current owner outside granted scope', 403);
      if (op.revision !== (previous?.revision ?? 0)) return fail('Project ownership changed', 409);
      if (previous?.teamId === team.id) return previous;
      const updated: ProjectOwnership = {
        id: previous?.id ?? randomUUID(),
        organizationId: org.id,
        projectId,
        teamId: team.id,
        revision: (previous?.revision ?? 0) + 1,
      };
      await tx.put(realm, ownership, updated);
      await event(tx, realm, org, actor, 'ownership-assign', projectId, now);
      return updated;
    }
    case 'team-requestable': {
      exact(op, 'teamId', 'revision', 'enabled');
      requireAdmin();
      if (typeof op.enabled !== 'boolean') return fail('Invalid request policy');
      return saveTeam(getTeam(), { requestable: op.enabled });
    }
    case 'access-list': {
      exact(op);
      const items = [];
      for (const request of await scopedRequests()) {
        const team = scopedTeams.find((item) => item.id === request.teamId);
        if (!team || !inScope(team) || (!admin && request.requester !== actor)) continue;
        items.push({ ...request, teamName: team.name, status: effectiveStatus(request, team) });
      }
      return { items };
    }
    case 'access-request': {
      exact(op, 'teamId', 'reason');
      const team = scopedTeams.find((item) => item.id === id(op.teamId));
      if (!team || !inScope(team) || team.archived || !team.requestable)
        return fail('Requestable team unavailable', 404);
      if (
        admin ||
        team.members.some((binding) => binding.userId === actor && activeBinding(binding, now))
      )
        return fail('Team access already available', 409);
      if (typeof op.reason !== 'string' || !op.reason.trim() || op.reason.length > 200)
        return fail('Provide an access justification of at most 200 characters');
      const existing = await scopedRequests();
      // Remove only expired request payloads beyond the established 30-day window.
      // Audit events and still-effective entitlements are retained.
      const cutoff = now - 30 * 86400000;
      const retained = [];
      for (const request of existing) {
        if (request.expiresAt < cutoff) await tx.delete(realm, requests, request.id);
        else retained.push(request);
      }
      if (
        retained.some(
          (request) =>
            request.teamId === team.id &&
            request.requester === actor &&
            effectiveStatus(request, team) === 'pending',
        )
      )
        return fail('Pending request already exists', 409);
      if (retained.length >= 100) return fail('Access request retention limit reached', 429);
      const request: AccessRequest = {
        id: randomUUID(),
        organizationId: org.id,
        teamId: team.id,
        teamRevision: team.revision,
        requester: actor,
        reason: op.reason.trim(),
        status: 'pending',
        revision: 1,
        expiresAt: now + 86400000,
      };
      await tx.put(realm, requests, request);
      await event(tx, realm, org, actor, 'access-request', request.id, now);
      return request;
    }
    case 'access-approve':
    case 'access-deny':
    case 'access-revoke': {
      exact(op, 'requestId', 'revision');
      const request = (await scopedRequests()).find((item) => item.id === id(op.requestId));
      const team = scopedTeams.find((item) => item.id === request?.teamId);
      if (!request || !team || !inScope(team) || (!admin && request.requester !== actor))
        return fail('Access request unavailable', 404);
      if (request.revision !== revision(op.revision)) return fail('Request changed', 409);
      const status = effectiveStatus(request, team);
      if (op.action !== 'access-revoke') {
        requireAdmin();
        if (request.requester === actor) return fail('Independent approver required', 403);
        if (status !== 'pending') return fail('Request no longer pending', 409);
      } else if (request.status !== 'pending' && request.status !== 'approved') {
        return fail('Request already closed', 409);
      }
      let updated: AccessRequest;
      if (op.action === 'access-approve') {
        const user = await tx.get<RealmUser>(realm, 'users', request.requester);
        if (!Object.hasOwn(org.members, request.requester) || !user?.enabled)
          return fail('Active organization member required', 403);
        if (
          team.members.some(
            (binding) => binding.userId === request.requester && activeBinding(binding, now),
          )
        )
          return fail('Team access already available', 409);
        const members = team.members.filter((binding) => activeBinding(binding, now));
        if (members.length >= 200) return fail('Team member limit reached', 429);
        updated = {
          ...request,
          status: 'approved',
          expiresAt: now + 28800000,
          revision: request.revision + 1,
          decidedBy: actor,
        };
        await saveTeam(team, {
          members: [
            ...members,
            {
              userId: request.requester,
              roleId: null,
              expiresAt: updated.expiresAt,
              requestId: request.id,
            },
          ],
        });
      } else {
        updated = {
          ...request,
          status: op.action === 'access-deny' ? 'denied' : 'revoked',
          revision: request.revision + 1,
          decidedBy: actor,
        };
        if (
          op.action === 'access-revoke' &&
          team.members.some((binding) => binding.requestId === request.id)
        )
          await saveTeam(team, {
            members: team.members.filter((binding) => binding.requestId !== request.id),
          });
      }
      await tx.put(realm, requests, updated);
      await event(tx, realm, org, actor, String(op.action), request.id, now);
      return updated;
    }
    case 'teams': {
      exact(op, ...(op.after === undefined ? [] : ['after']));
      const after = op.after === undefined ? '' : id(op.after);
      const items: (Team & { canRename: boolean })[] = [];
      let bytes = 0;
      let next: string | null = null;
      for (const team of [...scopedTeams].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      )) {
        if (team.id <= after || !(await can(team, 'teams:read'))) continue;
        const item = {
          ...team,
          members: admin
            ? team.members.filter(
                (binding) =>
                  Object.hasOwn(org.members, binding.userId) && activeBinding(binding, now),
              )
            : team.members.filter(
                (binding) => binding.userId === actor && activeBinding(binding, now),
              ),
          canRename: await can(team, 'teams:rename'),
        };
        const size = Buffer.byteLength(JSON.stringify(item));
        if (items.length && (items.length >= 20 || bytes + size > 55000)) {
          next = items.at(-1)!.id;
          break;
        }
        if (size > 55000) return fail('Team inventory exceeds response limit', 503);
        items.push(item);
        bytes += size;
      }
      return { items, next };
    }
    case 'roles':
      exact(op);
      requireAdmin();
      return { items: scopedRoles, permissions };
    case 'team-create': {
      exact(op, 'name', 'projects');
      requireAdmin();
      if (scopedTeams.length >= 100) return fail('Organization team limit reached', 429);
      const team: Team = {
        id: randomUUID(),
        organizationId: org.id,
        name: name(op.name),
        projects: projectIds(op.projects, allowedProjects),
        members: [],
        revision: 1,
        archived: false,
      };
      await tx.put(realm, teams, team);
      await event(tx, realm, org, actor, 'team-create', team.id, now);
      return team;
    }
    case 'team-rename': {
      exact(op, 'teamId', 'revision', 'name');
      const team = getTeam();
      if (!(await can(team, 'teams:rename'))) return fail('Team rename permission denied', 403);
      return saveTeam(team, { name: name(op.name) });
    }
    case 'team-projects':
      exact(op, 'teamId', 'revision', 'projects');
      requireAdmin();
      {
        const team = getTeam();
        const projects = projectIds(op.projects, allowedProjects);
        if (
          ownedProjects.some(
            (binding) => binding.teamId === team.id && !projects.includes(binding.projectId),
          )
        )
          return fail('Transfer owned projects before removing bindings', 409);
        return saveTeam(team, {
          projects,
          members: team.members.filter((member) => !member.requestId),
        });
      }
    case 'team-archive':
      exact(op, 'teamId', 'revision');
      requireAdmin();
      {
        const team = getTeam();
        if (ownedProjects.some((binding) => binding.teamId === team.id))
          return fail('Transfer owned projects before archiving team', 409);
        return saveTeam(team, {
          archived: true,
          members: team.members.filter((member) => !member.requestId),
        });
      }
    case 'team-member-set': {
      exact(op, 'teamId', 'revision', 'userId', 'roleId');
      requireAdmin();
      const team = getTeam(),
        userId = id(op.userId);
      const user = await tx.get<RealmUser>(realm, 'users', userId);
      if (!Object.hasOwn(org.members, userId) || !user?.enabled)
        return fail('Active organization member required', 403);
      const roleId = op.roleId === null ? null : id(op.roleId);
      if (roleId && !scopedRoles.some((role) => role.id === roleId && !role.archived))
        return fail('Organization role unavailable', 404);
      const members = team.members.filter((member) => member.userId !== userId);
      if (members.length >= 200) return fail('Team member limit reached', 429);
      return saveTeam(team, { members: [...members, { userId, roleId }] });
    }
    case 'team-member-remove': {
      exact(op, 'teamId', 'revision', 'userId');
      requireAdmin();
      const team = getTeam(),
        userId = id(op.userId);
      if (!team.members.some((member) => member.userId === userId))
        return fail('Member unavailable', 404);
      return saveTeam(team, { members: team.members.filter((member) => member.userId !== userId) });
    }
    case 'role-create': {
      exact(op, 'name', 'permissions');
      requireAdmin();
      if (scopedRoles.length >= 100) return fail('Organization role limit reached', 429);
      const role: CustomRole = {
        id: randomUUID(),
        organizationId: org.id,
        name: name(op.name),
        permissions: rolePermissions(op.permissions),
        revision: 1,
        archived: false,
      };
      await tx.put(realm, roles, role);
      await event(tx, realm, org, actor, 'role-create', role.id, now);
      return role;
    }
    case 'role-update': {
      exact(op, 'roleId', 'revision', 'name', 'permissions');
      requireAdmin();
      const role = getRole();
      if (
        scopedProjectRoles.some(
          (binding) =>
            !binding.revoked &&
            binding.roleId === role.id &&
            !allowedProjects.includes(binding.projectId),
        )
      )
        return fail('Role has assignments outside granted project scope', 403);
      if (
        scopedTeams.some(
          (team) =>
            !team.archived &&
            !inScope(team) &&
            team.members.some((member) => member.roleId === role.id),
        )
      )
        return fail('Role has assignments outside granted project scope', 403);
      return saveRole(role, { name: name(op.name), permissions: rolePermissions(op.permissions) });
    }
    case 'role-archive': {
      exact(op, 'roleId', 'revision');
      requireAdmin();
      const role = getRole();
      if (scopedProjectRoles.some((binding) => !binding.revoked && binding.roleId === role.id))
        return fail('Role has active project assignments', 409);
      if (
        scopedTeams.some(
          (team) => !team.archived && team.members.some((member) => member.roleId === role.id),
        )
      )
        return fail('Role has active team assignments', 409);
      return saveRole(role, { archived: true });
    }
    default:
      return fail('Unknown organization team operation');
  }
}
