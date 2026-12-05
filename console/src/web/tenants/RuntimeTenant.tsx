import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../contracts.js';
import { type consoleApi, message } from '../api.js';

type State = {
  configured: boolean;
  mode: 'mock' | 'live' | null;
  record: { name: string; status: string; revision: number } | null;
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
  useEffect(() => {
    let active = true;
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
          <p>Runtime state: {state.record?.status ?? 'not provisioned'}</p>
          {action && ['admin', 'operator'].includes(operator.role) && (
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm('Confirm ' + action + ' in the selected runtime?')) return;
                setBusy(true);
                setError('');
                try {
                  await api(path, 'POST', { action, revision: state.record?.revision ?? 0 });
                  setState(await api<State>(path));
                } catch (cause) {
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
