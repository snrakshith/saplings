import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { CustomerSession } from '../../contracts.js';
import { Brand } from './Brand.js';

export function CustomerPortal({ close }: { close: () => void }) {
  const [token, setToken] = useState('');
  const [session, setSession] = useState<CustomerSession>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <main className="unlock">
      <section className="panel">
        <Brand />
        <h1>Customer Administration Portal</h1>
        <p>Use your application's customer administrator credential, not a console token.</p>
        {session ? (
          <>
            <h2>Organization overview</h2>
            <dl>
              <dt>Tenant</dt>
              <dd>{session.tenantId}</dd>
              <dt>Signed-in administrator</dt>
              <dd>{session.actorId}</dd>
            </dl>
            <p>Team, billing and integration management require application-specific routes.</p>
            <Button type="button" onClick={() => setSession(undefined)}>
              Sign out
            </Button>
          </>
        ) : (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              setError('');
              try {
                const response = await fetch('/customer-api/session', {
                  headers: { Authorization: 'Bearer ' + token },
                  cache: 'no-store',
                });
                if (!response.ok)
                  throw Error(
                    response.status === 503
                      ? 'Customer authentication is not configured.'
                      : 'Customer authentication failed.',
                  );
                setSession(await response.json());
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Unable to sign in.');
              } finally {
                setToken('');
                setBusy(false);
              }
            }}
          >
            <label className="field">
              Customer access token
              <input
                type="password"
                required
                autoComplete="off"
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <Button type="submit" disabled={busy}>
              Sign in
            </Button>
          </form>
        )}
        <Button type="button" variant="text" onClick={close}>
          Back to console sign-in
        </Button>
      </section>
    </main>
  );
}
