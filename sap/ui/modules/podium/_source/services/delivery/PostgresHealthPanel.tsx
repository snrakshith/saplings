import {useEffect,useState} from 'react';
import {Button} from '@saplings/murphi-ui';
import type {DeliveryClient,PostgresHealthView} from '@saplings/sdk/delivery';
export function PostgresHealthPanel({client,operationId}:{client:DeliveryClient;operationId:string}){
 const [request,setRequest]=useState(0),[view,setView]=useState<PostgresHealthView>(),[loading,setLoading]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{
  if(!request)return;
  const controller=new AbortController();
  setLoading(true);setError(false);setView(undefined);
  client.postgresHealth(operationId,controller.signal).then(result=>{if(!controller.signal.aborted)setView(result);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return ()=>controller.abort();
 },[client,operationId,request]);
 const display=(value:number|boolean|null)=>value===null?'Not observed':typeof value==='boolean'?(value?'Yes':'No'):String(value);
 return <section aria-label="PostgreSQL replication health"><h4>PostgreSQL replication health</h4>
 <Button type="button" disabled={loading} onClick={()=>setRequest(n=>n+1)}>Check health</Button>
 {loading&&<p role="status">Observing database health…</p>}
 {error&&<p role="alert">Health observation failed. No provider readiness is inferred.</p>}
 {view&&<><p role="status">Status: {view.state}{view.observedAt!==null?' · '+new Date(view.observedAt).toLocaleString():''}</p>
 <dl><dt>Instances</dt><dd>{display(view.readyInstances)} / {display(view.instances)}</dd><dt>Replicas</dt><dd>{display(view.replicas)}</dd><dt>Streaming replicas</dt><dd>{display(view.streamingReplicas)}</dd><dt>Maximum replay lag (bytes)</dt><dd>{display(view.maxReplayLagBytes)}</dd><dt>TLS</dt><dd>{display(view.tls)}</dd><dt>Writable primary</dt><dd>{display(view.writable)}</dd></dl></>}
 </section>;
}
