import {useState} from 'react';
type Delivery={id:string;event:string;attempts:number;availableAt:string;deliveredAt?:string|null;deadAt?:string|null};
export default function WebhookDeliveryPanel({call}:{call:(path:string,method?:string,body?:unknown)=>Promise<any>}){
 const [items,setItems]=useState<Delivery[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function run(fn:()=>Promise<unknown>){setBusy(true);setError('');try{await fn();setItems(await call('/api/webhooks/deliveries'));}catch(e){setError(String(e));}finally{setBusy(false);}}
 return <section><h3>Webhook deliveries</h3><button disabled={busy} onClick={()=>void run(async()=>{})}>Refresh deliveries</button>{error&&<p role="alert">{error}</p>}<table><thead><tr><th>Event</th><th>Attempts</th><th>Status</th><th>Action</th></tr></thead><tbody>{items.map(d=><tr key={d.id}><td>{d.event}</td><td>{d.attempts}</td><td>{d.deliveredAt?'Delivered':d.deadAt?'Failed':'Queued'}</td><td>{d.deadAt&&!d.deliveredAt&&<button disabled={busy} onClick={()=>void run(()=>call('/api/webhooks/deliveries/'+d.id+'/replay','POST'))}>Replay</button>}</td></tr>)}</tbody></table></section>;
}
