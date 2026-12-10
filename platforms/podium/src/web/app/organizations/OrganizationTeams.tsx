import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';
import { OrganizationServiceAccounts } from './OrganizationServiceAccounts.js';
import { OrganizationPermissionRequests } from './OrganizationPermissionRequests.js';
import { OrganizationTeamScorecards } from './OrganizationTeamScorecards.js';

type Team = {
  id: string;
  name: string;
  revision: number;
  projects: string[];
  members: { userId: string; roleId: string | null }[];
  canRename: boolean;
  requestable?: boolean;
};
type TeamReview = {
  teamId: string;
  revision: number;
  reviewedAt: number;
  projects: string[];
  ownedProjects: { projectId: string; revision: number }[];
  items: {
    userId: string;
    roleName: string | null;
    roleRevision: number | null;
    expiresAt: number | null;
    active: boolean;
    teamPermissions: string[];
  }[];
  next: string | null;
  coverage: 'native-team-bindings-only';
};
type Role = {
  id: string;
  name: string;
  revision: number;
  permissions: string[];
  archived: boolean;
};
export function OrganizationTeams({
  api,
  organizationId,
  admin,
  projects,
}: {
  api: ReturnType<typeof consoleApi>;
  organizationId: string;
  admin: boolean;
  projects: ProjectSummary[];
}) {
  const path = '/platform-organizations/' + encodeURIComponent(organizationId) + '/admin';
  const [teams, setTeams] = useState<Team[]>();
  const [review, setReview] = useState<TeamReview | null>(null);
  const [projectReview, setProjectReview] = useState<{
    projectId: string;
    userId: string;
    enabled: boolean;
    evaluatedAt: number;
    ownershipRevision: number;
    bindingRevision: number | null;
    decisions: { permission: string; allowed: boolean }[];
  } | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [teamName, setTeamName] = useState('');
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [roleName, setRoleName] = useState('');
  const [renamePermission, setRenamePermission] = useState(false);
  const [ownershipPermission, setOwnershipPermission] = useState(false);
  const [resourcePermissions, setResourcePermissions] = useState<string[]>([]);
  const [ownershipProject, setOwnershipProject] = useState('');
  const [ownerships, setOwnerships] = useState<
    { projectId: string; teamId: string; revision: number }[]
  >([]);
  const [userId, setUserId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [projectBindings, setProjectBindings] = useState<
    {
      id: string;
      projectId: string;
      userId: string;
      roleId: string | null;
      deny: string[];
      revision: number;
      revoked: boolean;
    }[]
  >([]);
  const [bindingNext, setBindingNext] = useState<string | null>(null);
  const [denyPermissions, setDenyPermissions] = useState<string[]>([]);
  const [loadedBindingProject, setLoadedBindingProject] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestTeam, setRequestTeam] = useState('');
  const [reason, setReason] = useState('');
  const [requests, setRequests] = useState<
    {
      id: string;
      teamName: string;
      requester: string;
      reason: string;
      status: string;
      revision: number;
      expiresAt: number;
    }[]
  >([]);
  async function loadRequests() {
    const result = await api<{ items: typeof requests }>(path, 'POST', { action: 'access-list' });
    setRequests(result.items);
  }
  const accessMutation = (operation: Record<string, unknown>) =>
    run(async () => {
      await api(path, 'POST', operation);
      await loadRequests();
      await load();
    });
  async function load(after?: string) {
    setReview(null);
    setProjectReview(null);
    const page = await api<{ items: Team[]; next: string | null }>(path, 'POST', {
      action: 'teams',
      ...(after && { after }),
    });
    setTeams(page.items);
    setNext(page.next);
    setOwnerships(
      (await api<{ items: typeof ownerships }>(path, 'POST', { action: 'ownership-list' })).items,
    );
    if (admin) setRoles((await api<{ items: Role[] }>(path, 'POST', { action: 'roles' })).items);
  }
  async function loadTeamReview(team: Team, after?: string) {
    setReview(null);
    const result = await api<TeamReview>(path, 'POST', {
      action: 'team-access-review',
      teamId: team.id,
      revision: team.revision,
      ...(after && { after }),
    });
    setReview(result);
  }
  async function loadBindings(after?: string) {
    setProjectReview(null);
    const page = await api<{ items: typeof projectBindings; next: string | null }>(path, 'POST', {
      action: 'project-role-list',
      projectId: ownershipProject,
      ...(after && { after }),
    });
    setProjectBindings(page.items);
    setBindingNext(page.next);
    setLoadedBindingProject(ownershipProject);
  }
  const mutateBinding = (operation: Record<string, unknown>) =>
    run(async () => {
      await api(path, 'POST', operation);
      await loadBindings();
    });
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  const mutate = (operation: Record<string, unknown>) =>
    run(async () => {
      await api(path, 'POST', operation);
      await load();
    });
  const chosen = selectedProjects.filter((id) => projects.some((project) => project.id === id));
  return (
    <section className="panel" aria-label="Organization-wide team administration">
      <h4>Organization-wide teams and roles</h4>
      <p>
        Native organization teams can span bound projects. Team roles further restrict owned-project
        resource access; they never expand existing Console grants. Existing project-local teams
        remain separate.
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <Button type="button" onClick={() => void run(load)}>
          Load organization teams{admin ? ' and roles' : ''}
        </Button>
        {admin && (
          <>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void mutate({ action: 'team-create', name: teamName, projects: chosen });
              }}
            >
              <label className="field">
                New team name
                <input
                  required
                  maxLength={100}
                  value={teamName}
                  onChange={(event) => setTeamName(event.target.value)}
                />
              </label>
              <fieldset>
                <legend>Bound projects</legend>
                {projects.map((project) => (
                  <label key={project.id}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(project.id)}
                      onChange={(event) =>
                        setSelectedProjects((previous) =>
                          event.target.checked
                            ? [...new Set([...previous, project.id])]
                            : previous.filter((id) => id !== project.id),
                        )
                      }
                    />
                    {project.name}
                  </label>
                ))}
              </fieldset>
              <Button type="submit" disabled={!chosen.length}>
                Create organization team
              </Button>
            </form>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void mutate({
                  action: 'role-create',
                  name: roleName,
                  permissions: [
                    'teams:read',
                    ...(renamePermission ? ['teams:rename'] : []),
                    ...(ownershipPermission ? ['ownership:read'] : []),
                    ...resourcePermissions,
                  ],
                });
              }}
            >
              <label className="field">
                Custom team role name
                <input
                  required
                  maxLength={100}
                  value={roleName}
                  onChange={(event) => setRoleName(event.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={renamePermission}
                  onChange={(event) => setRenamePermission(event.target.checked)}
                />
                Allow team rename
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={ownershipPermission}
                  onChange={(event) => setOwnershipPermission(event.target.checked)}
                />{' '}
                Read project ownership
              </label>
              <fieldset>
                <legend>Owned-project resource permissions (within existing Console grants)</legend>
                {[
                  'catalog:read',
                  'catalog:write',
                  'catalog:archive',
                  'releases:read',
                  'releases:write',
                  'releases:publish',
                  'applications:read',
                  'applications:write',
                ].map((permission) => (
                  <label key={permission}>
                    <input
                      type="checkbox"
                      checked={resourcePermissions.includes(permission)}
                      onChange={(event) =>
                        setResourcePermissions((previous) =>
                          event.target.checked
                            ? [...previous, permission]
                            : previous.filter((value) => value !== permission),
                        )
                      }
                    />
                    {permission}
                  </label>
                ))}
              </fieldset>
              <Button type="submit">Create custom role</Button>
            </form>
            <ul>
              {roles
                .filter((role) => !role.archived)
                .map((role) => (
                  <li key={role.id}>
                    {role.name} · {role.permissions.join(', ')}
                    <Button
                      type="button"
                      onClick={() => {
                        const name = window.prompt('New role name', role.name)?.trim();
                        if (name && name !== role.name)
                          void mutate({
                            action: 'role-update',
                            roleId: role.id,
                            revision: role.revision,
                            name,
                            permissions: role.permissions,
                          });
                      }}
                    >
                      Rename role
                    </Button>
                    <fieldset>
                      <legend>Role permissions</legend>
                      {[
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
                      ].map((permission) => (
                        <label key={permission}>
                          <input
                            type="checkbox"
                            checked={role.permissions.includes(permission)}
                            onChange={(event) =>
                              void mutate({
                                action: 'role-update',
                                roleId: role.id,
                                revision: role.revision,
                                name: role.name,
                                permissions: event.target.checked
                                  ? [...role.permissions, permission]
                                  : role.permissions.filter((value) => value !== permission),
                              })
                            }
                          />
                          {permission}
                        </label>
                      ))}
                    </fieldset>
                    <Button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Archive this unused role?'))
                          void mutate({
                            action: 'role-archive',
                            roleId: role.id,
                            revision: role.revision,
                          });
                      }}
                    >
                      Archive role
                    </Button>
                  </li>
                ))}
            </ul>
            <label className="field">
              Project ownership target
              <select
                value={ownershipProject}
                onChange={(event) => {
                  setOwnershipProject(event.target.value);
                  setProjectBindings([]);
                  setLoadedBindingProject('');
                  setBindingNext(null);
                }}
              >
                <option value="">Select project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Organization member ID
              <input
                value={userId}
                maxLength={128}
                onChange={(event) => setUserId(event.target.value)}
              />
            </label>
            <label className="field">
              Organization role
              <select value={roleId} onChange={(event) => setRoleId(event.target.value)}>
                <option value="">Default read member</option>
                {roles
                  .filter((role) => !role.archived)
                  .map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
              </select>
            </label>
            <h5>Native project permission review</h5>
            <Button
              type="button"
              disabled={!ownershipProject || !userId.trim()}
              onClick={() =>
                void run(async () => {
                  setProjectReview(null);
                  setProjectReview(
                    await api(path, 'POST', {
                      action: 'project-access-review',
                      projectId: ownershipProject,
                      userId: userId.trim(),
                    }),
                  );
                })
              }
            >
              Evaluate selected member
            </Button>
            {projectReview?.projectId === ownershipProject &&
              projectReview.userId === userId.trim() && (
                <section aria-label="Native project permission review">
                  <p>
                    Point-in-time native policy only. Host role, environment ceiling, external group
                    and machine access require separate evidence. An allow here is not a new grant.
                  </p>
                  <p>
                    {projectReview.enabled ? 'Enabled account' : 'Disabled or unavailable account'}{' '}
                    · evaluated {new Date(projectReview.evaluatedAt).toLocaleString()} · owner
                    revision {projectReview.ownershipRevision}
                  </p>
                  <ul>
                    {projectReview.decisions.map((decision) => (
                      <li key={decision.permission}>
                        {decision.permission} · {decision.allowed ? 'Allow' : 'Deny'}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            <h5>Direct project role assignments</h5>
            <p>
              Direct assignments are limited to the selected project. Explicit deny takes precedence
              over the owning team role.
            </p>
            <Button
              type="button"
              disabled={!ownershipProject}
              onClick={() => void run(() => loadBindings())}
            >
              Load project roles
            </Button>
            {loadedBindingProject === ownershipProject && ownershipProject && (
              <>
                <fieldset>
                  <legend>Explicit resource denies</legend>
                  {[
                    'catalog:read',
                    'catalog:write',
                    'catalog:archive',
                    'releases:read',
                    'releases:write',
                    'releases:publish',
                    'applications:read',
                    'applications:write',
                  ].map((permission) => (
                    <label key={permission}>
                      <input
                        type="checkbox"
                        checked={denyPermissions.includes(permission)}
                        onChange={(event) =>
                          setDenyPermissions((previous) =>
                            event.target.checked
                              ? [...previous, permission]
                              : previous.filter((value) => value !== permission),
                          )
                        }
                      />
                      {permission}
                    </label>
                  ))}
                </fieldset>
                <Button
                  type="button"
                  disabled={!userId.trim() || (!roleId && !denyPermissions.length)}
                  onClick={() =>
                    void mutateBinding({
                      action: 'project-role-set',
                      projectId: ownershipProject,
                      userId: userId.trim(),
                      roleId: roleId || null,
                      deny: denyPermissions,
                      revision:
                        projectBindings.find((binding) => binding.userId === userId.trim())
                          ?.revision ?? 0,
                    })
                  }
                >
                  Save project role
                </Button>
                <ul>
                  {projectBindings.map((binding) => (
                    <li key={binding.id}>
                      {binding.userId} ·{' '}
                      {roles.find((role) => role.id === binding.roleId)?.name ?? 'Deny only'} ·{' '}
                      {binding.revoked ? 'Revoked' : 'Active'} · denies:{' '}
                      {binding.deny.join(', ') || 'none'}
                      {!binding.revoked && (
                        <Button
                          type="button"
                          onClick={() =>
                            void mutateBinding({
                              action: 'project-role-revoke',
                              bindingId: binding.id,
                              revision: binding.revision,
                            })
                          }
                        >
                          Revoke project role
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {bindingNext && (
                  <Button type="button" onClick={() => void run(() => loadBindings(bindingNext))}>
                    Next project roles
                  </Button>
                )}
              </>
            )}
          </>
        )}
        {teams?.length === 0 && <p>No visible organization teams.</p>}
        {next && (
          <Button type="button" onClick={() => void run(() => load(next))}>
            Next organization teams
          </Button>
        )}
        {teams?.map((team) => (
          <section key={team.id}>
            <h5>{team.name}</h5>
            {admin && (
              <p>
                Team ID: <code>{team.id}</code>
              </p>
            )}
            <p>
              Projects: {team.projects.join(', ')} · revision {team.revision}
            </p>
            <p>
              Owned projects:{' '}
              {ownerships
                .filter((binding) => binding.teamId === team.id)
                .map((binding) => binding.projectId)
                .join(', ') || 'None visible'}
            </p>
            {team.canRename && (
              <Button
                type="button"
                onClick={() => {
                  const name = window.prompt('New team name', team.name)?.trim();
                  if (name && name !== team.name)
                    void mutate({
                      action: 'team-rename',
                      teamId: team.id,
                      revision: team.revision,
                      name,
                    });
                }}
              >
                Rename team
              </Button>
            )}
            {admin && (
              <>
                <Button type="button" onClick={() => void run(() => loadTeamReview(team))}>
                  Review native team access
                </Button>
                {review?.teamId === team.id && review.revision === team.revision && (
                  <section aria-label="Native team access review">
                    <p>
                      Current native team bindings only. Direct project roles, temporary project
                      permissions, host grants and external group memberships are not included.
                    </p>
                    <p>
                      Reviewed: {new Date(review.reviewedAt).toLocaleString()} · owned projects:{' '}
                      {review.ownedProjects.map((item) => item.projectId).join(', ') || 'None'}
                    </p>
                    <ul>
                      {review.items.map((member) => (
                        <li key={member.userId}>
                          {member.userId} · {member.roleName ?? 'Unavailable role'} ·{' '}
                          {member.active ? 'Active binding' : 'Inactive binding'} ·{' '}
                          {member.teamPermissions.join(', ') || 'No team permissions'}
                          {member.expiresAt !== null && (
                            <> · expires {new Date(member.expiresAt).toLocaleString()}</>
                          )}
                        </li>
                      ))}
                    </ul>
                    {review.next && (
                      <Button
                        type="button"
                        onClick={() =>
                          void run(() => loadTeamReview(team, review.next ?? undefined))
                        }
                      >
                        Next review page
                      </Button>
                    )}
                  </section>
                )}
                <Button
                  type="button"
                  disabled={!team.projects.includes(ownershipProject)}
                  onClick={() => {
                    if (
                      window.confirm('Assign or transfer this project to this organization team?')
                    )
                      void mutate({
                        action: 'ownership-assign',
                        projectId: ownershipProject,
                        teamId: team.id,
                        revision:
                          ownerships.find((binding) => binding.projectId === ownershipProject)
                            ?.revision ?? 0,
                      });
                  }}
                >
                  Assign project ownership
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    void mutate({
                      action: 'team-requestable',
                      teamId: team.id,
                      revision: team.revision,
                      enabled: !team.requestable,
                    })
                  }
                >
                  {team.requestable ? 'Stop accepting access requests' : 'Accept access requests'}
                </Button>
                <Button
                  type="button"
                  disabled={!chosen.length}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Replace this team’s project bindings with the selected projects?',
                      )
                    )
                      void mutate({
                        action: 'team-projects',
                        teamId: team.id,
                        revision: team.revision,
                        projects: chosen,
                      });
                  }}
                >
                  Update project bindings
                </Button>
                <Button
                  type="button"
                  disabled={!userId.trim()}
                  onClick={() =>
                    void mutate({
                      action: 'team-member-set',
                      teamId: team.id,
                      revision: team.revision,
                      userId: userId.trim(),
                      roleId: roleId || null,
                    })
                  }
                >
                  Assign member and role
                </Button>
                <ul>
                  {team.members.map((member) => (
                    <li key={member.userId}>
                      {member.userId} ·{' '}
                      {roles.find((role) => role.id === member.roleId)?.name ?? 'Default member'}
                      <Button
                        type="button"
                        onClick={() =>
                          void mutate({
                            action: 'team-member-remove',
                            teamId: team.id,
                            revision: team.revision,
                            userId: member.userId,
                          })
                        }
                      >
                        Remove from team
                      </Button>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        'Archive this organization team? Existing project-local teams are unchanged.',
                      )
                    )
                      void mutate({
                        action: 'team-archive',
                        teamId: team.id,
                        revision: team.revision,
                      });
                  }}
                >
                  Archive organization team
                </Button>
              </>
            )}
          </section>
        ))}
      </fieldset>
      {admin && (
        <OrganizationServiceAccounts
          api={api}
          organizationId={organizationId}
          projects={projects}
        />
      )}
      <OrganizationTeamScorecards api={api} organizationId={organizationId} projects={projects} />
      <OrganizationPermissionRequests
        api={api}
        organizationId={organizationId}
        admin={admin}
        projects={projects}
      />
      <h5>Temporary team read access</h5>
      <p>
        Requests expire after 24 hours. Independent approval grants team read access for eight hours
        only, never project permissions. Mutations require fresh MFA.
      </p>
      <fieldset disabled={busy}>
        <Button type="button" onClick={() => void run(loadRequests)}>
          Load access requests
        </Button>
        {!admin && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void accessMutation({
                action: 'access-request',
                teamId: requestTeam.trim(),
                reason: reason.trim(),
              });
            }}
          >
            <label>
              Team ID{' '}
              <input
                required
                maxLength={128}
                value={requestTeam}
                onChange={(event) => setRequestTeam(event.target.value)}
              />
            </label>
            <label>
              Justification{' '}
              <textarea
                required
                maxLength={200}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <Button type="submit">Request temporary read access</Button>
          </form>
        )}
        {requests.map((request) => (
          <section key={request.id}>
            <p>
              {request.teamName} · {request.requester} · {request.status}
            </p>
            <p>
              {request.reason} · expires {new Date(request.expiresAt).toLocaleString()}
            </p>
            {admin && request.status === 'pending' && (
              <>
                <Button
                  type="button"
                  onClick={() =>
                    void accessMutation({
                      action: 'access-approve',
                      requestId: request.id,
                      revision: request.revision,
                    })
                  }
                >
                  Approve read access
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    void accessMutation({
                      action: 'access-deny',
                      requestId: request.id,
                      revision: request.revision,
                    })
                  }
                >
                  Deny request
                </Button>
              </>
            )}
            {(request.status === 'pending' || request.status === 'approved') && (
              <Button
                type="button"
                onClick={() =>
                  void accessMutation({
                    action: 'access-revoke',
                    requestId: request.id,
                    revision: request.revision,
                  })
                }
              >
                Cancel or revoke
              </Button>
            )}
          </section>
        ))}
      </fieldset>
    </section>
  );
}
