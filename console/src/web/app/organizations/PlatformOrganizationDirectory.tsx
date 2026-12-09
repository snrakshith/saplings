import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';
import { OrganizationMembers } from './OrganizationMembers.js';
import { OrganizationTeams } from './OrganizationTeams.js';
import { OrganizationProjectBindings } from './OrganizationProjectBindings.js';

type Directory = {
  available: boolean;
  administrationEnabled?: boolean;
  organizations: {
    id: string;
    name: string;
    role: string;
    projects: string[];
    canArchive?: boolean;
    bindingCeilings?: Record<string, string[]>;
  }[];
  creationSlots?: { id: string; name: string }[];
  projectEnvironments?: Record<string, string[]>;
};

export function PlatformOrganizationDirectory({
  api,
  projects,
  onSelectProject,
}: {
  api: ReturnType<typeof consoleApi>;
  projects: ProjectSummary[];
  onSelectProject: (id: string) => void;
}) {
  const [directory, setDirectory] = useState<Directory>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [invitationOrg, setInvitationOrg] = useState('');
  const [invitationCode, setInvitationCode] = useState('');
  const [accepting, setAccepting] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setDirectory(undefined);
    setError('');
    void api<Directory>(
      '/platform-organizations',
      'GET',
      undefined,
      undefined,
      undefined,
      controller.signal,
    ).then(
      (result) => {
        if (!controller.signal.aborted) setDirectory(result);
      },
      (cause) => {
        if (!controller.signal.aborted) setError(message(cause));
      },
    );
    return () => controller.abort();
  }, [api, refresh]);
  return (
    <section className="panel" aria-label="Platform organizations">
      <h2>My platform organizations</h2>
      <p>
        Verified membership and explicit project bindings. Selecting a project does not change your
        existing Console grants.
      </p>
      <Button type="button" onClick={() => setRefresh((value) => value + 1)}>
        Refresh organizations
      </Button>
      {error && <p role="alert">{error}</p>}
      {!directory && !error && <p role="status">Loading organization memberships…</p>}
      {directory && !directory.available && (
        <p role="status">No verified platform organization binding is available.</p>
      )}
      {directory?.administrationEnabled &&
        directory.creationSlots?.map((slot) => (
          <section key={slot.id} className="panel">
            <h3>Provision {slot.name}</h3>
            <p>
              Host-approved organization slot. Creation does not add project grants. Fresh MFA is
              required.
            </p>
            <Button
              type="button"
              disabled={accepting}
              onClick={async () => {
                setAccepting(true);
                setError('');
                setNotice('');
                try {
                  await api('/platform-organizations/create', 'POST', {
                    organizationId: slot.id,
                    name: slot.name,
                  });
                  setNotice('Organization created.');
                  setRefresh((value) => value + 1);
                } catch (cause) {
                  setError(message(cause));
                } finally {
                  setAccepting(false);
                }
              }}
            >
              Create organization
            </Button>
          </section>
        ))}
      {directory?.administrationEnabled && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setAccepting(true);
            setError('');
            setNotice('');
            try {
              await api('/platform-organizations/accept', 'POST', {
                organizationId: invitationOrg.trim(),
                code: invitationCode.trim(),
              });
              setInvitationCode('');
              setInvitationOrg('');
              setNotice('Invitation accepted. Refresh your workspace if needed.');
              setRefresh((value) => value + 1);
            } catch (cause) {
              setError(message(cause));
            } finally {
              setAccepting(false);
            }
          }}
        >
          <h3>Accept an organization invitation</h3>
          <label className="field">
            Organization ID
            <input
              required
              maxLength={128}
              value={invitationOrg}
              onChange={(event) => setInvitationOrg(event.target.value)}
            />
          </label>
          <label className="field">
            Invitation code
            <input
              required
              type="password"
              autoComplete="off"
              maxLength={43}
              value={invitationCode}
              onChange={(event) => setInvitationCode(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={accepting}>
            Accept invitation
          </Button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {directory?.available && directory.organizations.length === 0 && (
        <p>No matching configured organization memberships.</p>
      )}
      {directory?.organizations.map((org) => {
        const visible = projects.filter((project) => org.projects.includes(project.id));
        return (
          <section key={org.id}>
            <h3>{org.name}</h3>
            <p>Organization role: {org.role}</p>
            {directory.administrationEnabled && ['org-owner', 'org-admin'].includes(org.role) && (
              <OrganizationMembers
                key={org.id}
                api={api}
                organizationId={org.id}
                owner={org.role === 'org-owner'}
                canArchive={org.canArchive === true}
                onOrganizationChanged={() => setRefresh((value) => value + 1)}
              />
            )}
            {directory.administrationEnabled && org.role === 'org-owner' && org.bindingCeilings && (
              <OrganizationProjectBindings
                key={org.id}
                api={api}
                organizationId={org.id}
                ceilings={org.bindingCeilings}
                onChanged={() => setRefresh((value) => value + 1)}
              />
            )}
            {directory.administrationEnabled && (
              <OrganizationTeams
                key={org.id}
                api={api}
                organizationId={org.id}
                admin={['org-owner', 'org-admin'].includes(org.role)}
                projects={visible}
              />
            )}
            {visible.length === 0 && <p>No accessible bound projects.</p>}
            <ul>
              {visible.map((project) => (
                <li key={project.id}>
                  <Button type="button" onClick={() => onSelectProject(project.id)}>
                    Teams in {project.name}
                  </Button>
                  {directory.projectEnvironments &&
                    Object.hasOwn(directory.projectEnvironments, project.id) && (
                      <span> · {directory.projectEnvironments[project.id]!.join(', ')}</span>
                    )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
