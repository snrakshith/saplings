import {ProviderWorkspaces} from './ProviderWorkspaces.tsx';
import {ContentDeliveryWorkspace} from './ContentDeliveryWorkspace.tsx';
import {CustomerPortalWorkspace} from './CustomerPortalWorkspace.tsx';
import { downloadText } from '../../app/download.ts';
import {IntegrationWorkspace} from './IntegrationWorkspace.tsx';
import {LearningAdminWorkspace} from './LearningAdminWorkspace.tsx';
import {PublishingWorkspace} from './PublishingWorkspace.tsx';
import {SdkWorkspace} from './SdkWorkspace.tsx';
import { ScheduleWorkspace } from './ScheduleWorkspace.tsx';
import { FeatureWorkspace } from './FeatureWorkspace.tsx';
import { permits } from '../../../shared/identity.ts';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';
import { configInput } from '../../../shared/validation.ts';
import type { BumpType, ConfigList, ConfigVersion, Environment } from '../../../shared/contracts.ts';

export default function SizaPage() {
  const { token, principal } = useSession();
  const canWrite = principal && permits(principal.role, 'write');
  const { run, busy, error } = useApi();
  const [environment,setEnvironment]=useState<Environment>('development');
  const [projectId,setProjectId]=useState('default');
  const query='?'+new URLSearchParams({environment,projectId});
  const [name, setName] = useState('');
  const [data, setData] = useState('{}');
  const [expected, setExpected] = useState('');
  const [restoreRevision,setRestoreRevision]=useState('');
  const [bumpType, setBump] = useState<BumpType>('patch');
  const [result, setResult] = useState<ConfigList | ConfigVersion | null>(null);
  const [validation, setValidation] = useState('');
  useEffect(() => { setResult(null); }, [token]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setValidation(''); setResult(null);
    let parsed: unknown;
    try { parsed = JSON.parse(data); } catch { setValidation('Enter valid JSON.'); return; }
    const input = configInput({ name, data: parsed, bumpType, environment,projectId });
    if (!input) { setValidation('Enter a valid name and JSON object without reserved keys.'); return; }
    setResult(await run<ConfigVersion>('/siza/config', { ...input, ...(expected === '' ? {} : { expectedRevision: Number(expected) }) }) ?? null);
  }
  async function list() { setValidation(''); setResult(await run<ConfigList>('/siza/config'+query) ?? null); }
  async function latest() { setValidation(''); setResult(await run<ConfigVersion>('/siza/config/' + encodeURIComponent(name) + '/latest'+query) ?? null); }
  return <><Panel title="Configuration versions">
    {!token && <Notice>Sign in to use this module.</Notice>}
    <form onSubmit={save}>
      <Field label="Configuration project dimension"><input required value={projectId} onChange={e=>{setProjectId(e.target.value);setExpected('');setRestoreRevision('');setResult(null);}}/></Field>
      <Field label="Configuration environment"><select value={environment} onChange={e=>{setEnvironment(e.target.value as Environment);setExpected('');setRestoreRevision('');setResult(null);}}><option>development</option><option>staging</option><option>production</option></select></Field>
      <Field label="Configuration name"><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Configuration JSON"><textarea required value={data} onChange={(e) => setData(e.target.value)} /></Field>
      <Field label="Version bump"><select value={bumpType} onChange={(e) => setBump(e.target.value as BumpType)}><option>patch</option><option>minor</option><option>major</option></select></Field>
      <Field label="Expected revision (optional)"><input type="number" min={0} value={expected} onChange={e => setExpected(e.target.value)} /></Field>
      <div className="actions">
        <Button disabled={!canWrite || busy}>Save new version</Button>
        <Button type="button" disabled={!token || busy} onClick={list}>List configurations</Button>
        <Button type="button" disabled={!token || busy || !name} onClick={latest}>Latest version</Button>
        <Button type="button" disabled={busy || !token || !name} onClick={async () => { const history = await run<{ items: ConfigVersion[] }>('/siza/config/' + encodeURIComponent(name) + '/history'+query); if (history) setResult({ count: history.items.length, configs: history.items }); }}>Version history</Button>
      </div>
    </form>
    <Field label="Restore historical revision"><input type="number" min={1} step={1} value={restoreRevision} onChange={e=>setRestoreRevision(e.target.value)}/></Field>
    <Button type="button" disabled={!canWrite||busy||!name||!Number.isSafeInteger(Number(restoreRevision))||Number(restoreRevision)<1||!Number.isSafeInteger(Number(expected))||Number(expected)<=Number(restoreRevision)} onClick={async()=>{setValidation('');const item=await run<ConfigVersion>('/siza/config/'+encodeURIComponent(name)+'/restore'+query,{revision:Number(restoreRevision),expectedRevision:Number(expected)});if(item){setResult(item);setExpected(String(item.revision));setData(JSON.stringify(item.data,null,2));}}}>Restore as new version</Button>
    <p>Set the expected current revision and the historical revision. Restoring creates an audited new version without deleting history.</p>
    {busy && <Notice>Working…</Notice>}{(validation || error) && <Notice error>{validation || error}</Notice>}{result && <Button type="button" onClick={()=>downloadText('siza-config.json',JSON.stringify(result,null,2),'application/json')}>Export displayed configurations</Button>}<Result value={result} />
  </Panel><FeatureWorkspace /><ScheduleWorkspace /><SdkWorkspace /><PublishingWorkspace /><ContentDeliveryWorkspace /><ProviderWorkspaces /><LearningAdminWorkspace /><IntegrationWorkspace /><CustomerPortalWorkspace/></>;
}
