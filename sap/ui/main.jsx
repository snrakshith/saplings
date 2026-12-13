import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { modules } from '../shared/modules.mjs';
import './styles.css';

function App() {
  const [active, setActive] = useState('siza');
  const [token, setToken] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [data, setData] = useState('{}');
  const [projectId, setProject] = useState('demo');
  const [environment, setEnvironment] = useState('development');
  const [event, setEvent] = useState('');
  const [identity, setIdentity] = useState('');
  const module = modules.find((item) => item.id === active);

  async function request(path, body) {
    setBusy(true); setError(''); setResult(null);
    try {
      const response = await fetch('/api/' + path, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? 'Request failed');
      setResult(payload);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="shell">
    <aside><h1>SAP</h1><p>Unified platform</p><nav aria-label="Products">
      {modules.map((item) => <button key={item.id} aria-current={active === item.id ? 'page' : undefined}
        disabled={busy} onClick={() => { setActive(item.id); setResult(null); setError(''); }}>{item.name}<small>{item.status}</small></button>)}
    </nav></aside>
    <main><header><h2>{module.name}</h2><p>{module.scope}</p></header>
      <label>Local operator token<input type="password" value={token} autoComplete="off" onChange={(e) => setToken(e.target.value)} /></label>
      <p className="notice">Single-operator development preview. Product parity and shared identity are not yet complete.</p>
      {active === 'siza' ? <section><h3>Configuration versions</h3>
        <form onSubmit={(e) => { e.preventDefault(); try { request('siza/config', { name, data: JSON.parse(data) }); } catch { setError('Invalid JSON'); } }}>
          <label>Configuration name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Configuration JSON<textarea required value={data} onChange={(e) => setData(e.target.value)} /></label>
          <button disabled={busy || !token}>Save new version</button>
          <button type="button" disabled={busy || !token} onClick={() => request('siza/config')}>List configurations</button>
        </form></section> : active === 'pulse' ? <section><h3>Product events</h3>
        <form onSubmit={(e) => { e.preventDefault(); request('pulse/events', { projectId, environment, event, distinctId: identity }); }}>
          <label>Project<input required value={projectId} onChange={(e) => setProject(e.target.value)} /></label>
          <label>Environment<select value={environment} onChange={(e) => setEnvironment(e.target.value)}>{['development', 'staging', 'production'].map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Event<input required value={event} onChange={(e) => setEvent(e.target.value)} /></label>
          <label>Distinct ID<input required value={identity} onChange={(e) => setIdentity(e.target.value)} /></label>
          <button disabled={busy || !token}>Record event</button>
          <button type="button" disabled={busy || !token} onClick={() => request('pulse/events?' + new URLSearchParams({ projectId, environment }))}>List events</button>
        </form></section> : <section><h3>Migration pending</h3><p>Source preserved at <code>{module.snapshot}</code>. No legacy runtime is launched or proxied.</p></section>}
      {error && <p role="alert">{error}</p>}
      {result && <pre aria-live="polite">{JSON.stringify(result, null, 2)}</pre>}
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
