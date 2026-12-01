import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SchemaForm, validateForm } from '@saplings/forms';
import { DataGrid } from '@saplings/data-grid';
import { BarChart } from '@saplings/charts';

type Project = { id: string; name: string };
function Workspace({ token, signOut }: { token: string; signOut: () => void }) {
  const [session, setSession] = useState<{ tenantId: string; permissions: string[] }>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [values, setValues] = useState({ name: '' });
  const [audit, setAudit] = useState<{ id: string; action: string }[]>([]);
  const [inbox, setInbox] = useState<{ id: string; body: string }[]>([]);
  const [billing, setBilling] = useState<{ subscriptions: { id: string; status: string }[] }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingProject = useRef<{ name: string; key: string } | undefined>(undefined);
  async function api(path: string, method = 'GET', body?: object, idempotencyKey?: string) {
    const response = await fetch('/api/' + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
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
    void refresh().catch(() => setError('Unable to authenticate or load workspace'));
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
          <p>Local trial only; no live payment processing.</p>
          <ul>
            {billing?.subscriptions.map((item) => (
              <li key={item.id}>{item.status}</li>
            ))}
          </ul>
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
