import { useState } from 'react';
import { useApi } from './api.ts';
import { useSession } from './session.tsx';
import { permits } from '../../shared/identity.ts';
import type { Role } from '../../shared/identity.ts';
import { Button, Field, Notice, Panel, Result } from '../components/primitives.tsx';

export default function Settings() {
  const { principal } = useSession();
  const { run, busy, error } = useApi();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const [id, setId] = useState('');
  const [active, setActive] = useState(true);
  const [result, setResult] = useState<unknown>(null);
  if (!principal) return <Notice>Sign in to manage your workspace.</Notice>;
  return <><h1>Workspace settings</h1><Panel title="My account"><p>{principal.email} · {principal.role} · {principal.tenantId}</p></Panel>
    {permits(principal.role, 'members') && <Panel title="Members">
      <Button disabled={busy} onClick={async () => setResult(await run('/identity/members'))}>List members</Button>
      <form onSubmit={async (e) => { e.preventDefault(); setResult(await run('/identity/members', { email, password, role })); setPassword(''); }}>
        <Field label="Member email"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Initial password"><input type="password" required minLength={12} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value as Role)}><option>viewer</option><option>editor</option>{principal.role === 'owner' && <option>admin</option>}</select></Field>
        <Button disabled={busy}>Add member</Button>
      </form>
      <form onSubmit={async (e) => { e.preventDefault(); setResult(await run('/identity/members/' + encodeURIComponent(id) + '/change', { role, active })); }}>
        <Field label="Member ID"><input required value={id} onChange={(e) => setId(e.target.value)} /></Field>
        <Field label="Active membership"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></Field>
        <Button disabled={busy}>Update member</Button>
      </form>
      <Button disabled={busy} onClick={async () => setResult(await run('/identity/audit'))}>View audit</Button>
      {error && <Notice error>{error}</Notice>}<Result value={result} />
    </Panel>}</>;
}
