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
  onEnvironmentChange,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  section: 'Remote Config' | 'Miner' | 'Operations';
  preferredEnvironment?: string;
  onEnvironmentChange?: (environment: string) => void;
}) {
  const [input, setInput] = useState('');
  const [connection, setConnection] = useState<{ scope: string; token: string }>();
  const [session, setSession] = useState(0);
  const [targets, setTargets] = useState<string[]>([]);
  const [localEnvironment, setEnvironment] = useState('');
  const environment =
    preferredEnvironment && preferredEnvironment !== 'shared'
      ? targets.includes(preferredEnvironment)
        ? preferredEnvironment
        : ''
      : localEnvironment;
  const scope = JSON.stringify([path, environment]);
  const operator = connection?.scope === scope ? connection.token : '';
  const [targetError, setTargetError] = useState('');
  useEffect(() => {
    let active = true;
    api<{ environments: string[] }>(path + '/services/targets').then(
      ({ environments }) => {
        if (!active) return;
        setTargets(environments);
        setEnvironment(environments.length === 1 ? environments[0] : '');
      },
      (error) => {
        if (active) setTargetError(message(error));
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
        <label className="field">
          Target environment
          <select
            aria-label="Target environment"
            required
            value={environment}
            onChange={(event) => {
              const nextEnvironment = event.target.value;
              // Reselecting the current target must not disconnect the active operator.
              if (nextEnvironment === environment) return;
              setEnvironment(nextEnvironment);
              onEnvironmentChange?.(nextEnvironment);
              setConnection(undefined);
              setInput('');
            }}
          >
            <option value="">Choose an environment</option>
            {targets.map((target) => (
              <option key={target} value={target}>
                {target === 'default' ? 'Configured default target' : target}
              </option>
            ))}
          </select>
        </label>
        <FormError error={targetError} />
        {targets.length === 0 && <p>No service targets configured for this tenant.</p>}
        <label className="field">
          Application operator token
          <input
            required
            type="password"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            autoComplete="off"
          />
        </label>
        <Button type="submit" disabled={!environment || !input.trim()}>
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
