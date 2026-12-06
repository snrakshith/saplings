import { useState } from 'react';
import { IntegrationToolsWorkspace } from './IntegrationToolsWorkspace.js';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, ProjectSummary } from '../../contracts.js';
import { download, message, type consoleApi } from '../api.js';

type Entry = { id: string; category: string; status: string; liveVerified: boolean; scope: string; version?: string; requiredBindings?: string[]; capabilityIds?: string[] };
type Draft = { revision: number; digest: string; author: string; config: { version: string; runtime: string; bindings: Record<string,string> } };
type Observation = { sequence: number; revision: number; status: string; mode: 'fixture'|'live'; at: number; durationMs: number; requestId: string };
type Detail = { definition: Entry; latest: number; active: number|null; state: string; health: string; observation: Observation|null; draft: Draft|null; routing?:{correlationId:string;attempts:number;secondary:string|null;secondaryObservation:Observation|null} };
type Resilience = {active:number|null;policy:{version:number;retries:number;backoffMs:number;failureThreshold:number;cooldownMs:number;secondary:string|null;secondaryRevision:number|null};circuit:string;metrics:{samples:number;failures:number;errorRate:number;averageMs:number|null};quota:{limit:number;remaining:number;retryAfterMs:number}|null};
type History = { items: Observation[]; next: number|null };

