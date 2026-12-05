import { useEffect, useState } from 'react';
import type { ConsoleSession, ProjectSummary } from '../../contracts.js';
import { browserMutationHeaders, consoleApi, message } from '../api.js';
import { Console } from './Console.js';
import { tokens } from './theme.js';
import { UnlockConsole } from './UnlockConsole.js';
import { CustomerPortal } from './CustomerPortal.js';

async function openSession(token: string) {
  const api = consoleApi(token);
  const [projects, operator] = await Promise.all([
    api<ProjectSummary[]>('/projects'),
    api<ConsoleSession>('/session'),
  ]);
  return { token, projects, operator };
}

export function App() {
  const [customer, setCustomer] = useState(false);
  const [session, setSession] = useState<Awaited<ReturnType<typeof openSession>>>();
  const [browserEnabled, setBrowserEnabled] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch('/auth/status', { cache: 'no-store' });
        if (!response.ok) return;
        const status = await response.json();
        if (!active) return;
        setBrowserEnabled(status.enabled === true);
        if (status.session === true) {
          const resumed = await openSession('');
          if (active) setSession(resumed);
        }
      } catch (cause) {
        if (active) setError(message(cause));
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  async function lock() {
    setError('');
    if (session?.token === '') {
      try {
        const response = await fetch('/auth/logout', {
          method: 'POST',
          headers: await browserMutationHeaders(),
        });
        if (!response.ok)
          throw Error('Server session logout failed. Retry before leaving the browser.');
      } catch (cause) {
        setError(message(cause));
        return;
      }
    }
    setSession(undefined);
  }
  return (
    <div style={tokens}>
      {error && <p role="alert">{error}</p>}
      {checking ? (
        <main>
          <p role="status">Checking console session…</p>
        </main>
      ) : customer ? (
        <CustomerPortal close={() => setCustomer(false)} />
      ) : session ? (
        <Console
          token={session.token}
          initial={session.projects}
          operator={session.operator}
          lock={() => void lock()}
        />
      ) : (
        <UnlockConsole
          browserEnabled={browserEnabled}
          openCustomer={() => setCustomer(true)}
          unlock={async (token) => {
            const next = await openSession(token);
            setError('');
            setSession(next);
          }}
        />
      )}
    </div>
  );
}
