import type { ProjectSummary } from '../../contracts.js';

export function PlatformOverview({
  projects,
  open,
}: {
  projects: ProjectSummary[];
  open: (projectId: string, tenantId?: string) => void;
}) {
  const tenantCount = projects.reduce((total, project) => total + project.tenants.length, 0);
  return (
    <>
      <header className="page-heading">
        <h1>Platform overview</h1>
        <p>Discover authorized projects and tenants. Runtime health requires a service connection.</p>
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
      <section className="panel">
        <h2>Project directory</h2>
        {projects.length === 0 && <p>No accessible projects.</p>}
        {projects.map((project) => (
          <section key={project.id} className="panel">
            <h3>{project.name}</h3>
            {project.tenants.length === 0 && (
              <button type="button" onClick={() => open(project.id)}>
                Open project
              </button>
            )}
            {project.tenants.map((tenant) => (
              <button
                className="project-link"
                type="button"
                key={tenant.id}
                onClick={() => open(project.id, tenant.id)}
              >
                {tenant.name}
              </button>
            ))}
          </section>
        ))}
      </section>
    </>
  );
}
