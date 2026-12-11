/// <reference types="vite/client" />
import DomainActions from './DomainActions';
import SupportWorkspace from './SupportWorkspace';
import {useDebounce} from '@saplings/uikit/hooks';
import React,{useEffect,useMemo,useState} from 'react';

import Governance, { groups as governanceGroups, type GovernanceGroup } from '../governance/src/App';
import config from './workspace-config.json';import './style.css';
type Row={id:string;name:string;status:string;data:Record<string,unknown>;createdAt?:string};
const api=import.meta.env.VITE_API_URL||(window.location.pathname.startsWith('/business-suite')?'/business-suite':'http://localhost:4000');
const title=(s:string)=>s.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const applications=config.apps as Record<string,Record<string,string[]>>;
const labels=config.labels as Record<string,string>;
const fields=config.fields as Record<string,string[]>;
function initialResource(){
  const [,root,app,cap,resource]=window.location.pathname.split('/');
  if(root==='business-suite'&&applications[app]?.[cap]?.includes(resource))return {app,cap,resource};
  return {app:'ReachOS',cap:'Marketing',resource:'campaigns'};
}
const statuses=['draft','published','active','pending','approved','completed','paused','cancelled','running','archived','new','qualified','disqualified','converted','qualification','discovery','proposal','negotiation','won','lost','rejected'];
type GovernanceSelection = {group: GovernanceGroup; module: string};
function initialGovernance(): GovernanceSelection | null {
  const [, root, section, service, module] = window.location.pathname.split('/');
  if(root!=='business-suite'||section!=='governance')return null;
  const group = service==='compliance'?'ComplianceOS':'ConsentOS';
  return {group,module:governanceGroups[group].includes(module)?module:governanceGroups[group][0]};
}
function updatePath(path:string){if(window.location.pathname.split('/')[1]==='business-suite')window.history.replaceState(null,'',path);}
export default function App(){
 const [governance,setGovernance]=useState<GovernanceSelection|null>(initialGovernance);
 function openGovernance(group:GovernanceGroup,module:string){setGovernance({group,module});updatePath('/business-suite/governance/'+(group==='ConsentOS'?'consent':'compliance')+'/'+module);}

 const [app,setApp]=useState(initialResource().app),[cap,setCap]=useState(initialResource().cap),[resource,setResource]=useState(initialResource().resource);
 const [token,setToken]=useState(sessionStorage.getItem('sapling_token')||'');
 const [catalog,setCatalog]=useState<Record<string,unknown>>({});
 const [actor,setActor]=useState<{role:string;grants:Record<string,string>}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();setCatalog({});setActor(null);
  if(token)Promise.all([fetch(api+'/api/v2/catalog',{headers:{Authorization:'Bearer '+token},signal:controller.signal}),fetch(api+'/api/me',{headers:{Authorization:'Bearer '+token},signal:controller.signal})])
  .then(async ([a,b])=>{if(!a.ok||!b.ok)throw Error('Workspace authorization failed');return Promise.all([a.json(),b.json()]);})
  .then(([catalog,actor])=>{if(!controller.signal.aborted){setCatalog(catalog);setActor(actor);}})
  .catch(()=>{if(!controller.signal.aborted){setCatalog({});setActor(null);}});
  return ()=>controller.abort();
 },[token]);
 const [records,setRecords]=useState<Row[]>([]),[selected,setSelected]=useState<Row|null>(null),[name,setName]=useState(''),[status,setStatus]=useState('draft'),[data,setData]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[filter,setFilter]=useState('');
 const resourceFields=fields[resource]||['ownerId','description','effectiveDate','referenceId'];
 const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
 const query=useDebounce(filter,250);
 async function load(signal?:AbortSignal){if(!token||governance){setRecords([]);return;}try{const r=await fetch(`${api}/api/v2/${resource}${query.trim()?'/search?q='+encodeURIComponent(query.trim()):''}`,{headers,signal});if(!r.ok)throw Error(`Request failed: ${r.status}`);const rows=await r.json();if(!signal?.aborted){setRecords(rows);setError('')}}catch(e){if(!signal?.aborted)setError(String(e))}}
 useEffect(()=>{const controller=new AbortController();setSelected(null);setName('');setData({});setRecords([]);void load(controller.signal);return ()=>controller.abort()},[resource,token,governance,query]);
 function navigate(a:string,c:string,r:string){setGovernance(null);updatePath('/business-suite/'+a+'/'+c+'/'+r);setApp(a);setCap(c);setResource(r);setFilter('')}
 function edit(row:Row){setSelected(row);setName(row.name);setStatus(row.status);setData(Object.fromEntries(Object.entries(row.data||{}).filter(([k])=>resourceFields.includes(k)).map(([k,v])=>[k,String(v??'')])))}
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{const r=await fetch(`${api}/api/v2/${resource}${selected?'/'+selected.id:''}`,{method:selected?'PATCH':'POST',headers,body:JSON.stringify({name,status,...(selected&&resourceFields.every(k=>String(selected.data?.[k]??'')===String(data[k]??''))?{}:{data:Object.fromEntries(Object.entries(data).filter(([,v])=>v!==''))})})});if(!r.ok)throw Error(JSON.stringify(await r.json()));setSelected(null);setName('');setData({});await load()}catch(e){setError(String(e))}finally{setBusy(false)}}
 async function exportRecords(){try{const response=await fetch(api+'/api/v2/'+resource+'/export',{headers});if(!response.ok)throw Error('Export denied or unavailable');const url=URL.createObjectURL(await response.blob());const anchor=document.createElement('a');anchor.href=url;anchor.download=resource+'.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(String(e));}}
 const visible=records;
 return <div className="shell"><aside className="sidebar"><div className="brand"><span className="brandmark">✳</span><div><strong>Sapling</strong><small>Business Suite</small></div></div><div className="navtitle">APPLICATIONS</div>{Object.entries(applications).filter(([,cs])=>Object.values(cs).flat().some(r=>Object.hasOwn(catalog,r))).map(([a,cs])=><div key={a}><button className={'appnav '+(!governance&&app===a?'active':'')} onClick={()=>{const [c,rs]=Object.entries(cs).find(([,rs])=>rs.some(r=>Object.hasOwn(catalog,r)))!;navigate(a,c,rs.find(r=>Object.hasOwn(catalog,r))!)}}>{labels[a]}<span>{Object.values(cs).flat().length}</span></button>{!governance&&app===a&&Object.entries(cs).filter(([,rs])=>rs.some(r=>Object.hasOwn(catalog,r))).map(([c,rs])=><div className="navgroup" key={c}><div className="navcaption">{c==='Marketing'?'ReachOS':c}</div>{rs.filter(r=>Object.hasOwn(catalog,r)).map(r=><button key={c+':'+r} className={'resource '+(resource===r?'selected':'')} onClick={()=>navigate(a,c,r)}>{title(r)}</button>)}</div>)}</div>)}<div className="navtitle">GOVERNANCE · LOCAL DEV</div>{(Object.keys(governanceGroups) as GovernanceGroup[]).map(group=><div key={group}><button className={'appnav '+(governance?.group===group?'active':'')} onClick={()=>openGovernance(group,governanceGroups[group][0])}>{group}<span>{governanceGroups[group].length}</span></button>{governance?.group===group&&<div className="navgroup">{governanceGroups[group].map(module=><button key={module} className={'resource '+(governance.module===module?'selected':'')} onClick={()=>openGovernance(group,module)}>{title(module.replaceAll('-',' '))}</button>)}</div>}</div>)}</aside>{governance?<div className="main"><Governance key={governance.group+':'+governance.module} selection={governance}/></div>:<main className="main"><div className="topbar"><span>Workspace / {labels[app]} / {cap}</span><span className="pill">22 capabilities · 10 areas</span></div><div className="content"><div className="crumb">{app} <span>›</span> {cap} <span>›</span> {title(resource)}</div><div className="headline"><div><h1>{title(resource)}</h1><p>{cap} workspace — tenant-isolated records, state and ownership</p></div><span className="metric">{records.length} records</span>{actor&&(actor.role==="admin"||["read","write"].includes(actor.grants.export))&&Object.hasOwn(catalog,resource)&&<button onClick={()=>void exportRecords()}>Export JSON</button>}</div><div className="auth"><label>Identity provider JWT</label><input type="password" placeholder="Bearer token issued for this organization" value={token} onChange={e=>{setToken(e.target.value);sessionStorage.setItem('sapling_token',e.target.value)}}/><span>Do not use production credentials in a local demo.</span></div>{error&&<div className="error" role="alert">{error}</div>}{resource==='tickets'?<SupportWorkspace key={token} api={api} token={token}/>:<div className="panels"><section className="panel listpanel"><div className="panelhead"><div><h2>{title(resource)} register</h2><p>Review, filter and open existing {title(resource).toLowerCase()}.</p></div><input className="search" placeholder="Search records" value={filter} onChange={e=>setFilter(e.target.value)}/></div><div className="tablewrap"><table><thead><tr><th>Name</th><th>Status</th><th>Created</th><th>Action</th></tr></thead><tbody>{visible.map(r=><tr key={r.id}><td><strong>{r.name}</strong><small>{r.id.slice(0,8)}</small></td><td><span className={'status '+r.status}>{r.status}</span></td><td>{r.createdAt?new Date(r.createdAt).toLocaleDateString():'—'}</td><td><button className="link" onClick={()=>edit(r)}>Open →</button></td></tr>)}{!visible.length&&<tr><td colSpan={4} className="empty">No records yet. Create your first {title(resource).toLowerCase()} using the form.</td></tr>}</tbody></table></div></section><section className="panel editor"><div className="panelhead"><div><h2>{selected?'Edit':'Create'} {title(resource).replace(/s$/,'')}</h2><p>{selected?'Update an existing record':'Capture the business details below'}</p></div>{selected&&<button className="link" onClick={()=>{setSelected(null);setName('');setData({})}}>Cancel</button>}</div><form onSubmit={save}><label>Record name <input required maxLength={256} value={name} onChange={e=>setName(e.target.value)} placeholder={'New '+title(resource).replace(/s$/,'')}/></label><label>Lifecycle status<select value={status} onChange={e=>setStatus(e.target.value)}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>{resourceFields.map(f=><label key={f}>{title(f)}<input value={data[f]||''} onChange={e=>setData({...data,[f]:e.target.value})} placeholder={title(f)}/></label>)}<button disabled={!actor||!Object.hasOwn(catalog,resource)||busy||actor.role==='viewer'} className="primary">{busy?'Saving…':selected?'Save changes':'Create record'}</button></form></section></div>}{actor&&Object.hasOwn(catalog,resource)&&<DomainActions key={resource+':'+(selected?.id??'')} api={api} token={token} resource={resource} row={selected} refresh={load}/>}<div className="footnote">Dedicated capability navigation and forms. Advanced domain transactions (payroll, payment settlement, orchestration) require the specialized service implementations documented in GAPS_IMPROVEMENTS.</div></div></main>}</div>
}
