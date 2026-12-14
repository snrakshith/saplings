import { useEffect, useState, useMemo } from 'react';
import { RuntimeOperations } from './RuntimeOperations.js';
import { WebsiteWorkspace } from './WebsiteWorkspace.js';
import type { DeliveryPlatform } from '../../../shared/delivery-platform.js';
import { type consoleApi, message } from '../../api.js';
import {deliveryClient} from '@saplings/sdk/delivery';
import { FormError } from '../../forms/FormError.js';

export function DeliveryWorkspace({ api, projectId, tenantId, environment, domain }: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  projectId: string;
  tenantId: string;
  environment: string;
  domain: 'flow' | 'altair';
}) {
  const client=useMemo(()=>deliveryClient({projectId,tenantId,environment},(path,method,body,signal)=>api(path,method,body,undefined,environment,signal)),[api,projectId,tenantId,environment]);
  const [data, setData] = useState<DeliveryPlatform>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    client.discover(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.projectId !== projectId || result.tenantId !== tenantId || result.environment !== environment) {
        setError('Unexpected workspace scope.');
        return;
      }
      setData(result);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(message(cause));
    });
    return () => controller.abort();
  }, [client, projectId, tenantId, environment]);
  return (
    <section className="panel" aria-label={domain === 'flow' ? 'Flow delivery' : 'Altair data services'}>
      <h2>{domain === 'flow' ? 'Flow — application delivery' : 'Altair — data services'}</h2>
      <p>Project: <strong>{projectId}</strong> · Tenant: <strong>{tenantId}</strong> · Environment: <strong>{environment}</strong></p>
      <p>Capability discovery for {environment}. Requests are recorded in Podium; live execution and health observations depend on independently configured, authorized provider hosts.</p>
      {error ? <FormError error={error} /> : !data ? <p role="status">Loading capabilities…</p> : (
        <ul>{data[domain].map((capability) => <li key={capability.name}>{capability.name}: {capability.status === 'planned' ? 'Planned' : 'Integration pending'}</li>)}</ul>
      )}
      {data?.projectId===projectId && data.tenantId===tenantId && data.environment===environment && domain === 'flow' && <WebsiteWorkspace key={JSON.stringify([projectId,tenantId,environment])} api={api} client={client} environment={environment} />}
      {data?.projectId===projectId && data.tenantId===tenantId && data.environment===environment && <RuntimeOperations key={JSON.stringify([projectId,tenantId,environment,domain])} api={api} client={client} domain={domain} environment={environment} />}
    </section>
  );
}
