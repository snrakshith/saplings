import { useEffect,useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { RuntimeDomain, RuntimeOperation, RuntimeStatus, RuntimeEvent, RuntimeKind } from '../../../shared/runtime-operations.js';
import type {DeliveryClient,MobileProjectProfile,AltairServiceProfile} from '@saplings/sdk/delivery';
import { type consoleApi,message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import {PostgresHealthPanel} from './PostgresHealthPanel.js';
import {DomainRequestForm} from './DomainRequestForm.js';
import {DeliveryDashboardPanel} from './DeliveryDashboardPanel.js';
import {OperationDiagnosticsPanel} from './OperationDiagnosticsPanel.js';
import {ProviderObservationPanel} from './ProviderObservationPanel.js';
import {DatabaseLifecyclePanel} from './DatabaseLifecyclePanel.js';
import {AltairServiceProfiles} from './AltairServiceProfiles.js';
import {OtaRolloutPanel} from './OtaRolloutPanel.js';
import {MobileProjectProfiles} from './MobileProjectProfiles.js';
import {ScheduledWorkloadPanel} from './ScheduledWorkloadPanel.js';
const image='registry.example.org/app@sha256:'+'a'.repeat(64);
const examples:Record<RuntimeDomain,Record<string,unknown>[]> = {
 flow:[{kind:'container',name:'api',spec:{image,port:8080,target:'eks',runtime:'node'}},{kind:'mobile',name:'mobile',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',channel:'staging',signingRef:'secret:mobile/signing'}}],
 altair:[{kind:'database',name:'database',spec:{engine:'postgres',plan:'dev',storageGiB:10}},{kind:'scheduled-job',name:'job',spec:{image,schedule:'0 2 * * *',timeZone:'Etc/UTC'}},{kind:'backup',name:'backup',spec:{resourceId:'00000000-0000-0000-0000-000000000000',retentionDays:7,encryptionRef:'secret:backups/key'}},{kind:'restore',name:'restore',spec:{resourceId:'00000000-0000-0000-0000-000000000000',backupId:'00000000-0000-0000-0000-000000000000',targetName:'restored'}},{kind:'resize',name:'resize',spec:{resourceId:'00000000-0000-0000-0000-000000000000',storageGiB:20}},{kind:'rotate',name:'rotate',spec:{resourceId:'00000000-0000-0000-0000-000000000000'}},{kind:'delete',name:'delete',spec:{resourceId:'00000000-0000-0000-0000-000000000000',retainDays:7}}]
};
export function RuntimeOperations({api,client,domain,environment}:{api:ReturnType<typeof consoleApi>;client:DeliveryClient;domain:RuntimeDomain;environment:string}){
 const [items,setItems]=useState<RuntimeOperation[]>([]),[role,setRole]=useState(''),[actor,setActor]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 const [summary,setSummary]=useState<Record<RuntimeStatus,number>>(),[filter,setFilter]=useState<'all'|RuntimeStatus>('all'),[detail,setDetail]=useState<RuntimeOperation>(),[lookup,setLookup]=useState(''),[kindFilter,setKindFilter]=useState('all');
 const [selectedOperation,setSelectedOperation]=useState(''),[detailError,setDetailError]=useState(''),[showHistory,setShowHistory]=useState(false);
 const [cursor,setCursor]=useState<string>(),[nextCursor,setNextCursor]=useState<string|null>(null),[previous,setPrevious]=useState<(string|undefined)[]>([]),[loading,setLoading]=useState(true);
 const [profile,setProfile]=useState<MobileProjectProfile>(),[service,setService]=useState<AltairServiceProfile>();
 const [plan,setPlan]=useState(()=>JSON.stringify(examples[domain][0],null,2)),[preview,setPreview]=useState(''),[history,setHistory]=useState<{id:string;events:RuntimeEvent[]}>(),[idem,setIdem]=useState(()=>crypto.randomUUID());
 useEffect(()=>{const controller=new AbortController();setLoading(true);setItems([]);setSummary(undefined);setNextCursor(null);setError('');Promise.all([client.operationsPage(domain,{...(filter==='all'?{}:{status:filter}),...(kindFilter==='all'?{}:{kind:kindFilter as RuntimeKind}),...(cursor?{cursor}:{})},controller.signal),api<{id:string;role:string}>('/session','GET',undefined,undefined,undefined,controller.signal)]).then(([data,session])=>{if(!controller.signal.aborted){setItems(data.operations);setNextCursor(data.nextCursor??null);setSummary(data.summary);setRole(session.role);setActor(session.id);}}).catch((cause:unknown)=>{if(!controller.signal.aborted)setError(message(cause));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[api,client,domain,version,filter,kindFilter,cursor]);
 async function request(previewOnly:boolean){setBusy(true);setError('');setPreview('');try{const parsed:unknown=JSON.parse(plan);if(previewOnly)setPreview(JSON.stringify(await client.preview(domain,parsed),null,2));else{await client.request(domain,parsed,idem);setIdem(crypto.randomUUID());refresh(v=>v+1);}}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 async function transition(item:RuntimeOperation,action:'approve'|'cancel'){setBusy(true);setError('');try{await client.transition(domain,item.id,action,item.revision);refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 async function reconcile(item:RuntimeOperation){setBusy(true);setError('');try{await client.reconcile(domain,item.id,item.revision);refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 useEffect(()=>{
  setDetail(undefined);setHistory(undefined);setDetailError('');
  if(!selectedOperation)return;
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  async function poll(){
   try{
    const operation=await client.operation(domain,selectedOperation,controller.signal);
    const events=await client.history(domain,selectedOperation,controller.signal);
    if(controller.signal.aborted)return;
    if(operation.id!==selectedOperation)throw Error('Unexpected operation response.');
    if(events.some(e=>e.revision>operation.revision)){
      timer=setTimeout(()=>void poll(),1000);return;
    }
    setDetail(operation);setHistory({id:operation.id,events});setDetailError('');
    if(['proposed','approved','running'].includes(operation.status))timer=setTimeout(()=>void poll(),5000);
   }catch(cause){if(!controller.signal.aborted){setDetail(undefined);setHistory(undefined);setDetailError(message(cause));}}
  }
  void poll();return()=>{controller.abort();if(timer!==undefined)clearTimeout(timer);};
 },[client,domain,selectedOperation,version]);
 function loadDetail(id:string){const next=id.trim();if(next===selectedOperation)refresh(v=>v+1);else setSelectedOperation(next);setShowHistory(false);}
 function loadHistory(id:string){loadDetail(id);setShowHistory(true);}
 return <section className="panel"><h3>{domain==='flow'?'Backend and mobile delivery':'Data and scheduled workload operations'}</h3>
 <p>Environment: <strong>{environment}</strong>. Durable proposals; execution depends on configured worker profiles. Approval does not mean execution.</p><FormError error={error}/>
 {domain==='flow'&&role&&<MobileProjectProfiles client={client} canCreate={['admin','editor'].includes(role)} selected={profile} onSelect={setProfile}/>}
 {domain==='altair'&&role&&<AltairServiceProfiles client={client} canCreate={['admin','editor'].includes(role)} selected={service} onSelect={setService}/>}
 {['admin','editor'].includes(role)&&<><DomainRequestForm key={domain+':'+(profile?.id??'adhoc')} domain={domain} environment={environment} profile={profile} service={service} disabled={busy} onPlan={prepared=>{setPlan(JSON.stringify(prepared,null,2));setPreview('');}}/><label>Example plan<select onChange={e=>{setPlan(JSON.stringify(examples[domain][Number(e.target.value)],null,2));setPreview('');}} defaultValue="0">{examples[domain].map((example,i)=><option key={i} value={i}>{String(example.kind)}</option>)}</select></label>
 <label>Operation plan<textarea rows={12} value={plan} onChange={e=>{setPlan(e.target.value);setPreview('');}}/></label>
 <Button type="button" disabled={busy} onClick={()=>void request(true)}>Validate and preview</Button>
 <Button type="button" disabled={busy} onClick={()=>void request(false)}>Request operation</Button></>}
 {preview&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview}</pre>}
 <Button type="button" disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh operations</Button>
 <ProviderObservationPanel client={client} domain={domain} version={version} onDetail={id=>{if(!busy)loadDetail(id);}}/>
 <DeliveryDashboardPanel client={client} domain={domain} version={version} onDetail={id=>{if(!busy)void loadDetail(id);}}/>
 {summary&&<section aria-label="Operation status totals"><h4>Operation status totals</h4><dl>{Object.entries(summary).map(([status,count])=><div key={status}><dt>{status}</dt><dd>{count}</dd></div>)}</dl></section>}
 <label>Filter by status<select value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setCursor(undefined);setPrevious([]);}}>{['all','proposed','approved','running','succeeded','failed','unknown','cancelled'].map(status=><option key={status} value={status}>{status}</option>)}</select></label>
 <label>Find operation by ID<input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="Operation UUID"/></label><Button type="button" disabled={busy||!lookup.trim()} onClick={()=>void loadDetail(lookup)}>Find operation</Button>
 <label>Operation type<select value={kindFilter} onChange={e=>{setKindFilter(e.target.value);setCursor(undefined);setPrevious([]);}}><option value="all">All</option>{examples[domain].map(example=><option key={String(example.kind)}>{String(example.kind)}</option>)}</select></label>
 <p>Operation journal inventory (100 per page). Filters apply across the full scoped journal, not just the current page. Totals are not live resource counts.</p>
 {loading&&<p role="status">Loading operations…</p>}{!loading&&!items.length&&!error&&<p>No matching operations.</p>}
 <table><caption>{domain==='flow'?'Application delivery operations':'Database and scheduled workload operations'}</caption><thead><tr><th scope="col">Resource</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><th scope="row">{item.plan.kind}: {item.plan.name}<p><code>{item.id}</code></p></th><td>{item.status} · revision {item.revision}</td><td><Button type="button" disabled={busy} onClick={()=>void loadDetail(item.id)}>View details</Button><Button type="button" disabled={busy} onClick={()=>void loadHistory(item.id)}>View history</Button>
 {['admin','operator'].includes(role)&&item.status==='proposed'&&item.requestedBy!==actor&&<Button type="button" disabled={busy} onClick={()=>void transition(item,'approve')}>Approve</Button>}
 {item.status==='unknown'&&item.requestedBy!==actor&&['admin','operator'].includes(role)&&<Button type="button" disabled={busy} onClick={()=>void reconcile(item)}>Reconcile provider outcome</Button>}
 {['admin','operator'].includes(role)&&['proposed','approved'].includes(item.status)&&<Button type="button" disabled={busy} onClick={()=>void transition(item,'cancel')}>Cancel</Button>}</td></tr>)}</tbody></table>
 <nav aria-label="Operation inventory pages"><Button type="button" disabled={busy||loading||!previous.length} onClick={()=>{setCursor(previous[previous.length-1]);setPrevious(v=>v.slice(0,-1));}}>Previous page</Button><span> Page {previous.length+1} </span><Button type="button" disabled={busy||loading||!nextCursor} onClick={()=>{if(nextCursor){setPrevious(v=>[...v,cursor]);setCursor(nextCursor);}}}>Next page</Button></nav>
 {selectedOperation&&<section aria-label="Operation detail controls"><FormError error={detailError}/>{!detail&&!detailError&&<p role="status">Loading operation details…</p>}<Button type="button" onClick={()=>refresh(v=>v+1)}>Refresh details</Button><Button type="button" onClick={()=>{setSelectedOperation('');setDetail(undefined);setHistory(undefined);setDetailError('');}}>Close details</Button></section>}
 {detail&&detail.id===selectedOperation&&<section aria-label="Operation details"><h4>{detail.plan.name} — {detail.status}</h4><p>Requested {new Date(detail.createdAt).toLocaleString()}</p><p>Last updated {new Date(detail.updatedAt).toLocaleString()}</p><p>Provider outcome: {detail.outcome??'not dispatched'}</p><p>Journal revision {detail.revision}. Active operations refresh every five seconds; provider telemetry and compiler output are separate.</p>{['admin','operator'].includes(role)&&detail.status==='proposed'&&detail.requestedBy!==actor&&<Button type="button" disabled={busy} onClick={()=>{if(window.confirm('Approve this exact operation revision?'))void transition(detail,'approve');}}>Approve inspected operation</Button>}{['admin','operator'].includes(role)&&['proposed','approved'].includes(detail.status)&&<Button type="button" disabled={busy} onClick={()=>{if(window.confirm('Cancel this exact operation revision?'))void transition(detail,'cancel');}}>Cancel inspected operation</Button>}{['admin','operator'].includes(role)&&detail.status==='unknown'&&detail.requestedBy!==actor&&<Button type="button" disabled={busy} onClick={()=>void reconcile(detail)}>Reconcile inspected operation</Button>}{detail.plan.kind==='mobile'&&<section aria-label="Mobile release configuration"><h5>Release configuration</h5><dl><dt>Release type</dt><dd>{String(detail.plan.spec.releaseKind??'native')}</dd><dt>Channel</dt><dd>{String(detail.plan.spec.channel??'Not specified')}</dd><dt>Requested rollout</dt><dd>{String(detail.plan.spec.rolloutPercent??0)}%</dd><dt>Runtime version</dt><dd>{String(detail.plan.spec.runtimeVersion??'Not applicable')}</dd></dl><p>Requested rollout is not evidence of active device distribution. Provider selection and rollout verification are separate.</p></section>}{detail.plan.kind==='mobile'&&detail.plan.spec.releaseKind==='ota'&&<OtaRolloutPanel key={detail.id} client={client} operation={detail} canSelect={['admin','operator'].includes(role)&&detail.requestedBy!==actor}/> }{domain==='altair'&&detail.plan.kind==='scheduled-job'&&<ScheduledWorkloadPanel key={detail.id+':'+detail.revision} operation={detail} environment={environment} canOperate={['admin','operator'].includes(role)} events={history?.id===detail.id?history.events:[]}/>}<OperationDiagnosticsPanel key={detail.id} client={client} domain={domain} operation={detail}/><Button type="button" onClick={()=>setShowHistory(v=>!v)}>{showHistory?'Hide operation history':'Show operation history'}</Button><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({kind:detail.plan.kind,name:detail.plan.name,spec:Object.fromEntries(Object.entries(detail.plan.spec).filter(([key])=>!/(secret|signing|encryption)/i.test(key)))},null,2)}</pre>{domain==='altair'&&detail.status==='succeeded'&&detail.plan.kind==='database'&&<DatabaseLifecyclePanel key={detail.id} client={client} database={detail} version={version} canPrepare={['admin','editor'].includes(role)} disabled={busy} onPrepare={prepared=>{setPlan(JSON.stringify(prepared,null,2));setPreview('');}}/>}{domain==='altair'&&detail.status==='succeeded'&&detail.plan.kind==='database'&&detail.plan.spec.engine==='postgres'&&<PostgresHealthPanel key={detail.id+':'+detail.revision} client={client} operationId={detail.id}/>}</section>}
 {showHistory&&history&&history.id===selectedOperation&&<section aria-label="Operation history"><h4>Operation history</h4><p><code>{history.id}</code></p><table><caption>Operation revision history</caption><thead><tr><th scope="col">Revision</th><th scope="col">Status</th><th scope="col">Actor</th><th scope="col">Time</th></tr></thead><tbody>{history.events.map(event=><tr key={event.revision}><td>{event.revision}</td><td>{event.status}</td><td>{event.actor}</td><td>{new Date(event.at).toLocaleString()}</td></tr>)}</tbody></table>{!history.events.length&&<p>No recorded events.</p>}<Button type="button" onClick={()=>setShowHistory(false)}>Close history</Button></section>}
 </section>;
}
