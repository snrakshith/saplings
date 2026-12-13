import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { browserMutationHeaders, message } from '../../api.js';

type Session = {
  handle: string;
  current: boolean;
  createdAt: number | null;
  expires: number;
  absoluteExpires: number | null;
};
type Inventory = { items: Session[]; currentTracked: boolean };

export function MySessions() {
  const [inventory, setInventory] = useState<Inventory>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function request(handle?: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (handle) {
        const revoked = await fetch('/auth/my-sessions/revoke', {
          method: 'POST',
          headers: { ...(await browserMutationHeaders()), 'Content-Type': 'application/json' },
          body: JSON.stringify({ handle }),
          cache: 'no-store',
          redirect: 'error',
        });
        if (!revoked.ok) throw Error('Session unavailable or renewing. Refresh and retry.');
        setNotice('Console session revoked.');
        setInventory(undefined);
      }
      const result = await fetch('/auth/my-sessions', {
        headers: { 'X-Saplings-Console-Session': '1' },
        cache: 'no-store',
        redirect: 'error',
      });
      if (!result.ok) throw Error('Session inventory unavailable. Sign in again if needed.');
      setInventory(await result.json());
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="My console sessions">
      <h3>My Console sessions</h3>
      <p>
        Only your local Console sessions are listed. Older sessions without inventory handles may
        require sign-out-all. Revoking a session does not revoke all identity-provider sessions.
      </p>
      <Button type="button" disabled={busy} onClick={() => void request()}>
        Refresh session inventory
      </Button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {inventory && (
        <>
          {!inventory.currentTracked && <p>Sign in again to track this legacy session.</p>}
          {!inventory.items.length && <p>No tracked active sessions.</p>}
          <ul>
            {inventory.items.map((session) => (
              <li key={session.handle}>
                {session.current ? 'Current session' : 'Other session'} ·{' '}
                {session.createdAt ? new Date(session.createdAt).toLocaleString() : 'Unknown start'}{' '}
                · Expires {new Date(session.expires).toLocaleString()}
                {!session.current && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Revoke this other Console session?'))
                        void request(session.handle);
                    }}
                  >
                    Revoke session
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
