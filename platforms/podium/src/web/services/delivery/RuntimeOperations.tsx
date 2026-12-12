import { useEffect,useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { RuntimeDomain, RuntimeOperation, RuntimeStatus, RuntimeEvent } from '../../../shared/runtime-operations.js';
import type {DeliveryClient,MobileProjectProfile} from '@saplings/sdk/delivery';
import { type consoleApi,message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import {PostgresHealthPanel} from './PostgresHealthPanel.js';
import {DomainRequestForm} from './DomainRequestForm.js';
import {DeliveryDashboardPanel} from './DeliveryDashboardPanel.js';
import {MobileProjectProfiles} from './MobileProjectProfiles.js';
const image='registry.example.org/app@sha256:'+'a'.repeat(64);
const examples:Record<RuntimeDomain,Record<string,unknown>[]> = {
 flow:[{kind:'container',name:'api',spec:{image,port:8080,target:'eks',runtime:'node'}},{kind:'mobile',name:'mobile',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',channel:'staging',signingRef:'secret:mobile/signing'}}],
 altair:[{kind:'database',name:'database',spec:{engine:'postgres',plan:'dev',storageGiB:10}},{kind:'scheduled-job',name:'job',spec:{image,schedule:'0 2 * * *',timeZone:'Etc/UTC'}},{kind:'backup',name:'backup',spec:{resourceId:'00000000-0000-0000-0000-000000000000',retentionDays:7,encryptionRef:'secret:backups/key'}},{kind:'restore',name:'restore',spec:{resourceId:'00000000-0000-0000-0000-000000000000',backupId:'00000000-0000-0000-0000-000000000000',targetName:'restored'}},{kind:'resize',name:'resize',spec:{resourceId:'00000000-0000-0000-0000-000000000000',storageGiB:20}},{kind:'rotate',name:'rotate',spec:{resourceId:'00000000-0000-0000-0000-000000000000'}},{kind:'delete',name:'delete',spec:{resourceId:'00000000-0000-0000-0000-000000000000',retainDays:7}}]
};
export function RuntimeOperations({api,client,domain,environment}:{api:ReturnType<typeof consoleApi>;client:DeliveryClient;domain:RuntimeDomain;environment:string}){
 const [items,setItems]=useState<RuntimeOperation[]>([]),[role,setRole]=useState(''),[actor,setActor]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 const [summary,setSummary]=useState<Record<RuntimeStatus,number>>(),[filter,setFilter]=useState<'all'|RuntimeStatus>('all'),[detail,setDetail]=useState<RuntimeOperation>(),[lookup,setLookup]=useState(''),[kindFilter,setKindFilter]=useState('all');
 const [profile,setProfile]=useState<MobileProjectProfile>();
 const [plan,setPlan]=useState(()=>JSON.stringify(examples[domain][0],null,2)),[preview,setPreview]=useState(''),[history,setHistory]=useState<{id:string;events:RuntimeEvent[]}>(),[idem,setIdem]=useState(()=>crypto.randomUUID());
 useEffect(()=>{const controller=new AbortController();Promise.all([client.operations(domain,controller.signal),api<{id:string;role:string}>('/session','GET',undefined,undefined,undefined,controller.signal)]).then(([data,session])=>{if(!controller.signal.aborted){setItems(data.operations);setSummary(data.summary);setDetail(old=>old?data.operations.find(item=>item.id===old.id)??old:undefined);setRole(session.role);setActor(session.id);}}).catch((cause:unknown)=>{if(!controller.signal.aborted)setError(message(cause));});return()=>controller.abort();},[api,client,domain,version]);
 async function request(previewOnly:boolean){setBusy(true);setError('');setPreview('');try{const parsed:unknown=JSON.parse(plan);if(previewOnly)setPreview(JSON.stringify(await client.preview(domain,parsed),null,2));else{await client.request(domain,parsed,idem);setIdem(crypto.randomUUID());refresh(v=>v+1);}}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 async function transition(item:RuntimeOperation,action:'approve'|'cancel'){setBusy(true);setError('');try{await client.transition(domain,item.id,action,item.revision);refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 async function reconcile(item:RuntimeOperation){setBusy(true);setError('');try{await client.reconcile(domain,item.id,item.revision);refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 async function loadDetail(id:string){setBusy(true);setError('');setDetail(undefined);try{setDetail(await client.operation(domain,id.trim()));}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 async function loadHistory(id:string){setBusy(true);setError('');try{setHistory({id,events:await client.history(domain,id)});}catch(cause){setError(message(cause));}finally{setBusy(false);}}
 return <section className="panel"><h3>{domain==='flow'?'Backend and mobile delivery':'Data and scheduled workload operations'}</h3>
 <p>Environment: <strong>{environment}</strong>. Durable proposals; execution depends on configured worker profiles. Approval does not mean execution.</p><FormError error={error}/>
 {domain==='flow'&&role&&<MobileProjectProfiles client={client} canCreate={['admin','editor'].includes(role)} selected={profile} onSelect={setProfile}/>}
 {['admin','editor'].includes(role)&&<><DomainRequestForm key={domain+':'+(profile?.id??'adhoc')} domain={domain} profile={profile} disabled={busy} onPlan={prepared=>{setPlan(JSON.stringify(prepared,null,2));setPreview('');}}/><label>Example plan<select onChange={e=>{setPlan(JSON.stringify(examples[domain][Number(e.target.value)],null,2));setPreview('');}} defaultValue="0">{examples[domain].map((example,i)=><option key={i} value={i}>{String(example.kind)}</option>)}</select></label>
 <label>Operation plan<textarea rows={12} value={plan} onChange={e=>{setPlan(e.target.value);setPreview('');}}/></label>
 <Button type="button" disabled={busy} onClick={()=>void request(true)}>Validate and preview</Button>
 <Button type="button" disabled={busy} onClick={()=>void request(false)}>Request operation</Button></>}
 {preview&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview}</pre>}
 <Button type="button" disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh operations</Button>
 <DeliveryDashboardPanel client={client} domain={domain} version={version} onDetail={id=>{if(!busy)void loadDetail(id);}}/>
 {summary&&<section aria-label="Operation status totals"><h4>Operation status totals</h4><dl>{Object.entries(summary).map(([status,count])=><div key={status}><dt>{status}</dt><dd>{count}</dd></div>)}</dl></section>}
 <label>Filter by status<select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}>{['all','proposed','approved','running','succeeded','failed','unknown','cancelled'].map(status=><option key={status} value={status}>{status}</option>)}</select></label>
 <label>Find operation by ID<input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="Operation UUID"/></label><Button type="button" disabled={busy||!lookup.trim()} onClick={()=>void loadDetail(lookup)}>Find operation</Button>
 <label>Operation type<select value={kindFilter} onChange={e=>setKindFilter(e.target.value)}><option value="all">All</option>{examples[domain].map(example=><option key={String(example.kind)}>{String(example.kind)}</option>)}</select></label>
 <p>Recent inventory (up to 100 operations). Status totals cover the full scoped journal; they are not live resource counts.</p>
 <ul>{items.filter(item=>(filter==='all'||item.status===filter)&&(kindFilter==='all'||item.plan.kind===kindFilter)).map(item=><li key={item.id}><strong>{item.plan.kind}: {item.plan.name}</strong> · {item.status} · revision {item.revision}<p><code>{item.id}</code></p><Button type="button" disabled={busy} onClick={()=>void loadDetail(item.id)}>View details</Button><Button type="button" disabled={busy} onClick={()=>void loadHistory(item.id)}>View history</Button>
 {['admin','operator'].includes(role)&&item.status==='proposed'&&item.requestedBy!==actor&&<Button type="button" disabled={busy} onClick={()=>void transition(item,'approve')}>Approve</Button>}
 {item.status==='unknown'&&item.requestedBy!==actor&&['admin','operator'].includes(role)&&<Button type="button" disabled={busy} onClick={()=>void reconcile(item)}>Reconcile provider outcome</Button>}
 {['admin','operator'].includes(role)&&['proposed','approved'].includes(item.status)&&<Button type="button" disabled={busy} onClick={()=>void transition(item,'cancel')}>Cancel</Button>}</li>)}</ul>
 {detail&&<section aria-label="Operation details"><h4>{detail.plan.name} — {detail.status}</h4><p>Requested {new Date(detail.createdAt).toLocaleString()}</p><p>Last updated {new Date(detail.updatedAt).toLocaleString()}</p><p>Provider outcome: {detail.outcome??'not dispatched'}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({kind:detail.plan.kind,name:detail.plan.name,spec:Object.fromEntries(Object.entries(detail.plan.spec).filter(([key])=>!/(secret|signing|encryption)/i.test(key)))},null,2)}</pre>{domain==='altair'&&detail.status==='succeeded'&&detail.plan.kind==='database'&&detail.plan.spec.engine==='postgres'&&<PostgresHealthPanel key={detail.id+':'+detail.revision} client={client} operationId={detail.id}/>}<Button type="button" onClick={()=>setDetail(undefined)}>Close details</Button></section>}
 {history&&<section aria-label="Operation history"><h4>Operation history</h4><p><code>{history.id}</code></p><table><caption>Operation revision history</caption><thead><tr><th scope="col">Revision</th><th scope="col">Status</th><th scope="col">Actor</th><th scope="col">Time</th></tr></thead><tbody>{history.events.map(event=><tr key={event.revision}><td>{event.revision}</td><td>{event.status}</td><td>{event.actor}</td><td>{new Date(event.at).toLocaleString()}</td></tr>)}</tbody></table>{!history.events.length&&<p>No recorded events.</p>}<Button type="button" onClick={()=>setHistory(undefined)}>Close history</Button></section>}
 </section>;
}
