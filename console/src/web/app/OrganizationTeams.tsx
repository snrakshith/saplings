import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../contracts.js';
import { message, type consoleApi } from '../api.js';

type Team = {
  id: string;
  name: string;
  revision: number;
  projects: string[];
  members: { userId: string; roleId: string | null }[];
  canRename: boolean;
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
  const [next, setNext] = useState<string | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [teamName, setTeamName] = useState('');
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [roleName, setRoleName] = useState('');
  const [renamePermission, setRenamePermission] = useState(false);
  const [userId, setUserId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load(after?: string) {
    const page = await api<{ items: Team[]; next: string | null }>(path, 'POST', {
      action: 'teams',
      ...(after && { after }),
    });
    setTeams(page.items);
    setNext(page.next);
    if (admin) setRoles((await api<{ items: Role[] }>(path, 'POST', { action: 'roles' })).items);
  }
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
        Native organization teams can span bound projects. Team roles control this team directory
        only and never grant project access. Existing project-local teams remain separate.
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
                  permissions: renamePermission ? ['teams:read', 'teams:rename'] : ['teams:read'],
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
                      onClick={() =>
                        void mutate({
                          action: 'role-update',
                          roleId: role.id,
                          revision: role.revision,
                          name: role.name,
                          permissions: role.permissions.includes('teams:rename')
                            ? ['teams:read']
                            : ['teams:read', 'teams:rename'],
                        })
                      }
                    >
                      Toggle rename permission
                    </Button>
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
              Organization member ID
              <input
                value={userId}
                maxLength={128}
                onChange={(event) => setUserId(event.target.value)}
              />
            </label>
            <label className="field">
              Team role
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
            <p>
              Projects: {team.projects.join(', ')} · revision {team.revision}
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
    </section>
  );
}
