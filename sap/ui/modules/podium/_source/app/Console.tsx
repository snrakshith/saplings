import { SecurityEvidenceWorkspace } from '../catalog/quality/SecurityEvidenceWorkspace.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, useTheme } from '@saplings/murphi-ui';
import type { ConsoleSession, Project, ProjectSummary, Tenant } from '../../contracts.js';
import { consoleApi, tenantPath } from '../api.js';
import { ConsoleAudit } from './governance/ConsoleAudit.js';
import { CatalogWorkspace } from '../catalog/CatalogWorkspace.js';
import { readJourneyLink } from '../catalog/golden-path-links.js';
import { ProjectSelfService } from '../projects/self-service/ProjectSelfService.js';
import { ProjectForm } from '../projects/ProjectForm.js';
import { useProjectRefresh } from '../projects/useProjectRefresh.js';
import { TenantForm } from '../tenants/TenantForm.js';
import { TenantLoader } from '../tenants/workspace/TenantLoader.js';
import type { TenantTab } from '../tenants/workspace/workspace-navigation.js';
import { Sidebar } from './navigation/Sidebar.js';
import { TeamAdministration } from '../catalog/teams/TeamAdministration.js';
import { PlatformOrganizationDirectory } from './organizations/PlatformOrganizationDirectory.js';
import { MySettings } from './settings/MySettings.js';
import type { PersonalSettingsView } from '../../personal-settings.js';
import { personalSettingsRequest } from './settings/personal-settings-api.js';
import { tokensFor } from './theme.js';
import { PlatformOverview } from './overview/PlatformOverview.js';
import { AccessPreview } from './governance/AccessPreview.js';
import { OperatorGrants } from './governance/OperatorGrants.js';
import { ServiceWorkspace } from '../services/ServiceWorkspace.js';
import {
  projectEnvironment,
  restoreWorkspaceContext,
  validProjectPreferences,
  workspaceEnvironments,
} from './workspace/workspace-context.js';

type Selection = { projectId: string; tenantId?: string };
type Screen =
  | 'overview'
  | 'project'
  | 'tenant'
  | 'workspace'
  | 'catalog'
  | 'audit'
  | 'operator'
  | 'access'
  | 'grants'
  | 'settings'
  | 'teams'
  | 'guardian';

