import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { modules, modulePath } from '../../shared/modules.ts';
import { useSession } from './session.tsx';
import { Field, Button, Notice } from '../components/primitives.tsx';

export function Shell() {
  const { principal, login, logout } = useSession();
  const [tenant, setTenant] = useState('local');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [redeemMode, setRedeemMode] = useState(false);
  const [oidcEnabled, setOidcEnabled] = useState(false);
  useEffect(() => { const controller = new AbortController(); void fetch('/api/identity/oidc/status', { signal: controller.signal }).then(r => r.json()).then(v => setOidcEnabled(v.enabled === true)).catch(() => {}); return () => controller.abort(); }, []);
  async function startSso() {
    const proof = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    const response = await fetch('/api/identity/oidc/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: tenant, browserProof: proof }) });
    if (!response.ok) throw new Error('Unable to start SSO.');
    const { url } = await response.json() as { url: string };
    if (new URL(url).protocol !== 'https:') throw new Error('Invalid SSO endpoint');
    sessionStorage.setItem('sap-oidc-proof', proof);
    location.assign(url);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function action(fn: () => Promise<void>) {
    setBusy(true); setError('');
    try { await fn(); setPassword(''); } catch (e) { setError(e instanceof Error ? e.message : 'Request failed'); } finally { setBusy(false); }
  }
  return <div className="shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className="sidebar">
      <NavLink to="/" className="brand" end>SAP <span>Workspace</span></NavLink>
      <nav aria-label="Products">
        <NavLink to="/" end>Overview</NavLink>
        {modules.map((module) => <NavLink key={module.id} to={modulePath(module.id)}>
          <span>{module.name}</span><small className={'status ' + module.status}>{module.status}</small>
        </NavLink>)}
      </nav>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <span className="preview">Local development preview</span>
        {principal ? <div className="session"><span>{principal.email} · {principal.tenantId} · {principal.role}</span><NavLink to="/settings">Settings</NavLink><Button disabled={busy} onClick={() => void action(logout)}>Sign out</Button></div> :
        <form className="session" onSubmit={(e) => { e.preventDefault(); void action(async () => { if (!redeemMode) return login(tenant, email, password); const response = await fetch('/api/identity/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: tenant, code, password }) }); if (!response.ok) throw new Error('Invalid or expired code.'); setCode(''); setRedeemMode(false); }); }}>
          <Field label="Tenant"><input required value={tenant} onChange={(e) => setTenant(e.target.value)} /></Field>
          {redeemMode ? <Field label="Invitation or recovery code"><input type="password" required value={code} onChange={e => setCode(e.target.value)} /></Field> : <Field label="Email"><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
          <Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Button disabled={busy}>{redeemMode ? 'Set password' : 'Sign in'}</Button>{oidcEnabled && !redeemMode && <Button type="button" disabled={busy || !tenant} onClick={() => void action(startSso)}>Sign in with SSO</Button>}<Button type="button" disabled={busy} onClick={() => { setRedeemMode(!redeemMode); setPassword(''); setCode(''); }}>{redeemMode ? 'Back to sign in' : 'Redeem code'}</Button>
        </form>}{error && <Notice error>{error}</Notice>}
      </header>
      <main id="main-content" tabIndex={-1} className="main"><Outlet /></main>
    </div>
  </div>;
}
