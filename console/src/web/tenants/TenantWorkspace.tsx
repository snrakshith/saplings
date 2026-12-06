import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { environments, type Environment } from '../../environments.js';
import type { ConsoleSession, Project, Tenant } from '../../contracts.js';
import { type consoleApi, message, tenantPath } from '../api.js';
import { FormError } from '../forms/FormError.js';
import { Gateway } from '../gateway/Gateway.js';
import { Identity } from '../identity/Identity.js';
import { TenantOnboarding } from '../onboarding/TenantOnboarding.js';
import { ServiceWorkspace } from '../services/ServiceWorkspace.js';
import { EnvironmentPlatform } from './EnvironmentPlatform.js';
import { ConfigEditor } from './ConfigEditor.js';
import { ConfigExport } from './ConfigExport.js';
import { RuntimeTenant } from './RuntimeTenant.js';
import { HarborRuntimeWorkspace } from './HarborRuntimeWorkspace.js';
import { OffboardingWorkspace } from './OffboardingWorkspace.js';
import { PlatformSummary } from './PlatformSummary.js';
import { KingsmanRedirectValidation } from './KingsmanRedirectValidation.js';
import { RuntimeInspection } from './RuntimeInspection.js';
import { KingsmanRuntimeAdmin } from './KingsmanRuntimeAdmin.js';
import { AdapterGovernanceWorkspace } from '../catalog/AdapterGovernanceWorkspace.js';

const tabs = [
  'Onboarding',
  'Kingsman',
  'Harbor',
  'Configuration',
  'Environment platform',
  'Adapters',
  'Remote Config',
  'Miner',
  'Operations',
  'Export',
] as const;
type Tab = (typeof tabs)[number];

export function TenantWorkspace({
  api,
  project,
  initial,
  operator,
  preferredEnvironment,
  onEnvironmentChange,
}: {
  api: ReturnType<typeof consoleApi>;
  project: Project;
  initial: Tenant;
  operator: ConsoleSession;
  preferredEnvironment?: string;
  onEnvironmentChange?: (environment: string) => void;
}) {
  const [tenant, setTenant] = useState(initial);
  const [tab, setTab] = useState<Tab>('Onboarding');
  const [notice, setNotice] = useState('');
  const [reloadError, setReloadError] = useState('');
  const [onboardingRefresh, refreshOnboarding] = useState(0);
  const shared = !operator.environments || operator.environments.includes('shared');
  const allowed = environments.filter(
    (environment) => !operator.environments || operator.environments.includes(environment),
  );
  const [localEnvironment, setLocalEnvironment] = useState<Environment | ''>(
    shared ? '' : (allowed[0] ?? ''),
  );
  const preferred = allowed.find((item) => item === preferredEnvironment);
  const draftEnvironment =
    preferred ?? (preferredEnvironment === 'shared' && shared ? '' : localEnvironment);
  function setDraftEnvironment(environment: Environment | '') {
    setLocalEnvironment(environment);
    onEnvironmentChange?.(environment || 'shared');
  }
  const path = tenantPath(project.id, tenant.id);
  const { kingsman, harbor } = tenant;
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
      <nav className="tabs" aria-label="Tenant settings">
        {tabs.map((name) => (
          <button
            key={name}
            type="button"
            aria-current={tab === name ? 'page' : undefined}
            onClick={() => {
              setTab(name);
              setNotice('');
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <div className="notice" role="status">
        {notice}
      </div>
      {tab === 'Onboarding' && (
        <>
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
          <section className="panel">
            <label className="field">
              SDK draft environment
              <select
                aria-label="SDK draft environment"
                value={draftEnvironment}
                onChange={(event) =>
                  setDraftEnvironment(
                    environments.find((item) => item === event.target.value) ?? '',
                  )
                }
              >
                {shared && <option value="">Shared onboarding draft</option>}
                {allowed.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Each environment has independent SDK draft revisions. These are not applied to the
              target. Native environment platform drafts are managed separately.
            </p>
          </section>
          {!shared && !allowed.length ? (
            <p>No SDK draft environments are granted to this operator.</p>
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
          <label className="field">
            Kingsman runtime environment
            <select
              value={draftEnvironment}
              onChange={(e) => setDraftEnvironment(allowed.find((a) => a === e.target.value) ?? '')}
            >
              <option value="">Select environment</option>
              {allowed.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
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
          <label className="field">
            Harbor runtime environment
            <select
              value={draftEnvironment}
              onChange={(e) => setDraftEnvironment(allowed.find((a) => a === e.target.value) ?? '')}
            >
              <option value="">Select environment</option>
              {allowed.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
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
          api={api}
          path={path}
          allowed={allowed}
          sharedConfig={{ kingsman, harbor }}
          canEdit={operator.role === 'admin' || operator.role === 'editor'}
          preferredEnvironment={preferredEnvironment}
          onEnvironmentChange={onEnvironmentChange}
        />
      )}
      {tab === 'Adapters' && (
        <AdapterGovernanceWorkspace
          key={tenant.id + '/' + draftEnvironment}
          api={api}
          operator={operator}
          projectId={project.id}
          initialTenant={{ id: tenant.id, name: tenant.name }}
          initialEnvironment={draftEnvironment || undefined}
        />
      )}
      {tab === 'Configuration' && (
        <ConfigEditor key={tenant.revision} config={{ kingsman, harbor }} save={save} />
      )}
      {(tab === 'Remote Config' || tab === 'Miner' || tab === 'Operations') && (
        <ServiceWorkspace
          key={tab}
          api={api}
          path={path}
          section={tab}
          preferredEnvironment={preferredEnvironment}
          onEnvironmentChange={onEnvironmentChange}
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