export function Console({
  token,
  initial,
  operator,
  lock,
}: {
  token: string;
  initial: ProjectSummary[];
  operator: ConsoleSession;
  lock: () => void;
}) {
  const api = useMemo(() => consoleApi(token), [token]);
  const [personal, setPersonal] = useState<PersonalSettingsView>();
  const [personalError, setPersonalError] = useState('');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');
  const themeMode = personal?.settings.theme ?? previewTheme;
  const { setMode } = useTheme();
  useEffect(() => {
    setMode(themeMode);
    return () => setMode('light');
  }, [setMode, themeMode]);
  useEffect(() => {
    const controller = new AbortController();
    setPersonal(undefined);
    setPersonalError('');
    if (token === '')
      void personalSettingsRequest(undefined, controller.signal).then(
        (view) => {
          if (!controller.signal.aborted) setPersonal(view);
        },
        () => {
          if (!controller.signal.aborted) setPersonalError('Personal settings unavailable.');
        },
      );
    return () => controller.abort();
  }, [token, operator.id]);
  const [projects, setProjects] = useState(initial);
  const storageKey = 'saplings-console-context:' + operator.id;
  const [restored] = useState(() => {
    let saved: unknown;
    try {
      saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    } catch {
      // Storage can be unavailable; selection still works in memory.
    }
    return restoreWorkspaceContext(initial, operator, saved);
  });
  const [selection, select] = useState<Selection>(() => ({
    projectId: restored.projectId,
    tenantId: restored.tenantId,
  }));
  const [projectEnvironments, setProjectEnvironments] = useState<Record<string, string>>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey + ':projects') ?? '{}');
      return validProjectPreferences(initial, operator, {
        [restored.projectId]: restored.environment,
        ...saved,
      });
    } catch {
      return validProjectPreferences(initial, operator, {
        [restored.projectId]: restored.environment,
      });
    }
  });
  const project = selection.projectId
    ? projects.find((item) => item.id === selection.projectId)
    : projects[0];
  const tenantId = selection.projectId
    ? project?.tenants.find((item) => item.id === selection.tenantId)?.id
    : project?.tenants[0]?.id;
  const activeProjectId = project?.id ?? '';
  const allowedEnvironments = activeProjectId
    ? workspaceEnvironments(operator, activeProjectId)
    : [];
  const effectiveEnvironment = projectEnvironment(
    projects,
    operator,
    activeProjectId,
    projectEnvironments,
  );
  useEffect(() => {
    setProjectEnvironments((current) => {
      const next = validProjectPreferences(projects, operator, current);
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [projects, operator]);
  const setEnvironment = (value: string) => {
    if (!activeProjectId || (value && !allowedEnvironments.includes(value))) return;
    setProjectEnvironments((current) => ({ ...current, [activeProjectId]: value }));
  };
  useEffect(() => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ projectId: activeProjectId, tenantId, environment: effectiveEnvironment }),
      );
      sessionStorage.setItem(
        storageKey + ':projects',
        JSON.stringify(validProjectPreferences(projects, operator, projectEnvironments)),
      );
    } catch {
      // Non-secret preference persistence is optional.
    }
  }, [
    storageKey,
    activeProjectId,
    tenantId,
    effectiveEnvironment,
    projectEnvironments,
    projects,
    operator,
  ]);
  const [screen, setScreen] = useState<Screen>('overview');
  const [tenantTab, setTenantTab] = useState<TenantTab>('Onboarding');
  const [catalogInitialGroup, setCatalogInitialGroup] = useState<'packages' | 'scaffolds'>(
    'packages',
  );
  const refresh = useCallback(
    (snapshot: ProjectSummary[]) => {
      setProjects((current) => {
        // Browser snapshots can shrink when live membership or a project grant is revoked.
        // Do not retain inaccessible projects or tenants in browser state.
        if (token === '') return snapshot;
        // Local credential project and tenant creation is additive.
        const merged = new Map(current.map((project) => [project.id, project]));
        for (const project of snapshot) {
          const tenants = new Map(
            merged.get(project.id)?.tenants.map((tenant) => [tenant.id, tenant]),
          );
          for (const tenant of project.tenants) tenants.set(tenant.id, tenant);
          merged.set(project.id, { ...project, tenants: [...tenants.values()] });
        }
        return [...merged.values()];
      });
    },
    [token],
  );
  useProjectRefresh(api, refresh);
  useEffect(() => {
    const openJourney = () => {
      const link = readJourneyLink(location.hash);
      if (!link) return;
      const p = projects.find((p) => p.id === link.project);
      if (
        !p ||
        !p.tenants.some((t) => t.id === link.tenant) ||
        !workspaceEnvironments(operator, link.project).includes(link.environment)
      )
        return;
      select({ projectId: link.project, tenantId: link.tenant });
      setProjectEnvironments((current) => ({ ...current, [link.project]: link.environment }));
      setCatalogInitialGroup('scaffolds');
      setScreen('catalog');
    };
    openJourney();
    window.addEventListener('hashchange', openJourney);
    return () => window.removeEventListener('hashchange', openJourney);
  }, [projects, operator]);
  const open = (projectId: string, tenantId?: string) => {
    select({ projectId, tenantId });
    setTenantTab('Onboarding');
    setScreen('workspace');
  };
  return (
    <div className="console-layout" data-theme={themeMode} style={tokensFor(themeMode)}>
      <a
        className="skip-link"
        href="#workspace"
        onClick={() => document.getElementById('workspace')?.focus()}
      >
        Skip to workspace
      </a>
      <Sidebar
        projects={projects}
        operator={operator}
        openOverview={() => setScreen('overview')}
        openAccess={() => setScreen('access')}
        accessActive={screen === 'access'}
        overviewActive={screen === 'overview'}
        openSettings={() => setScreen('settings')}
        settingsActive={screen === 'settings'}
        openTeams={() => setScreen('teams')}
        teamsActive={screen === 'teams'}
        openGuardian={() => setScreen('guardian')}
        guardianActive={screen === 'guardian'}
        openAudit={() => setScreen('audit')}
        auditActive={screen === 'audit'}
        openGrants={() => setScreen('grants')}
        grantsActive={screen === 'grants'}
        openOperator={() => {
          if (!tenantId) {
            const available = projects.find((item) => item.tenants.length > 0);
            if (available) select({ projectId: available.id, tenantId: available.tenants[0].id });
          }
          setScreen('operator');
        }}
        operatorActive={screen === 'operator'}
        project={screen === 'project' ? undefined : project}
        activeTenantId={screen === 'workspace' ? tenantId : undefined}
        selectedTenantId={tenantId}
        activeTab={screen === 'workspace' ? tenantTab : undefined}
        openTool={(tab) => {
          if (!project || !tenantId) return;
          setTenantTab(tab);
          setScreen('workspace');
        }}
        open={open}
        openCatalog={() => {
          setCatalogInitialGroup('packages');
          setScreen('catalog');
        }}
        catalogActive={screen === 'catalog'}
        newProject={() => setScreen('project')}
        newTenant={() => setScreen('tenant')}
        lock={lock}
      />
      <main className="workspace" id="workspace" tabIndex={-1}>
        <section className="panel workspace-context" aria-label="Current workspace context">
          <div className="context-heading">
            <strong>Workspace context</strong>
            <span className="muted">Applies across project tools</span>
            {token !== '' && (
              <Button
                type="button"
                variant="outlined"
                onClick={() => setPreviewTheme((mode) => (mode === 'light' ? 'dark' : 'light'))}
              >
                {themeMode === 'light' ? 'Use dark theme' : 'Use light theme'}
              </Button>
            )}
          </div>
          <div className="fields">
            <label className="field">
              Workspace project
              <select
                aria-label="Workspace project"
                value={project?.id ?? ''}
                disabled={!projects.length}
                onChange={(event) => {
                  const selected = projects.find((item) => item.id === event.target.value);
                  if (selected) {
                    select({ projectId: selected.id, tenantId: selected.tenants[0]?.id });
                    setTenantTab('Onboarding');
                  }
                }}
              >
                {!project && (
                  <option value="">{projects.length ? 'Choose a project' : 'No projects'}</option>
                )}
                {projects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Workspace tenant
              <select
                aria-label="Workspace tenant"
                value={tenantId ?? ''}
                disabled={!project}
                onChange={(event) => {
                  if (project) {
                    select({ projectId: project.id, tenantId: event.target.value || undefined });
                    setTenantTab('Onboarding');
                  }
                }}
              >
                <option value="">No tenant selected</option>
                {project?.tenants.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Workspace environment
              <select
                aria-label="Workspace environment"
                value={effectiveEnvironment}
                disabled={!allowedEnvironments.length}
                onChange={(event) => setEnvironment(event.target.value)}
              >
                <option value="" disabled={allowedEnvironments.includes('shared')}>
                  Choose an environment
                </option>
                {allowedEnvironments.map((item) => (
                  <option key={item} value={item}>
                    {item === 'shared'
                      ? 'Shared draft'
                      : item === 'default'
                        ? 'Configured default target'
                        : item}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="context-note">
            Navigation scope only · runtime credentials are never saved here.
          </p>
        </section>
        {screen === 'overview' ? (
          <PlatformOverview
            openCatalog={() => {
              setCatalogInitialGroup('packages');
              setScreen('catalog');
            }}
            newProject={operator.role === 'admin' ? () => setScreen('project') : undefined}
            projects={projects}
            displayName={personal?.settings.displayName}
            currentProjectId={selection.projectId}
            currentTenantId={selection.tenantId}
            open={open}
            openResult={(result) => {
              if (!projects.some((project) => project.id === result.projectId)) return;
              if (result.kind === 'tenant') open(result.projectId, result.id);
              else if (result.kind === 'project' || result.kind === 'application')
                open(result.projectId);
              else {
                select({ projectId: result.projectId });
                if (result.kind === 'team') setScreen('teams');
                else {
                  setCatalogInitialGroup('scaffolds');
                  setScreen('catalog');
                }
              }
            }}
            api={api}
            operator={operator}
            updateProject={(updated) =>
              setProjects((current) =>
                current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
              )
            }
            updateTenant={(projectId, updated) =>
              setProjects((current) =>
                current.map((item) =>
                  item.id === projectId
                    ? {
                        ...item,
                        tenants: item.tenants.map((tenant) =>
                          tenant.id === updated.id
                            ? { id: updated.id, name: updated.name }
                            : tenant,
                        ),
                      }
                    : item,
                ),
              )
            }
          />
        ) : screen === 'settings' ? (
          <MySettings
            operator={operator}
            browserSession={token === ''}
            personal={personal}
            personalError={personalError}
            onPersonalSaved={setPersonal}
            lock={lock}
            openAccess={() => setScreen('access')}
          />
        ) : screen === 'teams' ? (
          <>
            <header className="page-heading">
              <h1>Teams</h1>
              <p>Manage teams in the selected project. Team roles never grant project access.</p>
            </header>
            {token === '' && (
              <PlatformOrganizationDirectory
                api={api}
                projects={projects}
                onSelectProject={(projectId) => select({ projectId })}
              />
            )}
            {project ? (
              <TeamAdministration
                key={project.id}
                api={api}
                operator={operator}
                projectId={project.id}
              />
            ) : (
              <p role="status">Select an accessible project to manage its teams.</p>
            )}
          </>
        ) : screen === 'guardian' ? (
          <>
            <header className="page-heading">
              <h1>Guardian</h1>
              <p>Security evidence, runtime findings and remediation for the selected workspace.</p>
            </header>
            {project ? (
              <SecurityEvidenceWorkspace
                key={JSON.stringify([project.id, tenantId, effectiveEnvironment])}
                api={api}
                operator={operator}
                projectId={project.id}
                tenantId={tenantId}
                environment={effectiveEnvironment}
              />
            ) : (
              <section className="panel empty">
                <h2>Select a project</h2>
                <p>Choose an accessible project to review security evidence.</p>
              </section>
            )}
          </>
        ) : screen === 'access' ? (
          <AccessPreview
            key={JSON.stringify([project?.id, tenantId, effectiveEnvironment])}
            api={api}
            projectId={project?.id}
            tenantId={tenantId}
            environment={effectiveEnvironment}
          />
        ) : screen === 'grants' && operator.role === 'admin' ? (
          <OperatorGrants api={api} projects={projects} />
        ) : screen === 'operator' ? (
          <>
            <header className="page-heading">
              <h1>SaaS Operator Console</h1>
              <p>Operate an application using its separately verified service credential.</p>
            </header>
            {['admin', 'operator'].includes(operator.role) && project && tenantId ? (
              <>
                <ServiceWorkspace
                  key={JSON.stringify([project.id, tenantId, effectiveEnvironment])}
                  api={api}
                  path={tenantPath(project.id, tenantId)}
                  section="Operations"
                  preferredEnvironment={effectiveEnvironment}
                />
              </>
            ) : (
              <p>An operator grant and configured tenant are required.</p>
            )}
          </>
        ) : screen === 'audit' ? (
          <ConsoleAudit api={api} />
        ) : screen === 'catalog' ? (
          <CatalogWorkspace
            api={api}
            operator={operator}
            projectId={project?.id}
            initialGroup={catalogInitialGroup}
            environment={effectiveEnvironment}
            tenantId={tenantId}
            openTeams={() => setScreen('teams')}
            key={catalogInitialGroup}
          />
        ) : screen === 'project' ? (
          <>
            <header className="page-heading">
              <h1>Project onboarding</h1>
            </header>
            {operator.role === 'admin' && (
              <ProjectSelfService
                api={api}
                operatorId={operator.id}
                openProject={async (projectId) => {
                  const snapshot = await api<ProjectSummary[]>('/projects');
                  if (!snapshot.some((item) => item.id === projectId))
                    throw Error('Registered project unavailable.');
                  refresh(snapshot);
                  select({ projectId });
                  setCatalogInitialGroup('scaffolds');
                  setScreen('catalog');
                }}
              />
            )}
            <ProjectForm
              close={() => setScreen('workspace')}
              create={async (input) => {
                const result = await api<Project>('/projects', 'POST', input);
                setProjects((list) => [...list, { ...result, tenants: [] }]);
                select({ projectId: result.id });
                setScreen('tenant');
              }}
            />
          </>
        ) : project && screen === 'tenant' ? (
          <>
            <header className="page-heading">
              <h1>{project.name}</h1>
            </header>
            <TenantForm
              key={project.id}
              close={() => setScreen('workspace')}
              create={async (payload) => {
                const result = await api<Tenant>(
                  '/projects/' + encodeURIComponent(project.id) + '/tenants',
                  'POST',
                  payload,
                );
                setProjects((list) =>
                  list.map((item) =>
                    item.id === project.id
                      ? {
                          ...item,
                          tenants: [...item.tenants, { id: result.id, name: result.name }],
                        }
                      : item,
                  ),
                );
                open(project.id, result.id);
                return result;
              }}
            />
          </>
        ) : project && tenantId ? (
          <TenantLoader
            key={project.id + '/' + tenantId}
            api={api}
            project={project}
            tenantId={tenantId}
            operator={operator}
            preferredEnvironment={effectiveEnvironment}
            activeTab={tenantTab}
            onTabChange={setTenantTab}
          />
        ) : (
          <>
            <header className="page-heading">
              <h1>{project?.name ?? 'Project onboarding'}</h1>
            </header>
            <section className="panel empty">
              <h2>{project ? 'Onboard your first tenant' : 'Create your first project'}</h2>
              <p>
                {project
                  ? 'Give the tenant its own Kingsman realm and Harbor route configuration. Start from a template or import existing files.'
                  : 'Bring a new or existing application into Saplings by setting up tenants, OIDC clients, and gateway routes.'}
              </p>
              {(operator.role === 'admin' || (project && operator.role === 'editor')) && (
                <Button type="button" onClick={() => setScreen(project ? 'tenant' : 'project')}>
                  {project ? 'Add tenant' : 'Create project'}
                </Button>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
