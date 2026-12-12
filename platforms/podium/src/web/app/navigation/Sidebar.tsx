import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, ProjectSummary } from '../../../contracts.js';
import { searchTenantTools, type TenantTab } from '../../tenants/workspace/workspace-navigation.js';
import { Brand } from './Brand.js';

type NavigationItem = { label: string; active: boolean; open: () => void };

function NavigationGroup({ label, items }: { label: string; items: NavigationItem[] }) {
  return (
    <nav aria-label={label} className="sidebar-group">
      <h2>{label}</h2>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          className="project-link sidebar-item"
          aria-current={item.active ? 'page' : undefined}
          onClick={item.open}
        >
          <span className="sidebar-marker" aria-hidden="true" />
          {item.label}
        </button>
      ))}
    </nav>
  );
}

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
  selectedTenantId,
  activeTab,
  openTool,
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
  selectedTenantId?: string;
  activeTab?: TenantTab;
  openTool: (tab: TenantTab) => void;
  open: (projectId: string, tenantId?: string) => void;
  openCatalog: () => void;
  catalogActive: boolean;
  newProject: () => void;
  newTenant: () => void;
  lock: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [query, setQuery] = useState('');
  const [toolQuery,setToolQuery]=useState('');
  const toolGroups=searchTenantTools(toolQuery,activeTab);
  const term = query.trim().toLowerCase();
  const matches = (...values: string[]) =>
    values.some((value) => value.toLowerCase().includes(term));
  const visible = projects.filter((item) =>
    matches(item.name, item.id, ...item.tenants.flatMap((tenant) => [tenant.name, tenant.id])),
  );
  const tenants =
    project?.tenants.filter((item) => matches(project.name, project.id, item.name, item.id)) ?? [];
  const selectedTenant = project?.tenants.find((item) => item.id === selectedTenantId);
  return (
    <aside className="sidebar console-sidebar" aria-label="Console navigation">
      <div className="sidebar-top">
        <Brand />
        <button
          type="button"
          className="sidebar-toggle"
          aria-expanded={expanded}
          aria-controls="console-navigation"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Hide navigation' : 'Show navigation'}
        </button>
      </div>
      <div id="console-navigation" className="sidebar-content" hidden={!expanded}>
        <NavigationGroup
          label="Developer tools"
          items={[
            { label: 'Platform overview', active: overviewActive, open: openOverview },
            { label: 'Capability catalog', active: catalogActive, open: openCatalog },
            { label: 'Teams', active: teamsActive, open: openTeams },
          ]}
        />
        <nav aria-label="Projects" className="projects sidebar-group">
          <div className="sidebar-heading">
            <h2>
              Projects <span className="sidebar-count">{projects.length}</span>
            </h2>
            {operator.role === 'admin' && (
              <Button type="button" variant="outlined" onClick={newProject}>
                New project
              </Button>
            )}
          </div>
          <label className="sidebar-search">
            <span>Find project or tenant</span>
            <input
              type="search"
              value={query}
              placeholder="Search workspaces"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {!projects.length && <p className="muted">No projects yet</p>}
          {!!projects.length && !visible.length && (
            <p role="status" className="muted">
              No matching projects
            </p>
          )}
          <ul>
            {visible.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="project-link sidebar-workspace-link"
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
          <nav className="projects tenants sidebar-group" aria-label="Tenants">
            <div className="sidebar-heading">
              <h2>
                Tenants <span className="sidebar-count">{project.tenants.length}</span>
              </h2>
              {['admin', 'editor'].includes(operator.role) && (
                <Button type="button" variant="outlined" onClick={newTenant}>
                  Add tenant
                </Button>
              )}
            </div>
            <ul>
              {tenants.map((tenant) => (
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
            {!tenants.length && (
              <p className="muted">
                {project.tenants.length ? 'No matching tenants' : 'No tenants yet'}
              </p>
            )}
          </nav>
        )}
        {selectedTenant && (
          <nav aria-label="Project tools" className="sidebar-group sidebar-tools">
            <h2>Project tools</h2>
            <p className="sidebar-scope">{selectedTenant.name}</p>
            <label className="sidebar-search"><span>Find project tools</span><input type="search" value={toolQuery} onChange={event=>setToolQuery(event.target.value)} placeholder="Flow, Altair, analytics…"/></label>
            {!toolGroups.length&&<p role="status">No matching tools</p>}
            {toolGroups.map((group) => (
              <details key={group.label} open>
                <summary>{group.label}</summary>
                {group.tools.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className="project-link sidebar-item"
                    aria-label={'Open ' + tab + ' in workspace'}
                    aria-current={activeTab === tab ? 'page' : undefined}
                    onClick={() => openTool(tab)}
                  >
                    <span className="sidebar-marker" aria-hidden="true" />
                    {tab}
                  </button>
                ))}
              </details>
            ))}
          </nav>
        )}
        <NavigationGroup
          label="Security and governance"
          items={[
            { label: 'Guardian', active: guardianActive, open: openGuardian },
            { label: 'Access policy preview', active: accessActive, open: openAccess },
            ...(operator.role === 'admin'
              ? [
                  { label: 'Console audit', active: auditActive, open: openAudit },
                  { label: 'Managed operator grants', active: grantsActive, open: openGrants },
                ]
              : []),
          ]}
        />
        {['admin', 'operator'].includes(operator.role) && (
          <NavigationGroup
            label="SaaS Operator Console"
            items={[{ label: 'SaaS Operator Console', active: operatorActive, open: openOperator }]}
          />
        )}
        <NavigationGroup
          label="Account"
          items={[{ label: 'My settings', active: settingsActive, open: openSettings }]}
        />
      </div>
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
