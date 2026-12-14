import { useEffect, useState } from 'react';
import type { ConsoleSession, ProjectSummary } from '../../contracts.js';
import { browserMutationHeaders, consoleApi, message } from '../api.js';
import { Console } from './Console.js';
import { tokens } from './theme.js';
import { UnlockConsole } from './auth/UnlockConsole.js';
import { CustomerPortal } from './customer/CustomerPortal.js';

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
          const renewal = await fetch('/auth/renew', {
            method: 'POST',
            headers: await browserMutationHeaders(),
          });
          if (!renewal.ok) throw Error('Browser session expired. Sign in again.');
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
  async function renew() {
    setError('');
    try {
      const response = await fetch('/auth/renew', {
        method: 'POST',
        headers: await browserMutationHeaders(),
      });
      if (!response.ok) throw Error('Session renewal failed; sign in again.');
      setSession(await openSession(''));
    } catch (cause) {
      setError(message(cause));
    }
  }
  async function lock(global = false) {
    setError('');
    if (session?.token === '') {
      try {
        const response = await fetch(global ? '/auth/logout-all' : '/auth/logout', {
          method: 'POST',
          headers: await browserMutationHeaders(),
        });
        if (!response.ok)
          throw Error('Server session logout failed. Retry before leaving the browser.');
        const result = await response.json();
        if (
          typeof result.endSessionUrl === 'string' &&
          window.confirm('Also sign out at the configured identity provider?')
        ) {
          window.location.assign(result.endSessionUrl);
          return;
        }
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
        <>
          {session.token === '' && (
            <section aria-label="Browser session controls">
              <button type="button" onClick={() => void renew()}>
                Renew browser session
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Sign out all local Console sessions for this identity?'))
                    void lock(true);
                }}
              >
                Sign out all Console sessions
              </button>
              <a href="/auth/login?fresh=1">Sign in again with MFA</a>
            </section>
          )}
          <Console
            token={session.token}
            initial={session.projects}
            operator={session.operator}
            lock={() => void lock()}
          />
        </>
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
