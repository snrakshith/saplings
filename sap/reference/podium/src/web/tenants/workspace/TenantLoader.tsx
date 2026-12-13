import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { LoadingFeature } from '../../components/FeatureOverview.js';
import type { ConsoleSession, Project, Tenant } from '../../../contracts.js';
import { type consoleApi, message, tenantPath } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { TenantWorkspace } from './TenantWorkspace.js';
import type { TenantTab } from './workspace-navigation.js';

export function TenantLoader({
  api,
  project,
  tenantId,
  operator,
  preferredEnvironment,
  activeTab,
  onTabChange,
}: {
  api: ReturnType<typeof consoleApi>;
  project: Project;
  tenantId: string;
  operator: ConsoleSession;
  preferredEnvironment?: string;
  activeTab?: TenantTab;
  onTabChange?: (tab: TenantTab) => void;
}) {
  const [tenant, setTenant] = useState<Tenant>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    setTenant(undefined);
    api<Tenant>(tenantPath(project.id, tenantId)).then(
      (result) => {
        if (active) setTenant(result);
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, [api, project.id, tenantId, attempt]);

  if (error)
    return (
      <section className="panel">
        <h2>Unable to load tenant</h2>
        <FormError error={error} />
        <Button type="button" onClick={() => setAttempt((value) => value + 1)}>
          Retry loading tenant
        </Button>
      </section>
    );
  if (!tenant) return <LoadingFeature label="Loading the tenant draft…" />;
  return (
    <TenantWorkspace
      api={api}
      project={project}
      initial={tenant}
      operator={operator}
      preferredEnvironment={preferredEnvironment}
      activeTab={activeTab}
      onTabChange={onTabChange}
    />
  );
}
