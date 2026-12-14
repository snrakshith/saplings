import { useEffect,useState } from 'react';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { permits } from '../../../shared/identity.ts';
import { Button, Field, Notice, Panel } from '../../components/primitives.tsx';
interface Job {id:string;kind:string;feature:string;targetId:string;state:string;dueAt:string}
interface NoticeRow {id:string;message:string;createdAt:string;readAt?:string}
export function ScheduleWorkspace(){
 const {principal,token}=useSession();const {run,busy,error}=useApi();
 const [jobs,setJobs]=useState<Job[]>([]),[notices,setNotices]=useState<NoticeRow[]>([]),[businessNotices,setBusinessNotices]=useState<NoticeRow[]>([]),[dead,setDead]=useState<Array<{id:string;resource:string;eventType:string;attempts:number}>>([]);
 useEffect(()=>{setJobs([]);setNotices([]);setBusinessNotices([]);setDead([]);},[token]);
 const [feature,setFeature]=useState('content-studio'),[targetId,setTarget]=useState(''),[revision,setRevision]=useState('1'),[due,setDue]=useState('');
 const [message,setMessage]=useState('');
 const writable=principal&&permits(principal.role,'write');
 async function loadJobs(){const result=await run<{items:Job[]}>('/siza/scheduler/jobs');if(result)setJobs(result.items);}
 async function loadInbox(){const result=await run<{items:NoticeRow[]}>('/siza/scheduler/inbox');if(result)setNotices(result.items);}
 return <Panel title="Scheduled publishing and task reminders">
 <p>Schedule a specific record revision. Modified records are not silently published; reminders are delivered to the assigned member's SAP inbox.</p>
 {writable&&<form onSubmit={async e=>{e.preventDefault();setMessage('');const date=new Date(due);if(!Number.isFinite(date.valueOf())){setMessage('Choose a valid due date.');return;}if(await run('/siza/scheduler/jobs',{kind:feature==='task-master'?'remind':'publish',feature,targetId,revision:Number(revision),dueAt:date.toISOString()}))await loadJobs();}}>
 <Field label="Scheduled feature"><select value={feature} onChange={e=>setFeature(e.target.value)}>{['content-studio','cms','web-builder','task-master'].map(x=><option key={x}>{x}</option>)}</select></Field>
 <Field label="Record ID"><input required value={targetId} onChange={e=>setTarget(e.target.value)}/></Field><Field label="Record revision"><input type="number" min={1} required value={revision} onChange={e=>setRevision(e.target.value)}/></Field><Field label="Run at (local time)"><input type="datetime-local" required value={due} onChange={e=>setDue(e.target.value)}/></Field><Button disabled={busy}>Schedule</Button><Button type="button" disabled={busy} onClick={loadJobs}>List scheduled jobs</Button>
 </form>}
 {jobs.map(job=><article className="module-card" key={job.id}><strong>{job.kind} · {job.feature}</strong><span>{job.targetId} · {new Date(job.dueAt).toLocaleString()} · {job.state}</span>{job.state==='pending'&&<Button disabled={busy} onClick={async()=>{if(await run('/siza/scheduler/jobs/'+job.id+'/cancel',{}))await loadJobs();}}>Cancel</Button>}</article>)}
 <Button disabled={!token||busy} onClick={loadInbox}>Refresh my inbox</Button>{notices.map(n=><article className="module-card" key={n.id}><strong>{n.message}</strong><span>{n.readAt?'Read':'Unread'}</span>{!n.readAt&&<Button disabled={busy} onClick={async()=>{if(await run('/siza/scheduler/inbox/'+n.id+'/read',{}))await loadInbox();}}>Mark read</Button>}</article>)}
 <h3>Business event inbox</h3><Button disabled={!token||busy} onClick={async()=>{const r=await run<{items:NoticeRow[]}>('/siza/scheduler/business-inbox');if(r)setBusinessNotices(r.items);}}>Refresh business inbox</Button>
 {businessNotices.map(n=><article className="module-card" key={n.id}><strong>{n.message}</strong><span>{n.readAt?'Read':'Unread'}</span>{!n.readAt&&<Button disabled={busy} onClick={async()=>{if(await run('/siza/scheduler/business-inbox/'+n.id+'/read',{}))setBusinessNotices(old=>old.map(x=>x.id===n.id?{...x,readAt:new Date().toISOString()}:x));}}>Mark business event read</Button>}</article>)}
 {principal&&permits(principal.role,'members')&&<><h3>Failed business events</h3><Button disabled={busy} onClick={async()=>{const r=await run<{items:typeof dead}>('/siza/scheduler/business-events/dead');if(r)setDead(r.items);}}>Load failed business events</Button>{dead.map(row=><article className="module-card" key={row.id}><strong>{row.resource} · {row.eventType}</strong><span>{row.attempts} attempts</span><Button disabled={busy} onClick={async()=>{if(await run('/siza/scheduler/business-events/'+row.id+'/replay',{}))setDead(old=>old.filter(x=>x.id!==row.id));}}>Replay failed business event</Button></article>)}</>}
 {(error||message)&&<Notice error>{error||message}</Notice>}
 </Panel>;
}
