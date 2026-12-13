import { DeliveryWorkspace } from '../../services/delivery/DeliveryWorkspace.js';
import { FeatureOverview } from '../../components/FeatureOverview.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { environments } from '../../../environments.js';
import { workspaceEnvironments } from '../../app/workspace/workspace-context.js';
import type { ConsoleSession, Project, Tenant } from '../../../contracts.js';
import { type consoleApi, message, tenantPath } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { Gateway } from '../../gateway/Gateway.js';
import { Identity } from '../../identity/Identity.js';
import { TenantOnboarding } from '../../onboarding/TenantOnboarding.js';
import { ServiceWorkspace } from '../../services/ServiceWorkspace.js';
import { EnvironmentPlatform } from '../configuration/EnvironmentPlatform.js';
import { ConfigEditor } from '../configuration/ConfigEditor.js';
import { ConfigExport } from '../configuration/ConfigExport.js';
import { RuntimeTenant } from '../runtime/RuntimeTenant.js';
import { HarborRuntimeWorkspace } from '../../gateway/runtime/HarborRuntimeWorkspace.js';
import { OffboardingWorkspace } from '../runtime/OffboardingWorkspace.js';
import { PlatformSummary } from './PlatformSummary.js';
import { KingsmanRedirectValidation } from '../../identity/runtime/KingsmanRedirectValidation.js';
import { RuntimeInspection } from '../runtime/RuntimeInspection.js';
import { KingsmanRuntimeAdmin } from '../../identity/runtime/KingsmanRuntimeAdmin.js';
import { AdapterGovernanceWorkspace } from '../../catalog/adapters/AdapterGovernanceWorkspace.js';

import { tenantToolGroups, type TenantTab as Tab } from './workspace-navigation.js';

