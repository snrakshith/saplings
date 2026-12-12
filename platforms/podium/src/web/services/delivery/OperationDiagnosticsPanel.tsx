import {useEffect,useState} from 'react';
import {Button} from '@saplings/murphi-ui';
import type {DeliveryClient,RuntimeDomain,RuntimeOperation,DeliveryOperationDiagnostics} from '@saplings/sdk/delivery';
import {message} from '../../api.js';
import {FormError} from '../../forms/FormError.js';
export function OperationDiagnosticsPanel({client,domain,operation}:{client:DeliveryClient;domain:RuntimeDomain;operation:RuntimeOperation}){
 const [filter,setFilter]=useState('');
 const [open,setOpen]=useState(false),[data,setData]=useState<DeliveryOperationDiagnostics>(),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{
  setData(undefined);setError('');if(!open)return;
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  async function poll(){try{
   const view=await client.diagnostics(domain,operation.id,controller.signal);
   if(controller.signal.aborted)return;setData(view);
   if(operation.status==='running')timer=setTimeout(()=>void poll(),5000);
  }catch(e){if(!controller.signal.aborted){setData(undefined);setError(message(e));}}}
  void poll();return()=>{controller.abort();if(timer!==undefined)clearTimeout(timer);};
 },[client,domain,operation.id,operation.status,operation.revision,open,version]);
 const visible=data?.events.filter(event=>event.code.toLowerCase().includes(filter.trim().toLowerCase()))??[];
 return <section aria-label="Runtime diagnostics"><h5>Provider diagnostics</h5><Button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide runtime diagnostics':'Show runtime diagnostics'}</Button>
 {open&&<><Button type="button" onClick={()=>setVersion(v=>v+1)}>Refresh diagnostics</Button><p>Structured provider events only. Raw compiler output, secrets and provider payloads are not exposed.</p><FormError error={error}/>
 {!data&&!error&&<p role="status">Loading diagnostics…</p>}{data?.state==='unavailable'&&<p>Diagnostics are not configured or execution has not started.</p>}{data?.state==='unknown'&&<p>Current diagnostic evidence is unknown.</p>}
 {data?.state==='available'&&<><p>{data.mode==='fixture'?'Development fixture — synthetic diagnostics.':'Provider-observed diagnostic codes.'} {data.observedAt!==null&&new Date(data.observedAt).toLocaleString()}</p><label>Filter diagnostic codes <input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>{' '}<Button type="button" onClick={()=>setFilter('')}>Clear diagnostic filter</Button><p role="status">Showing {visible.length} of {data.events.length} diagnostic events.</p><table><caption>Provider diagnostic events (up to 200)</caption><thead><tr><th scope="col">Sequence</th><th scope="col">Time</th><th scope="col">Code</th></tr></thead><tbody>{visible.map(e=><tr key={e.sequence}><td>{e.sequence}</td><td>{new Date(e.at).toLocaleString()}</td><td>{e.code}</td></tr>)}</tbody></table>{!data.events.length?<p>No diagnostic events reported.</p>:!visible.length?<p>No diagnostic events match the filter.</p>:null}</>}
 </>}
 </section>;
}
