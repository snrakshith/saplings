import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { dashboardMetrics } from '../../../packages/domain/dashboard.mjs';
import { dashboardProfile } from '../../../packages/domain/dashboard-profile.mjs';

function App() {
  const [token, setToken] = useState('');
  const [schema, setSchema] = useState(null);
  const [values, setValues] = useState({});
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  async function call(path, body, key) {
    const response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body === undefined
          ? {}
          : { 'Content-Type': 'application/json', 'Idempotency-Key': key }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? 'Request failed');
    return data;
  }
  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main style={{ '--category-primary': dashboardProfile.primary }}>
      <h1>{dashboardProfile.title}</h1>
      {schema && <p>{schema.title}</p>}
      <p>Local tenant-scoped SaaS reference. No live provider integration.</p>
      {!schema ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              const next = await call('/api/schema');
              const rows = await call('/api/records');
              setValues(
                Object.fromEntries(next.fields.map(({ key, sample }) => [key, String(sample)])),
              );
              setRecords(rows);
              setSchema(next);
            });
          }}
        >
          <label>
            Access token
            <input
              required
              type="password"
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              disabled={busy}
            />
          </label>
          <button disabled={busy}>Connect</button>
        </form>
      ) : (
        <>
          <button
            disabled={busy}
            onClick={() => {
              setSchema(null);
              setToken('');
              setRecords([]);
              setPending(null);
            }}
          >
            Sign out
          </button>
          {schema.canWrite && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                run(async () => {
                  const payload = Object.fromEntries(
                    schema.fields.map(({ key, type }) => [
                      key,
                      type === 'integer' ? Number(values[key]) : values[key],
                    ]),
                  );
                  const serialized = JSON.stringify(payload);
                  const key =
                    pending?.serialized === serialized ? pending.key : crypto.randomUUID();
                  setPending({ serialized, key });
                  await call('/api/records', payload, key);
                  setRecords(await call('/api/records'));
                  setPending(null);
                });
              }}
            >
              {schema.fields.map(({ key, label, type }) => (
                <label key={key}>
                  {label}
                  <input
                    required
                    disabled={busy}
                    type={type === 'integer' ? 'number' : 'text'}
                    min={type === 'integer' ? 0 : undefined}
                    step={type === 'integer' ? 1 : undefined}
                    value={values[key] ?? ''}
                    onChange={(event) => setValues({ ...values, [key]: event.target.value })}
                  />
                </label>
              ))}
              <button disabled={busy}>Submit</button>
            </form>
          )}
          <h2>Activity summary</h2>
          <p>Loaded tenant records only; not lifetime totals.</p>
          <div className="dashboard" aria-label="Category metrics">
            {dashboardMetrics(dashboardProfile, records).map(({ label, value }) => (
              <article key={label}>
                <h3>{label}</h3>
                <p>{value === null ? 'Unavailable' : value.toLocaleString()}</p>
              </article>
            ))}
          </div>
          <h2>Results</h2>
          <button
            disabled={busy}
            onClick={() => run(async () => setRecords(await call('/api/records')))}
          >
            Refresh
          </button>
          <pre>{JSON.stringify(records, null, 2)}</pre>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
createRoot(document.getElementById('root')).render(<App />);