export function TenantWorkspace({
  api,
  project,
  initial,
  operator,
  preferredEnvironment,
  activeTab,
  onTabChange,
}: {
  api: ReturnType<typeof consoleApi>;
  project: Project;
  initial: Tenant;
  operator: ConsoleSession;
  preferredEnvironment?: string;
  activeTab?: Tab;
  onTabChange?: (tab: Tab) => void;
}) {
  const [tenant, setTenant] = useState(initial);
  const [localTab, setLocalTab] = useState<Tab>('Onboarding');
  const tab = activeTab ?? localTab;
  const setTab = (next: Tab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [notice, setNotice] = useState('');
  const [reloadError, setReloadError] = useState('');
  const [onboardingRefresh, refreshOnboarding] = useState(0);
  const grants = workspaceEnvironments(operator, project.id);
  const shared = grants.includes('shared');
  const allowed = environments.filter((environment) => grants.includes(environment));
  const draftEnvironment = allowed.find((item) => item === preferredEnvironment) ?? '';
  const sharedSelected = preferredEnvironment === 'shared' && shared;
  const scopeReady = Boolean(draftEnvironment || sharedSelected);
  const path = tenantPath(project.id, tenant.id);
  const { kingsman, harbor } = tenant;
  const routeCount = harbor.spec.services.reduce(
    (total, service) => total + service.routes.length,
    0,
  );
  const clientCount = kingsman.spec.clients.length;
  const save = async (config: unknown) => {
    setNotice('');
    const updated = await api<Tenant>(path, 'PUT', { revision: tenant.revision, config });
    setTenant(updated);
    setNotice('Configuration saved at revision ' + updated.revision + '.');
  };

  return (
    <>
      <header className="page-heading">
        <div>
          <p className="breadcrumb">
            {project.name} <span>/</span> Tenants
          </p>
          <h1>{tenant.name}</h1>
          <p className="muted">{tenant.id}</p>
        </div>
        <span className="status">
          <span aria-hidden="true" /> Draft · revision {tenant.revision}
        </span>
      </header>
      <section className="scope-banner" aria-label="Tenant configuration scope">
        <strong>{preferredEnvironment || 'No environment selected'}</strong>
        <span>
          Change environment in Workspace context. Kingsman, Harbor and Configuration edit the
          shared native draft; use Environment platform for environment-specific native drafts.
        </span>
      </section>
      <nav aria-label="Tenant settings">
        {tenantToolGroups.map(group=>(
          <section key={group.label} aria-label={group.label}>
            <h3>{group.label}</h3>
            <div className="tabs tenant-tabs">
              {group.tools.map(name=>(
                <button key={name} type="button" aria-current={tab===name?'page':undefined}
                  onClick={()=>{setTab(name);setNotice('');}}>{name}</button>
              ))}
            </div>
          </section>
        ))}
      </nav>
      <div className="notice" role="status">
        {notice}
      </div>
      {tab === 'Overview' && (
        <>
          <FeatureOverview
            title="Project workspace overview"
            description="Configure identity, routing and application capabilities, then connect a trusted runtime."
            scope="Saved tenant draft · not live health"
            metrics={[
              { label: 'OIDC clients', value: clientCount },
              { label: 'Gateway routes', value: routeCount },
              { label: 'Draft revision', value: tenant.revision },
              { label: 'Selected scope', value: preferredEnvironment || 'Not selected' },
            ]}
          />
          <section className="panel">
            <h2>Get your application ready</h2>
            <p>
              Follow the setup sequence or open any tool directly. Saved drafts do not prove
              deployment.
            </p>
            <div className="feature-card-grid">
              {(
                [
                  [
                    'Onboarding',
                    'SDK capabilities',
                    'Create and validate setup drafts for application capabilities.',
                    'Open setup checklist',
                  ],
                  [
                    'Kingsman',
                    'Identity and access',
                    'Configure the issuer and OIDC clients. Inspect runtime identity when connected.',
                    'Manage identity',
                  ],
                  [
                    'Harbor',
                    'API gateway',
                    'Define routes and upstreams, then inspect runtime routing and policies.',
                    'Manage routes',
                  ],
                  [
                    'Environment platform',
                    'Environment configuration',
                    'Review independent native drafts and promote revisions.',
                    'Manage environment',
                  ],
                  [
                    'Adapters',
                    'Provider integrations',
                    'Review binding metadata and provider compatibility.',
                    'Manage adapters',
                  ],
                  [
                    'Operations',
                    'Application operations',
                    'Connect the application service to inspect and manage runtime capabilities.',
                    'Open operations',
                  ],
                ] as const
              ).map(([destination, title, description, action], index) => (
                <article className="feature-card" key={destination}>
                  <span className="feature-eyebrow">Step {index + 1}</span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                  <Button type="button" variant="outlined" onClick={() => setTab(destination)}>
                    {action}
                  </Button>
                </article>
              ))}
            </div>
          </section>
          <section className="panel">
            <h2>Application tools</h2>
            <div className="feature-card-grid">
              {(['Remote Config', 'Miner', 'Configuration', 'Export'] as const).map(
                (destination) => (
                  <button
                    className="feature-shortcut"
                    key={destination}
                    type="button"
                    onClick={() => setTab(destination)}
                  >
                    {destination} <span aria-hidden="true">→</span>
                  </button>
                ),
              )}
            </div>
          </section>
        </>
      )}
      {tab === 'Onboarding' && (
        <>
          <FeatureOverview
            title="Application setup"
            description="Start with the SDK checklist. Open Overview for the full project journey."
            scope="Draft setup"
            actions={
              <Button type="button" variant="outlined" onClick={() => setTab('Overview')}>
                Open workspace overview
              </Button>
            }
          />
          {draftEnvironment && (
            <RuntimeTenant
              key={draftEnvironment}
              api={api}
              path={path + '/environments/' + draftEnvironment + '/runtime-tenant'}
              operator={operator}
            />
          )}
          {draftEnvironment && (
            <OffboardingWorkspace
              key={draftEnvironment}
              api={api}
              operator={operator}
              tenantId={tenant.id}
              path={path + '/environments/' + draftEnvironment + '/runtime-tenant/offboarding'}
            />
          )}
          {!scopeReady ? (
            <section className="panel empty">
              <h2>Choose a workspace environment</h2>
              <p>Select a granted environment or Shared draft above to continue onboarding.</p>
            </section>
          ) : (
            <TenantOnboarding
              key={onboardingRefresh + '/' + draftEnvironment}
              api={api}
              path={path}
              projectId={project.id}
              tenantId={tenant.id}
              environment={draftEnvironment || undefined}
              navigate={setTab}
              platforms={
                !draftEnvironment && (
                  <PlatformSummary
                    kingsman={kingsman}
                    harbor={harbor}
                    onIdentity={() => setTab('Kingsman')}
                    onRoutes={() => setTab('Harbor')}
                  />
                )
              }
            />
          )}
        </>
      )}
      {tab === 'Kingsman' && (
        <>
          <Identity config={kingsman} save={(config) => save({ kingsman: config, harbor })} />
          {!draftEnvironment && (
            <p className="scope-banner">
              Select a runtime environment above to inspect live Kingsman status.
            </p>
          )}
          {draftEnvironment && (
            <RuntimeInspection
              key={'kingsman-' + draftEnvironment}
              api={api}
              path={path + '/environments/' + draftEnvironment + '/runtime-inspection/kingsman'}
              view="kingsman"
            />
          )}
          {draftEnvironment && ['admin', 'operator'].includes(operator.role) && (
            <KingsmanRuntimeAdmin
              key={'admin-' + draftEnvironment}
              api={api}
              path={path + '/environments/' + draftEnvironment + '/kingsman-admin'}
            />
          )}
          {draftEnvironment && (
            <KingsmanRedirectValidation
              key={draftEnvironment}
              api={api}
              path={path + '/environments/' + draftEnvironment + '/kingsman-redirect-validation'}
            />
          )}
        </>
      )}
      {tab === 'Harbor' && (
        <>
          <Gateway config={harbor} save={(config) => save({ kingsman, harbor: config })} />
          {!draftEnvironment && (
            <p className="scope-banner">
              Select a runtime environment above to inspect live Harbor status.
            </p>
          )}
          {draftEnvironment && (
            <RuntimeInspection
              key={'harbor-' + draftEnvironment}
              api={api}
              path={path + '/environments/' + draftEnvironment + '/runtime-inspection/harbor'}
              view="harbor"
            />
          )}
          {draftEnvironment && (
            <HarborRuntimeWorkspace
              key={draftEnvironment}
              api={api}
              operator={operator}
              path={path + '/environments/' + draftEnvironment + '/harbor-runtime'}
              platformPath={path + '/environments/' + draftEnvironment + '/platform'}
            />
          )}
        </>
      )}
      {tab === 'Environment platform' && (
        <EnvironmentPlatform
          key={preferredEnvironment}
          api={api}
          path={path}
          allowed={allowed}
          sharedConfig={{ kingsman, harbor }}
          canEdit={operator.role === 'admin' || operator.role === 'editor'}
          preferredEnvironment={preferredEnvironment}
        />
      )}
      {tab === 'Adapters' && !draftEnvironment && (
        <section className="panel empty">
          <h2>Choose a runtime environment</h2>
          <p>Managed adapter bindings require a specific environment.</p>
        </section>
      )}
      {tab === 'Adapters' && draftEnvironment && (
        <AdapterGovernanceWorkspace
          key={tenant.id + '/' + draftEnvironment}
          api={api}
          operator={operator}
          projectId={project.id}
          initialTenant={{ id: tenant.id, name: tenant.name }}
          initialEnvironment={draftEnvironment}
          fixedScope
        />
      )}
      {(tab === 'Flow' || tab === 'Altair') && (
        draftEnvironment ? (
          <DeliveryWorkspace
            key={JSON.stringify([project.id, tenant.id, draftEnvironment, tab])}
            api={api}
            path={path + '/environments/' + draftEnvironment + '/delivery-platform'}
            projectId={project.id}
            tenantId={tenant.id}
            environment={draftEnvironment}
            domain={tab === 'Flow' ? 'flow' : 'altair'}
          />
        ) : (
          <section className="panel empty">
            <h2>Choose a runtime environment</h2>
            <p>Delivery and data capabilities require a specific environment.</p>
          </section>
        )
      )}
      {tab === 'Configuration' && (
        <ConfigEditor key={tenant.revision} config={{ kingsman, harbor }} save={save} />
      )}
      {(tab === 'Remote Config' || tab === 'Miner' || tab === 'Operations') && (
        <ServiceWorkspace
          key={JSON.stringify([tab, preferredEnvironment])}
          api={api}
          path={path}
          section={tab}
          preferredEnvironment={preferredEnvironment}
        />
      )}
      {tab === 'Export' && (
        <ConfigExport project={project} tenant={tenant} config={{ kingsman, harbor }} />
      )}
      <footer className="workspace-footer">
        <Button
          type="button"
          variant="text"
          onClick={async () => {
            try {
              setReloadError('');
              setTenant(await api<Tenant>(path));
              refreshOnboarding((count) => count + 1);
              setTab('Onboarding');
              setNotice('Loaded the latest saved draft.');
            } catch (error) {
              setReloadError(message(error));
            }
          }}
        >
          Reload saved draft
        </Button>
        <FormError error={reloadError} />
      </footer>
    </>
  );
}
