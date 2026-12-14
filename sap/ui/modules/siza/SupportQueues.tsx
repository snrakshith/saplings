import {useState} from 'react';
import {SupportSlaSettings} from './SupportSlaSettings.tsx';
import {useApi} from '../../app/api.ts';
import {Button,Field,Notice} from '../../components/primitives.tsx';
interface Queue {id:string;name:string;memberIds:string[];revision:number}
interface Route {priority:string;queueId:string}
export function SupportQueues({admin}:{admin:boolean}){
 const {run,busy,error}=useApi();
 const [items,setItems]=useState<Queue[]>([]),[routes,setRoutes]=useState<Route[]>([]),[name,setName]=useState(''),[members,setMembers]=useState(''),[editing,setEditing]=useState<Queue|null>(null),[priority,setPriority]=useState('normal'),[queueId,setQueueId]=useState('');
 async function load(){const r=await run<{items:Queue[];routes:Route[]}>('/siza/support/queues');if(r){setItems(r.items);setRoutes(r.routes);}}
 async function save(){if(await run('/siza/support/queues',{name,memberIds:members.split(',').map(x=>x.trim()).filter(Boolean),...(editing?{id:editing.id,revision:editing.revision}:{})})){setEditing(null);setName('');setMembers('');await load();}}
 return <section aria-label="Support queues"><h3>Support queues</h3><Button disabled={busy} onClick={()=>void load()}>Load support queues</Button>
 {items.map(q=><div key={q.id}><strong>{q.name}</strong> · {q.id} · {q.memberIds.length} members {admin&&<Button disabled={busy} onClick={()=>{setEditing(q);setName(q.name);setMembers(q.memberIds.join(', '));}}>Edit queue</Button>}</div>)}
 {admin&&<><Field label="Queue name"><input value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Queue member IDs (comma-separated)"><input value={members} onChange={e=>setMembers(e.target.value)}/></Field><Button disabled={busy||!name.trim()} onClick={()=>void save()}>{editing?'Save queue':'Create queue'}</Button>{editing&&<Button onClick={()=>{setEditing(null);setName('');setMembers('');}}>Cancel edit</Button>}
 <h4>Priority routing for new tickets</h4>{routes.map(r=><p key={r.priority}>{r.priority}: {items.find(q=>q.id===r.queueId)?.name??r.queueId}</p>)}
 <Field label="Routing priority"><select value={priority} onChange={e=>setPriority(e.target.value)}>{['low','normal','high','urgent'].map(p=><option key={p}>{p}</option>)}</select></Field>
 <Field label="Routing queue"><select value={queueId} onChange={e=>setQueueId(e.target.value)}><option value="">No automatic route</option>{items.map(q=><option key={q.id} value={q.id}>{q.name}</option>)}</select></Field>
 <Button disabled={busy} onClick={async()=>{if(await run('/siza/support/routing/'+priority,{queueId:queueId||null}))await load();}}>Save routing rule</Button></>}
 {admin&&<SupportSlaSettings/>}{error&&<Notice error>{error}</Notice>}</section>;
}
