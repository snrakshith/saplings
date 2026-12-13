import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import { type consoleApi, message } from '../../api.js';

type State = {
  configured: boolean;
  mode: 'mock' | 'live' | null;
  record: { name: string; region?: string; status: string; revision: number } | null;
  managed?: boolean;
  regions?: string[];
};
export function RuntimeTenant({
  api,
  path,
  operator,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  operator: ConsoleSession;
}) {
  const [state, setState] = useState<State>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [reason, setReason] = useState('');
  const [region, setRegion] = useState('');
  const [operationKey, setOperationKey] = useState('');
  const [history, setHistory] = useState<{
    items: { id: string; revision: number; action: string; reason: string; at: string }[];
    next?: string;
  }>();
  useEffect(() => {
    let active = true;
    setState(undefined);
    setError('');
    setUncertain(false);
    setHistory(undefined);
    setReason('');
    setRegion('');
    setOperationKey('');
    void api<State>(path).then(
      (value) => {
        if (active) setState(value);
      },
      (cause) => {
        if (active) setError(message(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [api, path]);
  const action = !state?.record
    ? 'provision'
    : state.record.status === 'active'
      ? 'suspend'
      : state.record.status === 'suspended'
        ? 'activate'
        : null;
  return (
    <section className="panel">
      <h2>Runtime tenant lifecycle</h2>
      <Button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            setState(await api<State>(path));
            setUncertain(false);
          } catch (cause) {
            setError(message(cause));
            setUncertain(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        Refresh runtime status
      </Button>
      {error && <p role="alert">{error}</p>}
      {!state ? (
        <p>Runtime status unavailable until loaded.</p>
      ) : !state.configured ? (
        <p>No runtime provider configured for this environment.</p>
      ) : (
        <>
          <p>
            {state.mode === 'mock'
              ? 'Mock environment — no real tenant or infrastructure is created.'
              : 'Configured application runtime'}
          </p>
          <p>
            Runtime state:{' '}
            {uncertain ? 'unknown — refresh required' : (state.record?.status ?? 'not provisioned')}
          </p>
          {state.record && !uncertain && (
            <p>
              {state.record.name} · {state.record.region ?? 'Unknown region'} · runtime revision{' '}
              {state.record.revision}
            </p>
          )}
          {state.managed && (
            <>
              <Button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    setHistory(await api(path + '?history=1'));
                  } catch (cause) {
                    setError(message(cause));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Load lifecycle history
              </Button>
              {history && (
                <>
                  <table>
                    <caption>Lifecycle transitions</caption>
                    <thead>
                      <tr>
                        <th>Revision</th>
                        <th>Action</th>
                        <th>Reason</th>
                        <th>UTC</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.items.map((row) => (
                        <tr key={row.id}>
                          <td>{row.revision}</td>
                          <td>{row.action}</td>
                          <td>{row.reason}</td>
                          <td>{row.at}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {history.next && (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          setHistory(
                            await api(
                              path + '?history=1&after=' + encodeURIComponent(history.next!),
                            ),
                          );
                        } catch (cause) {
                          setError(message(cause));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Next page
                    </Button>
                  )}
                </>
              )}
              {action && ['admin', 'operator'].includes(operator.role) && (
                <fieldset disabled={busy}>
                  <legend>Managed lifecycle request</legend>
                  <label className="field">
                    Reason (no secrets)
                    <textarea
                      maxLength={500}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        setOperationKey('');
                      }}
                    />
                  </label>
                  {action === 'provision' && (
                    <label className="field">
                      Region
                      <select
                        value={region || state.regions?.[0] || ''}
                        onChange={(e) => {
                          setRegion(e.target.value);
                          setOperationKey('');
                        }}
                      >
                        {state.regions?.map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </fieldset>
              )}
            </>
          )}
          {action && ['admin', 'operator'].includes(operator.role) && (
            <Button
              type="button"
              disabled={busy || uncertain || (state.managed && !reason.trim())}
              onClick={async () => {
                if (!window.confirm('Confirm ' + action + ' in the selected runtime?')) return;
                setBusy(true);
                setError('');
                try {
                  const requestKey = operationKey || crypto.randomUUID();
                  if (state.managed) setOperationKey(requestKey);
                  await api(path, 'POST', {
                    action,
                    revision: state.record?.revision ?? 0,
                    ...(state.managed && {
                      operationKey: requestKey,
                      reason,
                      ...(action === 'provision' && { region: region || state.regions?.[0] }),
                    }),
                  });
                  setState(await api<State>(path));
                  setHistory(undefined);
                  setOperationKey('');
                  setReason('');
                } catch (cause) {
                  setUncertain(true);
                  setError(message(cause));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {action === 'provision'
                ? 'Provision logical tenant'
                : action === 'suspend'
                  ? 'Suspend logical tenant'
                  : 'Reactivate logical tenant'}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