export function AdapterGovernanceWorkspace({ api, operator, projectId }: { api: ReturnType<typeof consoleApi>; operator: ConsoleSession; projectId: string }) {
  const allowed = ['development','staging','production','test'].filter(e => operator.role==='admin'||!operator.environments||operator.environments.includes(e));
  const [tenants,setTenants] = useState<ProjectSummary['tenants']>([]);
  const [tenant,setTenant] = useState('');
  const [environment,setEnvironment] = useState(allowed[0]??'');
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState('');
  const [verification,setVerification] = useState('all');
  const [implementation,setImplementation] = useState('implemented');
  const [entries,setEntries] = useState<Entry[]>([]);
  const [detail,setDetail] = useState<Detail>();
  const [bindings,setBindings] = useState<Record<string,string>>({});
  const [history,setHistory] = useState<History>();
  const [resilience,setResilience] = useState<Resilience>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const base = '/projects/'+encodeURIComponent(projectId)+'/tenants/'+encodeURIComponent(tenant)+'/environments/'+environment+'/adapters';
  const endpoint = detail ? base+'/'+encodeURIComponent(detail.definition.id) : '';
  const edit = ['admin','editor'].includes(operator.role), review = ['admin','operator'].includes(operator.role);
  function reset() {setEntries([]);setDetail(undefined);setHistory(undefined);setBindings({});setResilience(undefined);}
  async function run(fn:()=>Promise<void>) {setBusy(true);setError('');setNotice('');try{await fn();}catch(cause){setError(message(cause));}finally{setBusy(false);}}
  function applyDetail(value: Detail) {setDetail(value);setBindings({...value.draft?.config.bindings});setHistory(undefined);setResilience(undefined);}
  async function read(id:string) {applyDetail(await api<Detail>(base+'/'+encodeURIComponent(id)));}
  async function search() {
    setDetail(undefined);setHistory(undefined);setBindings({});setResilience(undefined);
    const q=new URLSearchParams({query,category,verification,implementation});
    setEntries(await api<Entry[]>(base+'?'+q));
  }
  if (!allowed.length) return <section className="panel"><h2>Managed adapters</h2><p>No authorized environments.</p></section>;
  return <section className="panel" aria-label="Managed adapters">
    <h2>Managed adapters</h2>
    <p>Versioned host-binding metadata for the selected tenant. Approval does not deploy a provider. Fixture observations never establish live connectivity.</p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <fieldset disabled={busy}>
      <legend>Tenant and environment</legend>
      <Button type="button" onClick={()=>void run(async()=>{const projects=await api<ProjectSummary[]>('/projects');const next=projects.find(p=>p.id===projectId)?.tenants??[];setTenants(next);setTenant(next[0]?.id??'');reset();})}>Load project tenants</Button>
      <label className="field">Tenant<select value={tenant} onChange={e=>{setTenant(e.target.value);reset();}}><option value="">Select tenant</option>{tenants.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label className="field">Environment<select value={environment} onChange={e=>{setEnvironment(e.target.value);reset();}}>{allowed.map(e=><option key={e}>{e}</option>)}</select></label>
      <label className="field">Search adapters<input maxLength={80} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label className="field">Category<input maxLength={80} value={category} onChange={e=>setCategory(e.target.value)} placeholder="e.g. notifications"/></label>
      <label className="field">Implementation<select value={implementation} onChange={e=>setImplementation(e.target.value)}><option value="implemented">Implemented</option><option value="planned">Planned</option><option value="all">All</option></select></label>
      <label className="field">Catalog verification<select value={verification} onChange={e=>setVerification(e.target.value)}><option value="all">All</option><option value="verified">Verified</option><option value="unverified">Unverified</option></select></label>
      <Button type="button" disabled={!tenant} onClick={()=>void run(search)}>Find adapters</Button>
    </fieldset>
    {entries.length>0&&<ul className="rows">{entries.map(entry=><li key={entry.id}><div><strong>{entry.id}</strong> · {entry.category} · {entry.status} · {entry.version??'not registered'} · {entry.liveVerified?'catalog verified':'live unverified'}<p>{entry.scope}</p></div><Button disabled={busy||entry.status!=='implemented'} type="button" onClick={()=>void run(()=>read(entry.id))}>Manage</Button></li>)}</ul>}
    {detail&&<fieldset disabled={busy}>
      <legend>{detail.definition.id} configuration</legend>
      <p role="status">{detail.state} · health {detail.health} · {detail.observation?.mode??'no probe evidence'}</p>
      {detail.routing&&<p>Correlation <code>{detail.routing.correlationId}</code> · {detail.routing.attempts} primary attempts{detail.routing.secondary&&(' · secondary '+detail.routing.secondary+' · '+detail.routing.secondaryObservation?.status)}</p>}
      <p>Latest revision {detail.latest} · approved revision {detail.active??'none'}</p>
      <p>Installed version {detail.definition.version} · {detail.definition.capabilityIds?.join(', ')}</p>
      <p>Only binding references (env:VARIABLE or host:binding). Never enter credential values.</p>
      {detail.definition.requiredBindings?.map(field=><label className="field" key={field}>{field}<input maxLength={85} readOnly={!edit} value={bindings[field]??''} onChange={e=>setBindings(current=>({...current,[field]:e.target.value}))}/></label>)}
      {edit&&<Button type="button" onClick={()=>void run(async()=>{await api(endpoint+'/draft','POST',{expected:detail.latest,config:{version:detail.definition.version,runtime:'node',bindings}});await read(detail.definition.id);setNotice('Draft saved; independent approval required.');})}>Save draft</Button>}
      {detail.draft&&<><p>Stored draft author {detail.draft.author} · digest {detail.draft.digest}</p><pre>{JSON.stringify(detail.draft.config,null,2)}</pre></>}
      {review&&detail.draft&&detail.active!==detail.latest&&detail.draft.author!==operator.id&&<Button type="button" onClick={()=>void run(async()=>{applyDetail(await api<Detail>(endpoint+'/approve','POST',{revision:detail.latest,digest:detail.draft!.digest}));setNotice('Configuration approved, not deployed.');})}>Approve stored revision</Button>}
      {review&&detail.active!==null&&<>
        <Button type="button" onClick={()=>void run(async()=>{applyDetail(await api<Detail>(endpoint+'/probe','POST',{revision:detail.active}));})}>Run host probe</Button>
        <Button type="button" variant="outlined" onClick={()=>{if(window.confirm('Revoke the approved configuration?'))void run(async()=>{applyDetail(await api<Detail>(endpoint+'/revoke','POST',{revision:detail.latest,active:detail.active}));});}}>Revoke configuration</Button>
      </>}
      <Button type="button" onClick={()=>void run(async()=>{setResilience(await api<Resilience>(endpoint+'/resilience'));})}>Load resilience policy and metrics</Button>
      {resilience&&<fieldset disabled={busy||!review||resilience.active===null}>
        <legend>Read-only probe resilience</legend>
        <p>Circuit: {resilience.circuit} · {resilience.metrics.samples} observations in the last hour · {resilience.metrics.failures} errors · mean latency {resilience.metrics.averageMs??'unknown'} ms</p>
        <p>{resilience.quota?('Quota '+resilience.quota.remaining+'/'+resilience.quota.limit+' · retry after '+resilience.quota.retryAfterMs+' ms'):'No provider quota reported'}</p>
        {(['retries','backoffMs','failureThreshold','cooldownMs'] as const).map(key=><label className="field" key={key}>{key}<input type="number" value={resilience.policy[key]} onChange={e=>setResilience({...resilience,policy:{...resilience.policy,[key]:Number(e.target.value)}})}/></label>)}
        <label className="field">Secondary adapter (same category, active revision)<input maxLength={80} value={resilience.policy.secondary??''} onChange={e=>setResilience({...resilience,policy:{...resilience.policy,secondary:e.target.value||null}})}/></label>
        <Button type="button" onClick={()=>void run(async()=>{const {version,retries,backoffMs,failureThreshold,cooldownMs,secondary}=resilience.policy;setResilience(await api<Resilience>(endpoint+'/resilience','POST',{revision:resilience.active,expected:version,retries,backoffMs,failureThreshold,cooldownMs,secondary}));setNotice('Probe resilience policy saved.');})}>Save resilience policy</Button>
      </fieldset>}
      <Button type="button" onClick={()=>void run(async()=>{setHistory(await api<History>(endpoint+'/history'));})}>Load diagnostics</Button>
      <Button type="button" onClick={()=>void run(async()=>{download('adapter-audit-page.json',await api(endpoint+'/audit'));})}>Export latest audit page</Button>
    </fieldset>}
    {tenant&&<IntegrationToolsWorkspace key={base} api={api} operator={operator} endpoint={base.replace(/\/adapters$/,'/integration-tools')}/>}
    {history&&<><table><caption>Diagnostic observations (up to 50 per page)</caption><thead><tr><th>Revision</th><th>Outcome</th><th>Observed UTC</th><th>Duration</th><th>Request ID</th></tr></thead><tbody>{history.items.map(row=><tr key={row.sequence}><td>{row.revision}</td><td>{row.status} · {row.mode}</td><td>{new Date(row.at).toISOString()}</td><td>{row.durationMs} ms</td><td>{row.requestId}</td></tr>)}</tbody></table>{history.next&&<Button disabled={busy} type="button" onClick={()=>void run(async()=>{setHistory(await api<History>(endpoint+'/history?before='+history.next));})}>Older diagnostics</Button>}</>}
  </section>;
}
