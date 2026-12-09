import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, ProjectSummary } from '../../contracts.js';
import { Brand } from './Brand.js';

export function Sidebar({
  projects,
  operator,
  openOverview,
  openAccess,
  accessActive,
  overviewActive,
  openSettings,
  settingsActive,
  openTeams,
  teamsActive,
  openGuardian,
  guardianActive,
  openAudit,
  auditActive,
  openGrants,
  grantsActive,
  openOperator,
  operatorActive,
  project,
  activeTenantId,
  open,
  openCatalog,
  catalogActive,
  newProject,
  newTenant,
  lock,
}: {
  projects: ProjectSummary[];
  operator: ConsoleSession;
  openOverview: () => void;
  openAccess: () => void;
  accessActive: boolean;
  overviewActive: boolean;
  openSettings: () => void;
  settingsActive: boolean;
  openTeams: () => void;
  teamsActive: boolean;
  openGuardian: () => void;
  guardianActive: boolean;
  openAudit: () => void;
  auditActive: boolean;
  openGrants: () => void;
  grantsActive: boolean;
  openOperator: () => void;
  operatorActive: boolean;
  project?: ProjectSummary;
  activeTenantId?: string;
  open: (projectId: string, tenantId?: string) => void;
  openCatalog: () => void;
  catalogActive: boolean;
  newProject: () => void;
  newTenant: () => void;
  lock: () => void;
}) {
  return (
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Developer tools" className="projects">
        <h2>Developer Console</h2>
        <button
          type="button"
          className="project-link"
          aria-current={overviewActive ? 'page' : undefined}
          onClick={openOverview}
        >
          Platform overview
        </button>
        <button
          type="button"
          className="project-link"
          aria-current={accessActive ? 'page' : undefined}
          onClick={openAccess}
        >
          Access policy preview
        </button>
        <button
          type="button"
          className="project-link"
          aria-current={catalogActive ? 'page' : undefined}
          onClick={openCatalog}
        >
          Capability catalog
        </button>
        <button
          type="button"
          className="project-link"
          aria-current={teamsActive ? 'page' : undefined}
          onClick={openTeams}
        >
          Teams
        </button>
        <button
          type="button"
          className="project-link"
          aria-current={guardianActive ? 'page' : undefined}
          onClick={openGuardian}
        >
          Guardian
        </button>
        <button
          type="button"
          className="project-link"
          aria-current={settingsActive ? 'page' : undefined}
          onClick={openSettings}
        >
          My settings
        </button>
        {operator.role === 'admin' && (
          <>
            <button type="button" className="project-link" aria-current={auditActive ? 'page' : undefined} onClick={openAudit}>
              Console audit
            </button>
            <button type="button" className="project-link" aria-current={grantsActive ? 'page' : undefined} onClick={openGrants}>
              Managed operator grants
            </button>
          </>
        )}
      </nav>
      {['admin', 'operator'].includes(operator.role) && (
        <nav aria-label="SaaS Operator Console" className="projects">
          <button
            type="button"
            className="project-link"
            aria-current={operatorActive ? 'page' : undefined}
            onClick={openOperator}
          >
            SaaS Operator Console
          </button>
        </nav>
      )}
      <nav aria-label="Projects" className="projects">
        <div className="sidebar-heading">
          <h2>Projects</h2>
          {operator.role === 'admin' && (
            <Button type="button" variant="outlined" onClick={newProject}>
              New project
            </Button>
          )}
        </div>
        {projects.length === 0 && <p className="muted">No projects yet</p>}
        <ul>
          {projects.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="project-link"
                onClick={() => open(item.id, item.tenants[0]?.id)}
                aria-current={project?.id === item.id ? 'true' : undefined}
              >
                <strong>{item.name}</strong>
                <span>
                  {item.tenants.length} {item.tenants.length === 1 ? 'tenant' : 'tenants'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {project && (
        <nav className="projects tenants" aria-label="Tenants">
          <div className="sidebar-heading">
            <h2>Tenants</h2>
            {(operator.role === 'admin' || operator.role === 'editor') && (
              <Button type="button" variant="outlined" onClick={newTenant}>
                Add tenant
              </Button>
            )}
          </div>
          <ul>
            {project.tenants.map((tenant) => (
              <li key={tenant.id}>
                <button
                  type="button"
                  className="tenant-link"
                  aria-current={activeTenantId === tenant.id ? 'page' : undefined}
                  onClick={() => open(project.id, tenant.id)}
                >
                  {tenant.name}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <footer className="sidebar-footer">
        <span>
          Local workspace · {operator.id} ({operator.role})
        </span>
        <Button type="button" variant="text" onClick={lock}>
          Lock console
        </Button>
      </footer>
    </aside>
  );
}
