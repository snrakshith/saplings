import {PolicyWorkspace} from './PolicyWorkspace.tsx';
import {RealmsWorkspace} from './RealmsWorkspace.tsx';
import { useState } from 'react';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { permits } from '../../../shared/identity.ts';
import type { Role } from '../../../shared/identity.ts';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';

export default function Settings() {
  const { principal, logout } = useSession();
  const { run, busy, error } = useApi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const [id, setId] = useState('');
  const [active, setActive] = useState(true);
  const [result, setResult] = useState<unknown>(null);
  const [grants, setGrants] = useState('{"CRM":"read"}');
  const [subject, setSubject] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [current, setCurrent] = useState('');
  const [replacement, setReplacement] = useState('');
  if (!principal) return <Notice>Sign in to manage your workspace.</Notice>;
  return <><h1>Workspace settings</h1><Panel title="My account"><p>{principal.email} · {principal.role} · {principal.tenantId}</p>
      <Button disabled={busy} onClick={async () => setResult(await run('/identity/sessions'))}>List my sessions</Button>
      <form onSubmit={async (e) => { e.preventDefault(); const value = await run('/identity/sessions/' + encodeURIComponent(sessionId) + '/revoke', {}); if (value !== undefined) { if (sessionId === principal.sessionId) await logout(); else setResult(await run('/identity/sessions')); } }}>
        <Field label="Session ID"><input required value={sessionId} onChange={(e) => setSessionId(e.target.value)} /></Field><Button disabled={busy}>Revoke session</Button>
      </form>
      <form onSubmit={async (e) => { e.preventDefault(); const value = await run('/identity/password', { current, replacement }); setCurrent(''); setReplacement(''); if (value) await logout(); }}>
        <Field label="Current password"><input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password"><input type="password" required minLength={12} autoComplete="new-password" value={replacement} onChange={(e) => setReplacement(e.target.value)} /></Field><Button disabled={busy}>Change password</Button>
      </form>
      {!permits(principal.role, 'members') && <>{error && <Notice error>{error}</Notice>}<Result value={result} /></>}
    </Panel>
    {permits(principal.role, 'members') && <Panel title="Members">
      <Button disabled={busy} onClick={async () => setResult(await run('/identity/members'))}>List members</Button>
      <form onSubmit={async (e) => { e.preventDefault(); setResult(await run('/identity/members', { email, password, role })); setPassword(''); }}>
        <Field label="Member email"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Initial password"><input type="password" required minLength={12} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value as Role)}><option>viewer</option><option>editor</option>{principal.role === 'owner' && <option>admin</option>}</select></Field>
        <Button disabled={busy}>Add member</Button>
        <Button type="button" disabled={busy || !email} onClick={async () => setResult(await run('/identity/invite', { email, role }))}>Issue invitation code</Button>
      </form>
      <form onSubmit={async (e) => { e.preventDefault(); setResult(await run('/identity/members/' + encodeURIComponent(id) + '/change', { role, active })); }}>
        <Field label="Member ID"><input required value={id} onChange={(e) => setId(e.target.value)} /></Field>
        <Field label="Active membership"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></Field>
        <Button disabled={busy}>Update member</Button>
        <p>Domain grants include CRM, CareOS, PeopleOS, CMS, Forma, LMS and WebBuilder. Use read or write; omitted workspace grants deny access to non-administrators. CRM-all, PreSales-all and CareOS-all grant explicit cross-owner access within the same tenant.</p><Field label="Business domain grants (JSON)"><textarea value={grants} onChange={e => setGrants(e.target.value)} /></Field><Button type="button" disabled={busy || !id} onClick={async () => { try { setResult(await run('/identity/members/' + encodeURIComponent(id) + '/business-grants', { grants: JSON.parse(grants) })); } catch { setResult({ error: 'Invalid grants JSON' }); } }}>Set business grants</Button>
        <Field label="OIDC subject (blank unlinks)"><input value={subject} onChange={e => setSubject(e.target.value)} /></Field><Button type="button" disabled={busy || !id} onClick={async () => setResult(await run('/identity/members/' + encodeURIComponent(id) + '/oidc', { subject }))}>Link or unlink SSO</Button>
        <Button type="button" disabled={busy || !id} onClick={async () => setResult(await run('/identity/members/' + encodeURIComponent(id) + '/recover', {}))}>Issue recovery code</Button>
      </form>
      <Button disabled={busy} onClick={async () => setResult(await run('/identity/audit'))}>View audit</Button>
      {principal.role === 'owner' && <form onSubmit={async e => { e.preventDefault(); const value = await run('/identity/tenant/suspend', { confirmation }); if (value !== undefined) await logout(); }}><Field label="Confirm tenant ID to suspend"><input value={confirmation} onChange={e => setConfirmation(e.target.value)} /></Field><Button disabled={busy || confirmation !== principal.tenantId}>Suspend tenant</Button></form>}
      {error && <Notice error>{error}</Notice>}<Result value={result} />
    </Panel>}{permits(principal.role,'members')&&<><RealmsWorkspace/><PolicyWorkspace/></>}</>;
}
