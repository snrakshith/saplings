import { useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { CustomerSession } from '../../../contracts.js';
import { ConsoleError, message } from '../../api.js';
import { customerApi, type CustomerOverview } from '../../customer-api.js';
import { Brand } from '../navigation/Brand.js';
import { CustomerRuntimePanel } from './CustomerRuntimePanel.js';
import { OfflinePreferences } from './OfflinePreferences.js';
import { CustomerAccounts } from './CustomerAccounts.js';

export function CustomerPortal({ close }: { close: () => void }) {
  const [token, setToken] = useState('');
  const [session, setSession] = useState<CustomerSession>();
  const [overview, setOverview] = useState<CustomerOverview>();
  const [audit, setAudit] = useState<{
    items: { id: string; action: string; at: string }[];
    nextCursor?: string;
  }>();
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [offlineBusy, setOfflineBusy] = useState(false),
    [offlinePending, setOfflinePending] = useState(false),
    [accountBusy, setAccountBusy] = useState(false);
  const client = useRef<ReturnType<typeof customerApi> | undefined>(undefined);
  const running = useRef(false);

  useEffect(() => {
    if (!offlinePending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [offlinePending]);

  function signOut() {
    client.current = undefined;
    setToken('');
    setSession(undefined);
    setOverview(undefined);
    setAudit(undefined);
    setName('');
    setSubject('');
    setNotice('');
    setError('');
    setOfflineBusy(false);
    setOfflinePending(false);
    setAccountBusy(false);
  }

  async function run(action: () => Promise<void>) {
    if (running.current || offlineBusy || accountBusy) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      if (cause instanceof ConsoleError && cause.status === 401) signOut();
      setError(message(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function refresh(api: ReturnType<typeof customerApi>) {
    const data = await api<CustomerOverview>('/overview');
    setOverview(data);
    setName(data.preferences.name);
  }

  function mutate(path: string, body: unknown, success: string) {
    const api = client.current;
    if (!api) return;
    void run(async () => {
      await api(path, body);
      if (path === '/requests') setSubject('');
      setNotice(success);
      // A committed mutation is not repeated merely because refreshing the view fails.
      await refresh(api);
    });
  }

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
            <Button
              type="button"
              disabled={busy || offlineBusy || accountBusy}
              onClick={() => {
                const api = client.current;
                if (api) void run(() => refresh(api));
              }}
            >
              Refresh overview
            </Button>
            {overview && (
              <>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (offlinePending) return;
                    mutate(
                      '/preferences',
                      { name: name.trim(), revision: overview.preferences.revision },
                      'Organization preferences saved.',
                    );
                  }}
                >
                  <label className="field">
                    Organization name
                    <input
                      required
                      maxLength={100}
                      value={name}
                      disabled={busy || offlineBusy || accountBusy}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </label>
                  <Button
                    type="submit"
                    disabled={busy || offlineBusy || accountBusy || offlinePending || !name.trim()}
                  >
                    Save preferences
                  </Button>
                </form>
                {client.current && (
                  <OfflinePreferences
                    key={session.actorId + ':' + session.tenantId}
                    api={client.current}
                    preference={overview.preferences}
                    onSaved={async () => {
                      const api = client.current;
                      if (api) await refresh(api);
                    }}
                    onBusy={setOfflineBusy}
                    onPending={setOfflinePending}
                    disabled={busy || accountBusy}
                    onUnauthorized={signOut}
                  />
                )}
                <h2>Support requests</h2>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    mutate('/requests', { subject: subject.trim() }, 'Support request submitted.');
                  }}
                >
                  <label className="field">
                    Subject
                    <input
                      required
                      maxLength={200}
                      value={subject}
                      disabled={busy || offlineBusy || accountBusy}
                      onChange={(event) => setSubject(event.target.value)}
                    />
                  </label>
                  <Button
                    type="submit"
                    disabled={busy || offlineBusy || accountBusy || !subject.trim()}
                  >
                    Submit request
                  </Button>
                </form>
                {overview.requests.length === 0 && <p>No support requests.</p>}
                <ul>
                  {overview.requests.map((request) => (
                    <li key={request.id}>
                      {request.subject} — {request.status}
                      {request.status === 'submitted' && (
                        <Button
                          type="button"
                          disabled={busy || offlineBusy || accountBusy}
                          onClick={() =>
                            mutate('/requests/withdraw', { id: request.id }, 'Request withdrawn.')
                          }
                        >
                          Withdraw
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                {overview.nextCursor && (
                  <Button
                    type="button"
                    disabled={busy || offlineBusy || accountBusy}
                    onClick={() => {
                      const api = client.current;
                      if (api)
                        void run(async () => {
                          const page = await api<CustomerOverview>(
                            '/overview?after=' + encodeURIComponent(overview.nextCursor!),
                          );
                          setOverview({
                            ...overview,
                            requests: page.requests,
                            nextCursor: page.nextCursor,
                          });
                        });
                    }}
                  >
                    Older requests
                  </Button>
                )}
              </>
            )}
            <h2>My activity</h2>
            <p>
              Only actions taken with your signed-in identity are shown; request payloads are not
              included.
            </p>
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                const api = client.current;
                if (api)
                  void run(async () => setAudit(await api<NonNullable<typeof audit>>('/audit')));
              }}
            >
              Load activity
            </Button>
            {audit && (
              <>
                {audit.items.length === 0 && <p>No recorded actions.</p>}
                <ul>
                  {audit.items.map((event) => (
                    <li key={event.id}>
                      {event.at} — {event.action}
                    </li>
                  ))}
                </ul>
                {audit.nextCursor && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const api = client.current;
                      if (api)
                        void run(async () =>
                          setAudit(
                            await api<NonNullable<typeof audit>>(
                              '/audit?after=' + encodeURIComponent(audit.nextCursor!),
                            ),
                          ),
                        );
                    }}
                  >
                    Older activity
                  </Button>
                )}
              </>
            )}
            {client.current && <CustomerRuntimePanel api={client.current} busy={busy} run={run} />}
            {client.current && (
              <CustomerAccounts
                key={session.actorId + ':' + session.tenantId}
                api={client.current}
                disabled={busy || offlineBusy || accountBusy}
                onBusy={setAccountBusy}
                onUnauthorized={signOut}
                onRequest={async () => {
                  const api = client.current;
                  if (api) await refresh(api);
                }}
              />
            )}
            <Button
              type="button"
              disabled={busy || offlineBusy || accountBusy}
              onClick={() => {
                if (
                  !offlinePending ||
                  window.confirm('Discard the session-only offline queue and sign out?')
                )
                  signOut();
              }}
            >
              Sign out
            </Button>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const api = customerApi(token);
                try {
                  const verified = await api<CustomerSession>('/session');
                  client.current = api;
                  setSession(verified);
                  await refresh(api);
                } finally {
                  setToken('');
                }
              });
            }}
          >
            <label className="field">
              Customer access token
              <input
                type="password"
                required
                autoComplete="off"
                value={token}
                disabled={busy || offlineBusy || accountBusy}
                onChange={(event) => setToken(event.target.value)}
              />
            </label>
            <Button type="submit" disabled={busy || offlineBusy || accountBusy}>
              Sign in
            </Button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <Button
          type="button"
          variant="text"
          disabled={busy || offlineBusy || accountBusy}
          onClick={() => {
            if (
              !offlinePending ||
              window.confirm('Discard the session-only offline queue and leave?')
            )
              close();
          }}
        >
          Back to console sign-in
        </Button>
      </section>
    </main>
  );
}
