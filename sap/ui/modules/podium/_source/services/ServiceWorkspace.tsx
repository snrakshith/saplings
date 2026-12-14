import { FeatureOverview, LoadingFeature } from '../components/FeatureOverview.js';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, message } from '../api.js';
import { FormError } from '../forms/FormError.js';
import { MachineCredentials } from './runtime/MachineCredentials.js';
import { Operations } from './operations/Operations.js';
import { Miner } from './analytics/Miner.js';
import { RemoteConfig } from './configuration/RemoteConfig.js';
import { RuntimeApiExplorer } from './runtime/RuntimeApiExplorer.js';

export function ServiceWorkspace({
  api,
  path,
  section,
  preferredEnvironment,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  section: 'Remote Config' | 'Miner' | 'Operations';
  preferredEnvironment?: string;
}) {
  const [input, setInput] = useState('');
  const [connection, setConnection] = useState<{ scope: string; token: string }>();
  const [session, setSession] = useState(0);
  const [targets, setTargets] = useState<string[]>([]);
  const environment =
    preferredEnvironment && targets.includes(preferredEnvironment) ? preferredEnvironment : '';
  const [loadingTargets, setLoadingTargets] = useState(true);
  const scope = JSON.stringify([path, environment]);
  const operator = connection?.scope === scope ? connection.token : '';
  const [targetError, setTargetError] = useState('');
  const [refreshTargets, setRefreshTargets] = useState(0);
  const [operationView, setOperationView] = useState<'workspaces' | 'credentials' | 'api'>(
    'workspaces',
  );
  useEffect(() => {
    let active = true;
    setLoadingTargets(true);
    setTargetError('');
    setTargets([]);
    api<{ environments: string[] }>(path + '/services/targets').then(
      ({ environments }) => {
        if (!active) return;
        setTargets(environments);
        setLoadingTargets(false);
      },
      (error) => {
        if (active) {
          setTargetError(message(error));
          setLoadingTargets(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [api, path, refreshTargets]);
  useEffect(() => {
    setConnection(undefined);
    setInput('');
    setOperationView('workspaces');
    setSession((current) => current + 1);
  }, [path, environment]);
  const request = useCallback(
    <T,>(endpoint: string, body?: unknown, signal?: AbortSignal) =>
      api<T>(
        path + '/services' + endpoint,
        body === undefined ? 'GET' : 'POST',
        body,
        operator,
        environment,
        signal,
      ),
    [api, path, operator, environment],
  );
  return (
    <>
      <FeatureOverview
        title={
          section === 'Operations'
            ? 'Application service workspace'
            : section === 'Miner'
              ? 'Product intelligence workspace'
              : 'Remote configuration workspace'
        }
        scope="Runtime service"
        description={
          section === 'Operations'
            ? 'Operate application health, commerce, communication and governance from one workspace.'
            : section === 'Miner'
              ? 'Build reports, explore events and manage experiments with application-scoped data.'
              : 'Review and publish configuration revisions and controlled rollouts.'
        }
        metrics={[
          { label: 'Workspace environment', value: preferredEnvironment || 'Not selected' },
          {
            label: 'Service target',
            value: loadingTargets
              ? 'Checking…'
              : targetError
                ? 'Unavailable'
                : environment
                  ? 'Configured'
                  : 'Not configured',
          },
          {
            label: 'Operator credential',
            value: operator ? 'Provided' : 'Not provided',
            note: 'Authorization is checked by runtime requests.',
          },
        ]}
      />
      <form
        className="panel feature-panel"
        onSubmit={(event) => {
          event.preventDefault();
          if (loadingTargets || !environment || !input.trim()) return;
          setOperationView('workspaces');
          setConnection({ scope, token: input.trim() });
          setSession((session) => session + 1);
          setInput('');
        }}
      >
        <div className="section-head top">
          <h2>Connect application service</h2>
          <Button
            type="button"
            variant="outlined"
            disabled={loadingTargets}
            onClick={() => {
              setConnection(undefined);
              setInput('');
              setOperationView('workspaces');
              setLoadingTargets(true);
              setTargets([]);
              setRefreshTargets((value) => value + 1);
            }}
          >
            Refresh targets
          </Button>
        </div>
        <p className="scope-banner">
          Selected environment: <strong>{preferredEnvironment || 'Not selected'}</strong>
        </p>
        <FormError error={targetError} />
        {loadingTargets ? (
          <LoadingFeature label="Loading service targets…" />
        ) : (
          !targetError &&
          (!targets.length ? (
            <p role="status">
              No service targets configured for this tenant. Configure a trusted service target
              before connecting.
            </p>
          ) : !environment ? (
            <p role="status">
              Choose a configured target in Workspace context. Available: {targets.join(', ')}.
            </p>
          ) : null)
        )}
        <label className="field">
          Application operator token
          <input
            required
            disabled={!environment || loadingTargets}
            type="password"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoComplete="off"
          />
        </label>
        <Button type="submit" disabled={loadingTargets || !environment || !input.trim()}>
          {operator ? 'Switch operator' : 'Connect service'}
        </Button>
        {operator && (
          <Button
            type="button"
            variant="outlined"
            onClick={() => {
              setConnection(undefined);
              setInput('');
              setSession((current) => current + 1);
            }}
          >
            Disconnect service
          </Button>
        )}
      </form>
      {operator &&
        environment &&
        (section === 'Remote Config' ? (
          <RemoteConfig key={session} request={request} />
        ) : section === 'Operations' ? (
          <>
            <nav className="tabs" aria-label="Application service tools">
              {(
                [
                  ['workspaces', 'Operations workspaces'],
                  ['credentials', 'Machine credentials'],
                  ['api', 'API explorer'],
                ] as const
              ).map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  aria-current={operationView === id ? 'page' : undefined}
                  onClick={() => setOperationView(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
            <div hidden={operationView !== 'api'}>
              <RuntimeApiExplorer key={'api-' + session} request={request} />
            </div>
            <div hidden={operationView !== 'credentials'}>
              <MachineCredentials key={'machine-' + session} request={request} />
            </div>
            <div hidden={operationView !== 'workspaces'}>
              <Operations
                key={session}
                request={request}
                api={api}
                reportScope={(() => {
                  const match = /^\/projects\/([^/]+)\/tenants\/([^/]+)$/.exec(path);
                  return match
                    ? {
                        projectId: decodeURIComponent(match[1]),
                        tenantId: decodeURIComponent(match[2]),
                        environment,
                      }
                    : undefined;
                })()}
              />
            </div>
          </>
        ) : (
          <Miner key={session} request={request} />
        ))}
    </>
  );
}
