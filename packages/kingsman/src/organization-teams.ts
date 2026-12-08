import { randomUUID } from 'node:crypto';
import { IdentityError } from './config.js';
import { AccessService } from './saas-access.js';
import type { IdentityStore, RealmUser } from './types.js';

type Organization = { id: string; ownerId: string; members: Record<string, string> };
type Binding = { userId: string; roleId: string | null };
type Team = {
  id: string;
  organizationId: string;
  name: string;
  projects: string[];
  members: Binding[];
  revision: number;
  archived: boolean;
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
const permissions = ['teams:read', 'teams:rename'] as const;
const actions = new Set([
  'teams',
  'team-create',
  'team-rename',
  'team-projects',
  'team-archive',
  'team-member-set',
  'team-member-remove',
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
  });
}
/** Called inside the same native membership mutation transaction, including host-managed removal. */
export async function organizationHasActiveTeams(tx: IdentityStore, realm: string, orgId: string) {
  return (await tx.list<Team>(realm, teams)).some((team) => team.organizationId === orgId && !team.archived);
}

export async function removeOrganizationTeamMember(
  tx: IdentityStore,
  realm: string,
  orgId: string,
  userId: string,
) {
  for (const team of await tx.list<Team>(realm, teams)) {
    if (team.organizationId !== orgId || !team.members.some((member) => member.userId === userId))
      continue;
    await tx.put(realm, teams, {
      ...team,
      members: team.members.filter((member) => member.userId !== userId),
      revision: team.revision + 1,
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
  op: Record<string, unknown>;
  now: number;
}) {
  const { tx, realm, org, actor, allowedProjects, op, now } = input;
  if (!Object.hasOwn(org.members, actor)) return fail('Organization membership required', 403);
  const admin = ['org-owner', 'org-admin'].includes(org.members[actor]!);
  const requireAdmin = () => {
    if (!admin) fail('Organization administrator required', 403);
  };
  const scopedTeams = (await tx.list<Team>(realm, teams)).filter(
    (team) => team.organizationId === org.id,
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
  async function can(team: Team, permission: string) {
    if (!inScope(team) || team.archived) return false;
    if (admin) return true;
    const member = team.members.find((binding) => binding.userId === actor);
    if (!member) return false;
    const role = member.roleId
      ? scopedRoles.find((item) => item.id === member.roleId && !item.archived)
      : undefined;
    return access.has(
      {
        tenantId: realm,
        actorId: actor,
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
  switch (op.action) {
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
            ? team.members.filter((binding) => Object.hasOwn(org.members, binding.userId))
            : team.members.filter((binding) => binding.userId === actor),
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
      return saveTeam(getTeam(), { projects: projectIds(op.projects, allowedProjects) });
    case 'team-archive':
      exact(op, 'teamId', 'revision');
      requireAdmin();
      return saveTeam(getTeam(), { archived: true });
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
