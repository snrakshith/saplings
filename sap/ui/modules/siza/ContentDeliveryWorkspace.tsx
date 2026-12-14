import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
import {permits} from '../../../shared/identity.ts';
export function ContentDeliveryWorkspace(){
 const {principal}=useSession(),{run,busy,error}=useApi(),[name,setName]=useState(''),[fail,setFail]=useState(0),[event,setEvent]=useState('content.published'),[id,setId]=useState(''),[result,setResult]=useState<unknown>(null);
 if(!principal||!permits(principal.role,'members'))return null;
 const base='/siza/features/cms/delivery';
 const call=async(path:string,body?:unknown)=>{setResult(await run(base+path,body));};
 return <Panel title="Editorial event delivery (mock provider)"><p>Publication events are captured transactionally. The local signed receiver exercises retries and replay without network delivery.</p><Field label="Subscription name"><input value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Publication event"><select value={event} onChange={e=>setEvent(e.target.value)}>{['content.published','content.unpublished','content.archived'].map(v=><option key={v}>{v}</option>)}</select></Field><Field label="Simulated failed attempts"><input type="number" min={0} max={8} value={fail} onChange={e=>setFail(Number(e.target.value))}/></Field><Button disabled={busy||!name} onClick={()=>void call('/hooks',{name,events:[event],failFirst:fail})}>Register mock subscription</Button><Button disabled={busy} onClick={()=>void call('/hooks')}>List subscriptions</Button><Button disabled={busy} onClick={()=>void call('/history')}>Delivery history</Button><Button disabled={busy} onClick={()=>void call('/tick',{})}>Process next delivery</Button><Field label="Subscription or dead delivery ID"><input value={id} onChange={e=>setId(e.target.value)}/></Field><Button disabled={busy||!id} onClick={()=>void call('/'+encodeURIComponent(id)+'/replay',{})}>Replay dead delivery</Button><Button disabled={busy||!id} onClick={()=>void call('/hooks/'+encodeURIComponent(id)+'/disable',{})}>Disable subscription</Button><Button disabled={busy} onClick={()=>void call('/prune',{})}>Prune old receipts</Button>{error&&<Notice error>{error}</Notice>}<Result value={result}/></Panel>;
}
