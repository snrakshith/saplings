import { downloadText } from '../../app/download.ts';
import { FeatureWorkspace } from './FeatureWorkspace.tsx';
import { permits } from '../../../shared/identity.ts';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';
import { configInput } from '../../../shared/validation.ts';
import type { BumpType, ConfigList, ConfigVersion } from '../../../shared/contracts.ts';

export default function SizaPage() {
  const { token, principal } = useSession();
  const canWrite = principal && permits(principal.role, 'write');
  const { run, busy, error } = useApi();
  const [name, setName] = useState('');
  const [data, setData] = useState('{}');
  const [expected, setExpected] = useState('');
  const [bumpType, setBump] = useState<BumpType>('patch');
  const [result, setResult] = useState<ConfigList | ConfigVersion | null>(null);
  const [validation, setValidation] = useState('');
  useEffect(() => { setResult(null); }, [token]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setValidation(''); setResult(null);
    let parsed: unknown;
    try { parsed = JSON.parse(data); } catch { setValidation('Enter valid JSON.'); return; }
    const input = configInput({ name, data: parsed, bumpType });
    if (!input) { setValidation('Enter a valid name and JSON object without reserved keys.'); return; }
    setResult(await run<ConfigVersion>('/siza/config', { ...input, ...(expected === '' ? {} : { expectedRevision: Number(expected) }) }) ?? null);
  }
  async function list() { setValidation(''); setResult(await run<ConfigList>('/siza/config') ?? null); }
  async function latest() { setValidation(''); setResult(await run<ConfigVersion>('/siza/config/' + encodeURIComponent(name) + '/latest') ?? null); }
  return <><Panel title="Configuration versions">
    {!token && <Notice>Sign in to use this module.</Notice>}
    <form onSubmit={save}>
      <Field label="Configuration name"><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Configuration JSON"><textarea required value={data} onChange={(e) => setData(e.target.value)} /></Field>
      <Field label="Version bump"><select value={bumpType} onChange={(e) => setBump(e.target.value as BumpType)}><option>patch</option><option>minor</option><option>major</option></select></Field>
      <Field label="Expected revision (optional)"><input type="number" min={0} value={expected} onChange={e => setExpected(e.target.value)} /></Field>
      <div className="actions">
        <Button disabled={!canWrite || busy}>Save new version</Button>
        <Button type="button" disabled={!token || busy} onClick={list}>List configurations</Button>
        <Button type="button" disabled={!token || busy || !name} onClick={latest}>Latest version</Button>
        <Button type="button" disabled={busy || !token || !name} onClick={async () => { const history = await run<{ items: ConfigVersion[] }>('/siza/config/' + encodeURIComponent(name) + '/history'); if (history) setResult({ count: history.items.length, configs: history.items }); }}>Version history</Button>
      </div>
    </form>
    {busy && <Notice>Working…</Notice>}{(validation || error) && <Notice error>{validation || error}</Notice>}{result && <Button type="button" onClick={()=>downloadText('siza-config.json',JSON.stringify(result,null,2),'application/json')}>Export displayed configurations</Button>}<Result value={result} />
  </Panel><FeatureWorkspace /></>;
}
