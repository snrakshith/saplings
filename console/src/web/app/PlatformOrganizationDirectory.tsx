import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../contracts.js';
import { message, type consoleApi } from '../api.js';
import { OrganizationMembers } from './OrganizationMembers.js';
import { OrganizationTeams } from './OrganizationTeams.js';

type Directory = {
  available: boolean;
  administrationEnabled?: boolean;
  organizations: { id: string; name: string; role: string; projects: string[] }[];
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
        Verified membership and explicit project bindings. Selecting a project does not change
        your existing Console grants.
      </p>
      <Button type="button" onClick={() => setRefresh((value) => value + 1)}>
        Refresh organizations
      </Button>
      {error && <p role="alert">{error}</p>}
      {!directory && !error && <p role="status">Loading organization memberships…</p>}
      {directory && !directory.available && (
        <p role="status">No verified platform organization binding is available.</p>
      )}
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
              <OrganizationMembers key={org.id} api={api} organizationId={org.id} owner={org.role === 'org-owner'} />
            )}
            {directory.administrationEnabled && (
              <OrganizationTeams key={org.id} api={api} organizationId={org.id} admin={['org-owner', 'org-admin'].includes(org.role)} projects={visible} />
            )}
            {visible.length === 0 && <p>No accessible bound projects.</p>}
            <ul>
              {visible.map((project) => (
                <li key={project.id}>
                  <Button type="button" onClick={() => onSelectProject(project.id)}>
                    Teams in {project.name}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
