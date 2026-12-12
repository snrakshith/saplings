import {useEffect,useState} from 'react';
import {Button} from '@saplings/murphi-ui';
import {BarChart} from '@saplings/charts';
import type {DeliveryClient,DeliveryObservation,RuntimeDomain} from '@saplings/sdk/delivery';
import {message} from '../../api.js';
import {FormError} from '../../forms/FormError.js';
import {selectObservedResources,observedMetricValues,observationCounts,resourceStates,type ResourceState,type ObservedMetric} from './observation-view.js';
export function ProviderObservationPanel({client,domain,version,onDetail}:{client:DeliveryClient;domain:RuntimeDomain;version:number;onDetail(id:string):void}){
 const [metric,setMetric]=useState<ObservedMetric>('cpuPercent');
 const [query,setQuery]=useState(''),[state,setState]=useState<ResourceState|'all'>('all');
 const [historyResource,setHistoryResource]=useState('');
 const [data,setData]=useState<DeliveryObservation>(),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(undefined);setError('');
 client.observations(domain,controller.signal).then(v=>{if(!controller.signal.aborted)setData(v);}).catch(e=>{if(!controller.signal.aborted)setError(message(e));});return()=>controller.abort();},[client,domain,version,refresh]);
 useEffect(()=>{if(!data||data.state!=='available'||data.observedAt===null)return;const timer=setTimeout(()=>setRefresh(v=>v+1),Math.max(1,60000-(Date.now()-data.observedAt)));return()=>clearTimeout(timer);},[data]);
 const metricLabels={cpuPercent:'CPU utilization (%)',memoryMiB:'Memory usage (MiB)',storageGiB:'Storage usage (GiB)'};
 const resources=data?.resources??[];
 const visible=selectObservedResources(resources,query,state),values=observedMetricValues(visible,metric);
 const counts=observationCounts(resources);
 const historyRows=visible.find(r=>r.operationId===historyResource)?.usageHistory??[];
 const historyValues=historyRows.flatMap(row=>row[metric]===null?[]:[{label:new Date(row.at).toISOString().slice(0,16).replace('T',' ')+' UTC',value:row[metric]!}]);
 return <section aria-label="Provider resource inventory"><h4>{domain==='flow'?'Application provider inventory':'Database provider inventory'}</h4><Button type="button" onClick={()=>setRefresh(v=>v+1)}>Refresh provider observations</Button><FormError error={error}/>
 {!data&&!error&&<p role="status">Loading provider observations…</p>}{data?.state==='unavailable'&&<p>Provider observation is not configured. Journal operations remain available below.</p>}{data?.state==='unknown'&&<p role="status">Current provider evidence is unavailable or invalid. No healthy state is inferred.</p>}
 {data?.state==='available'&&<><p>{data.mode==='fixture'?'Development fixture — synthetic observations, not real resources.':'Authorized provider snapshot.'} Observed {data.observedAt===null?'unknown':new Date(data.observedAt).toLocaleString()}.</p>
 <p>Snapshot state totals: {counts.map(c=>c.state+': '+c.count).join(' · ')}</p>
 <div><label>Search observed resources <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, kind or operation ID"/></label>{' '}<label>Resource state <select value={state} onChange={e=>setState(e.target.value as ResourceState|'all')}><option value="all">All states</option>{resourceStates.map(s=><option key={s} value={s}>{s}</option>)}</select></label>{' '}<Button type="button" onClick={()=>{setQuery('');setState('all');}}>Clear inventory filters</Button></div>
 <p role="status">Showing {visible.length} of {resources.length} observed resources.</p>
 <table><caption>Observed resources (filtered snapshot, up to 100)</caption><thead><tr><th scope="col">Resource</th><th scope="col">State</th><th scope="col">CPU (%)</th><th scope="col">Memory (MiB)</th><th scope="col">Storage (GiB)</th></tr></thead><tbody>{visible.map(r=><tr key={r.operationId}><th scope="row"><button type="button" onClick={()=>onDetail(r.operationId)}>{r.name} · {r.kind}</button></th><td>{r.state}</td><td>{r.cpuPercent??'Not reported'}</td><td>{r.memoryMiB??'Not reported'}</td><td>{r.storageGiB??'Not reported'}</td></tr>)}</tbody></table>
 {!resources.length?<p>No resources reported in this snapshot.</p>:!visible.length?<p>No resources match the current filters.</p>:null}
 <p>Chart and table use the same inventory filters. Missing metrics are not treated as zero.</p><label>Observed metric<select value={metric} onChange={e=>setMetric(e.target.value as typeof metric)}>{Object.entries(metricLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 {!!values.length?<BarChart title={'Observed '+metricLabels[metric]} data={values}/>:<p>No values reported for this metric in the filtered inventory.</p>}
 <section aria-label="Historical provider usage"><h5>Historical provider usage (last 24 hours)</h5><p>Up to 24 provider-reported samples per resource. Missing samples are not estimated; chart uses the selected metric above.</p><label>Usage history resource <select value={visible.some(r=>r.operationId===historyResource)?historyResource:''} onChange={e=>setHistoryResource(e.target.value)}><option value="">Select resource</option>{visible.map(r=><option key={r.operationId} value={r.operationId}>{r.name} ({r.operationId.slice(0,8)})</option>)}</select></label>{historyValues.length?<BarChart title={'Historical '+metricLabels[metric]} data={historyValues}/>:<p>No historical values reported for the selected resource and metric.</p>}{!!historyRows.length&&<div style={{maxWidth:'100%',overflowX:'auto'}}><table><caption>Provider usage history</caption><thead><tr><th scope="col">UTC time</th><th scope="col">CPU (%)</th><th scope="col">Memory (MiB)</th><th scope="col">Storage (GiB)</th></tr></thead><tbody>{historyRows.map(row=><tr key={row.at}><th scope="row">{new Date(row.at).toISOString()}</th><td>{row.cpuPercent??'Not reported'}</td><td>{row.memoryMiB??'Not reported'}</td><td>{row.storageGiB??'Not reported'}</td></tr>)}</tbody></table></div>}</section>
 <section aria-label="Provider alerts"><h5>Provider attention</h5>{data.alerts.length?<ul>{data.alerts.map(a=><li key={a.operationId}><button type="button" onClick={()=>onDetail(a.operationId)}>{data.resources.find(r=>r.operationId===a.operationId)?.name}: {a.code}</button></li>)}</ul>:<p>No attention states reported in this snapshot.</p>}<p>Snapshot attention indicators are not external alert deliveries.</p></section></>}
 </section>;
}
