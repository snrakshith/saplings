import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SchemaForm, validateForm } from '@saplings/uikit/forms';
import { DataGrid } from '@saplings/data-grid';
import { BarChart } from '@saplings/charts';

type Project = { id: string; name: string };
function Workspace({ token, signOut }: { token?: string; signOut: () => void }) {
  const [session, setSession] = useState<{ tenantId: string; permissions: string[] }>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [values, setValues] = useState({ name: '' });
  const [audit, setAudit] = useState<{ id: string; action: string }[]>([]);
  const [inbox, setInbox] = useState<{ id: string; body: string }[]>([]);
  const [billing, setBilling] = useState<{
    recurringEnabled?: boolean;
    onboardingEnabled?: boolean;
    subscriptions: { id: string; status: string }[];
  }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [terms, setTerms] = useState<{
    subscriptionId: string;
    amountMinor: number;
    currency: string;
    intervalDays: number;
  }>();
  const [consent, setConsent] = useState(false);
  const pendingMandate = useRef<{ fingerprint: string; key: string } | undefined>(undefined);
  const pendingProject = useRef<{ name: string; key: string } | undefined>(undefined);
  async function api(path: string, method = 'GET', body?: object, idempotencyKey?: string) {
    const response = await fetch('/api/' + path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status === 401 && !token) signOut();
    if (!response.ok) throw new Error('Request failed (' + response.status + ')');
    return response.json();
  }
  async function refresh() {
    const current = await api('session');
    setSession(current);
    setProjects(await api('projects'));
    if (current.permissions.includes('audit:read')) setAudit(await api('audit'));
    if (current.permissions.includes('billing:read')) setBilling(await api('billing'));
    if (current.permissions.includes('notifications:read')) setInbox(await api('notifications'));
  }
  async function action(operation: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void (async () => {
      await refresh();
      const query = new URLSearchParams(window.location.search);
      const id = query.get('billing_setup');
      const session = query.get('session_id');
      if (id && session) {
        await api('billing/mandate/complete', 'POST', { id, session });
        window.history.replaceState(null, '', window.location.pathname);
        await refresh();
      }
    })().catch(() => setError('Unable to authenticate or verify billing setup'));
  }, []);
  const allowed = (permission: string) => session?.permissions.includes(permission);
  const errors = validateForm(values, {
    name: (value) =>
      value.trim() && value.trim().length <= 120 ? undefined : 'Enter 1–120 characters',
  });
  return (
    <main>
      <h1>Project workspace</h1>
      <button onClick={signOut}>Sign out</button>
      <p>{session ? 'Tenant: ' + session.tenantId : 'Authenticating'}</p>
      {error && <p role="alert">{error}</p>}
      {allowed('projects:write') && (
        <SchemaForm
          fields={[{ name: 'name', label: 'Project name' }]}
          values={values}
          errors={errors}
          onChange={(_name, value) => setValues({ name: value })}
          onSubmit={(event) => {
            event.preventDefault();
            if (!errors.name)
              void action(async () => {
                const name = values.name.trim();
                if (pendingProject.current?.name !== name)
                  pendingProject.current = { name, key: crypto.randomUUID() };
                await api('projects', 'POST', { name }, pendingProject.current.key);
                pendingProject.current = undefined;
                setValues({ name: '' });
              });
          }}
        >
          <button disabled={busy}>Create project</button>
        </SchemaForm>
      )}
      <DataGrid
        caption="Projects"
        rows={projects}
        rowKey={(row) => row.id}
        columns={[{ id: 'name', header: 'Name', render: (row) => row.name }]}
      />
      <BarChart title="Visible projects" data={[{ label: 'Projects', value: projects.length }]} />
      {allowed('billing:read') && (
        <section>
          <h2>Subscriptions</h2>
          <p>
            {billing?.recurringEnabled
              ? 'Recurring billing requires a verified payment mandate.'
              : 'Local trial only; no live payment processing.'}
          </p>
          <ul>
            {billing?.subscriptions.map((item) => (
              <li key={item.id}>
                {item.status}
                {billing?.recurringEnabled &&
                  allowed('billing:write') &&
                  ['trialing', 'active'].includes(item.status) && (
                    <>
                      {billing.onboardingEnabled && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              setConsent(false);
                              setTerms(await api('billing/terms/' + item.id));
                            })
                          }
                        >
                          Set up payment method
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() =>
                          void action(() => api('billing/schedule', 'POST', { id: item.id }))
                        }
                      >
                        Enable recurring billing
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void action(() => api('billing/cancel', 'POST', { id: item.id }))
                        }
                      >
                        Cancel subscription
                      </button>
                    </>
                  )}
              </li>
            ))}
          </ul>
          {terms && allowed('billing:write') && (
            <div>
              <p>
                Future recurring charge: {terms.amountMinor} minor units of {terms.currency} every{' '}
                {terms.intervalDays} days.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />{' '}
                I authorize these future off-session charges after enabling recurring billing.
              </label>
              <button
                disabled={busy || !consent}
                onClick={() =>
                  void action(async () => {
                    const fingerprint = JSON.stringify(terms);
                    if (pendingMandate.current?.fingerprint !== fingerprint)
                      pendingMandate.current = { fingerprint, key: crypto.randomUUID() };
                    const result = await api(
                      'billing/mandate/start',
                      'POST',
                      {
                        id: terms.subscriptionId,
                        amountMinor: terms.amountMinor,
                        currency: terms.currency,
                        intervalDays: terms.intervalDays,
                        consent,
                      },
                      pendingMandate.current.key,
                    );
                    window.location.assign(result.url);
                  })
                }
              >
                Continue to secure payment setup
              </button>
            </div>
          )}
          {allowed('billing:write') && (
            <button disabled={busy} onClick={() => void action(() => api('billing/trial', 'POST'))}>
              Start trial
            </button>
          )}
        </section>
      )}
      {allowed('audit:read') && (
        <section>
          <h2>Audit log</h2>
          <ul>
            {audit.map((item) => (
              <li key={item.id}>{item.action}</li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>Notifications</h2>
        <ul>
          {inbox.map((item) => (
            <li key={item.id}>{item.body}</li>
          ))}
        </ul>
        {allowed('notifications:write') && (
          <button
            disabled={busy}
            onClick={() => void action(() => api('notifications/test', 'POST'))}
          >
            Send test notification
          </button>
        )}
      </section>
    </main>
  );
}
function App() {
  const [token, setToken] = useState('');
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState('loading');
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const config = await fetch('/api/auth/config', { cache: 'no-store' });
        if (!config.ok) throw new Error();
        const { mode } = await config.json();
        if (mode === 'browser') {
          const session = await fetch('/api/session', { cache: 'no-store' });
          setSignedIn(session.ok);
        }
        setMode(mode);
      } catch {
        setMode('disabled');
      }
    })();
  }, []);
  if (mode === 'loading') return <p>Loading sign-in</p>;
  if (mode === 'browser')
    return signedIn ? (
      <Workspace
        signOut={() => {
          void fetch('/api/auth/logout', { method: 'POST' })
            .then((response) => {
              if (response.ok || response.status === 503) setSignedIn(false);
            })
            .catch(() => undefined);
        }}
      />
    ) : (
      <main>
        <h1>Project sign-in</h1>
        <a href="/api/auth/login">Sign in with identity provider</a>
      </main>
    );
  if (mode !== 'development') return <p>Browser sign-in is not configured.</p>;
  return token ? (
    <Workspace
      key={token}
      token={token}
      signOut={() => {
        setToken('');
        setDraft('');
      }}
    />
  ) : (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setToken(draft);
        setDraft('');
      }}
    >
      <h1>Development sign-in</h1>
      <label>
        Access token{' '}
        <input
          type="password"
          autoComplete="off"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          required
        />
      </label>
      <button>Sign in</button>
    </form>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
