import {useEffect,useState} from 'react';
import {BarChart} from '@saplings/charts';
import {operationVolume} from './operation-volume.js';
import type {DeliveryClient,DeliveryDashboard,RuntimeDomain} from '@saplings/sdk/delivery';
import {message} from '../../api.js';
import {FormError} from '../../forms/FormError.js';
export function DeliveryDashboardPanel({client,domain,version,onDetail}:{client:DeliveryClient;domain:RuntimeDomain;version:number;onDetail(id:string):void}){
 const [data,setData]=useState<DeliveryDashboard>(),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();setData(undefined);setError('');client.dashboard(domain,controller.signal).then(result=>{if(!controller.signal.aborted)setData(result);}).catch(cause=>{if(!controller.signal.aborted)setError(message(cause));});return()=>controller.abort();},[client,domain,version]);
 return <section aria-label="Delivery overview"><h4>{domain==='flow'?'Delivery overview':'Data service overview'}</h4>
 <p>Counts reflect the operation journal, not active provider resources, health or billed usage.</p>
 <FormError error={error}/>{!data&&!error&&<p role="status">Loading overview…</p>}
 {data&&<><section aria-label="Operation volume by status"><h5>Operation volume by status</h5><p>Journal totals across operation types, not provider utilization or cost.</p><BarChart title="Operations by status" data={operationVolume(data.counts)}/></section><section aria-label="Operational attention"><h5>Operational attention</h5><p>Recorded unknown outcomes require reconciliation; failed operations require review. These are not external alert deliveries.</p><dl>{operationVolume(data.counts).filter(row=>row.label==='unknown'||row.label==='failed').map(row=><div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl></section><table><caption>Operations by type and status</caption><thead><tr><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Count</th></tr></thead><tbody>{data.counts.map(row=><tr key={row.kind+':'+row.status}><td>{row.kind}</td><td>{row.status}</td><td>{row.count}</td></tr>)}</tbody></table>{!data.counts.length&&<p>No operations yet.</p>}
 <details><summary>Recent activity (up to {data.activityLimit} events)</summary><table><thead><tr><th scope="col">Operation</th><th scope="col">Status</th><th scope="col">Actor</th><th scope="col">Time</th></tr></thead><tbody>{data.activity.map(row=><tr key={row.operationId+':'+row.revision}><td><button type="button" onClick={()=>onDetail(row.operationId)}>{row.kind}: {row.name}</button> · r{row.revision}</td><td>{row.status}</td><td>{row.actor}</td><td>{new Date(row.at).toLocaleString()}</td></tr>)}</tbody></table>{!data.activity.length&&<p>No recorded activity.</p>}</details></>}
 </section>;
}
