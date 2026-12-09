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
  const environment = preferredEnvironment && targets.includes(preferredEnvironment)
    ? preferredEnvironment : '';
  const [loadingTargets, setLoadingTargets] = useState(true);
  const scope = JSON.stringify([path, environment]);
  const operator = connection?.scope === scope ? connection.token : '';
  const [targetError, setTargetError] = useState('');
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
        if (active) { setTargetError(message(error)); setLoadingTargets(false); }
      },
    );
    return () => {
      active = false;
    };
  }, [api, path]);
  useEffect(() => {
    setConnection(undefined);
    setInput('');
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
      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          if (!environment || !input.trim()) return;
          setConnection({ scope, token: input.trim() });
          setSession((session) => session + 1);
          setInput('');
        }}
      >
        <h2>Connect application service</h2>
        <p className="scope-banner">Selected environment: <strong>{preferredEnvironment || 'Not selected'}</strong></p>
        <FormError error={targetError} />
        {loadingTargets ? <p role="status">Loading service targets…</p> : !targetError && (
          !targets.length ? <p role="status">No service targets configured for this tenant. Configure a trusted service target before connecting.</p>
          : !environment ? <p role="status">Choose a configured target in Workspace context. Available: {targets.join(', ')}.</p> : null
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
            <RuntimeApiExplorer key={'api-' + session} request={request} />
            <MachineCredentials key={'machine-' + session} request={request} />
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
          </>
        ) : (
          <Miner key={session} request={request} />
        ))}
    </>
  );
}
