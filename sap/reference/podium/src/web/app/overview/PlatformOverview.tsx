import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, Project, ProjectSummary, TenantSummary } from '../../../contracts.js';
import type { consoleApi } from '../../api.js';
import { NameEditor } from './NameEditor.js';
import { RuntimeDirectory } from '../../tenants/runtime/RuntimeDirectory.js';
import { GlobalDirectorySearch } from './GlobalDirectorySearch.js';
import { DeveloperReferenceSearch } from './DeveloperReferenceSearch.js';
import type { DirectorySearchResult } from '../../../directory-search.js';

export function PlatformOverview({
  projects,
  open,
  api,
  operator,
  updateProject,
  updateTenant,
  openResult,
  displayName,
  currentProjectId,
  currentTenantId,
  openCatalog,
  newProject,
}: {
  projects: ProjectSummary[];
  displayName?: string;
  currentProjectId?: string;
  currentTenantId?: string;
  openCatalog: () => void;
  newProject?: () => void;
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  updateProject: (project: Project) => void;
  updateTenant: (projectId: string, tenant: TenantSummary) => void;
  open: (projectId: string, tenantId?: string) => void;
  openResult: (result: DirectorySearchResult) => void;
}) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const visible = projects.filter((project) =>
    [
      project.id,
      project.name,
      ...project.tenants.flatMap((tenant) => [tenant.id, tenant.name]),
    ].some((value) => value.toLowerCase().includes(term)),
  );
  const currentProject = projects.find((project) => project.id === currentProjectId);
  const currentTenant = currentProject?.tenants.find((tenant) => tenant.id === currentTenantId);
  const tenantCount = projects.reduce((total, project) => total + project.tenants.length, 0);
  return (
    <>
      <header className="page-heading">
        <h1>Platform overview</h1>
        <p>
          Discover authorized projects and tenants. Runtime health requires a service connection.
        </p>
      </header>
      <section className="panel summary-grid" aria-label="Accessible inventory">
        <div>
          <h2>Accessible projects</h2>
          <p className="summary-value">{projects.length}</p>
        </div>
        <div>
          <h2>Accessible tenants</h2>
          <p className="summary-value">{tenantCount}</p>
        </div>
      </section>
      <section className="panel getting-started" aria-label="My developer workspace">
        <h2>{displayName ? 'Welcome, ' + displayName : 'Get started with Saplings'}</h2>
        <p>
          Choose a project, add a tenant, configure identity and routing, then connect a runtime
          service.
        </p>
        <div className="quick-start-grid">
          {newProject && (
            <article>
              <h3>01 · Create a project</h3>
              <p>Register an application and its ownership.</p>
              <Button type="button" onClick={newProject}>
                Start project onboarding
              </Button>
            </article>
          )}
          {currentProject && (
            <article>
              <h3>02 · Configure a workspace</h3>
              <p>
                Continue {currentProject.name}
                {currentTenant && ' / ' + currentTenant.name}.
              </p>
              <Button type="button" onClick={() => open(currentProject.id, currentTenant?.id)}>
                Continue {currentProject.name}
                {currentTenant && ' / ' + currentTenant.name}
              </Button>
            </article>
          )}
          <article>
            <h3>03 · Explore capabilities</h3>
            <p>Discover packages, templates and integrations.</p>
            <Button type="button" variant="outlined" onClick={openCatalog}>
              Explore capability catalog
            </Button>
          </article>
        </div>
      </section>
      <GlobalDirectorySearch api={api} openResult={openResult} />
      <DeveloperReferenceSearch api={api} />
      <RuntimeDirectory projects={projects} api={api} operator={operator} open={open} />
      <section className="panel">
        <h2>Project directory</h2>
        {projects.length === 0 && <p>No accessible projects.</p>}
        <label className="field">
          Filter accessible project directory
          <input value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {projects.length > 0 && visible.length === 0 && <p>No matching projects.</p>}
        {visible.map((project) => (
          <section key={project.id} className="panel">
            <h3>{project.name}</h3>
            {operator.role === 'admin' && (
              <NameEditor
                key={project.name}
                label="Project display name"
                initial={project.name}
                save={async (name) =>
                  updateProject(
                    await api<Project>('/projects/' + project.id + '/name', 'PUT', {
                      expectedName: project.name,
                      name,
                    }),
                  )
                }
              />
            )}
            {project.tenants.length === 0 && (
              <button type="button" onClick={() => open(project.id)}>
                Open project
              </button>
            )}
            {project.tenants.map((tenant) => (
              <div key={tenant.id}>
                <button
                  className="project-link"
                  type="button"
                  onClick={() => open(project.id, tenant.id)}
                >
                  {tenant.name}
                </button>
                {(operator.role === 'admin' ||
                  (operator.role === 'editor' &&
                    (!operator.environments || operator.environments.includes('shared')))) && (
                  <NameEditor
                    key={tenant.name}
                    label="Tenant display name"
                    initial={tenant.name}
                    save={async (name) => {
                      const path = '/projects/' + project.id + '/tenants/' + tenant.id;
                      const current = await api<{ name: string; revision: number }>(path);
                      if (current.name !== tenant.name) throw Error('Tenant changed. Reload it.');
                      updateTenant(
                        project.id,
                        await api<TenantSummary>(path + '/name', 'PUT', {
                          name,
                          revision: current.revision,
                        }),
                      );
                    }}
                  />
                )}
              </div>
            ))}
          </section>
        ))}
      </section>
    </>
  );
}
