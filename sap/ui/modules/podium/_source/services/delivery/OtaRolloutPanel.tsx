import {useEffect,useState} from 'react';
import {Button} from '@saplings/murphi-ui';
import type {DeliveryClient,OtaRolloutView,RuntimeOperation} from '@saplings/sdk/delivery';
import {FormError} from '../../forms/FormError.js';
import {message} from '../../api.js';
export function OtaRolloutPanel({client,operation,canSelect}:{client:DeliveryClient;operation:RuntimeOperation;canSelect:boolean}){
 const [view,setView]=useState<OtaRolloutView>(),[error,setError]=useState(''),[percent,setPercent]=useState(Number(operation.plan.spec.rolloutPercent??0)),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 useEffect(()=>{const c=new AbortController();setView(undefined);setError('');client.otaRollout(operation.id,c.signal).then(value=>{if(!c.signal.aborted)setView(value);}).catch(e=>{if(!c.signal.aborted)setError(message(e));});return()=>c.abort();},[client,operation.id,operation.revision,version]);
 async function select(){if(!view||!canSelect||busy||!view.published)return;setBusy(true);setError('');try{setView(await client.selectOtaRollout(operation.id,view.selection?.revision??0,percent));}catch(e){setError(message(e));}finally{setBusy(false);}}
 return <section aria-label="OTA rollout controls"><h5>OTA rollout controls</h5><FormError error={error}/><Button type="button" disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh rollout</Button>
 {!view&&!error&&<p role="status">Loading rollout…</p>}
 {view?.state==='unavailable'&&<p>OTA rollout host is not configured.</p>}
 {view?.state==='available'&&<><p>Development fixture — no real device distribution.</p><p>{view.published?'Signed publication recorded':'No signed publication recorded'}</p>
 {view.selection?<dl><dt>Selected release</dt><dd>{view.selection.operationId}</dd><dt>Fallback release</dt><dd>{view.selection.baselineId??'None'}</dd><dt>Selected rollout</dt><dd>{view.selection.percent}%</dd><dt>Selection revision</dt><dd>{view.selection.revision}</dd></dl>:<p>No release selected.</p>}
 {canSelect&&view.published&&operation.status==='succeeded'&&<><label>Selection percentage<input type="number" min={0} max={100} step={1} value={percent} onChange={e=>setPercent(Number(e.target.value))}/></label><Button type="button" disabled={busy||!Number.isInteger(percent)||percent<0||percent>100} onClick={()=>{if(window.confirm('Select this signed release at the specified percentage?'))void select();}}>Apply rollout selection</Button><p>To roll back, open a previously published release and select it at 100%. A zero-percent selection pauses the candidate.</p></>}
 </>}</section>;
}
