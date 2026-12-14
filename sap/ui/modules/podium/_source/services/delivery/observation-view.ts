import type {DeliveryObservation} from '@saplings/sdk/delivery';
type Resource=DeliveryObservation['resources'][number];
export type ResourceState=Resource['state'];
export type ObservedMetric='cpuPercent'|'memoryMiB'|'storageGiB';
export const resourceStates:readonly ResourceState[]=['ready','degraded','pending','missing','unknown'];
/** Filter a single authorized snapshot; never synthesize resources or metrics. */
export function selectObservedResources(resources:readonly Resource[],query:string,state:ResourceState|'all'){
 const term=query.trim().toLowerCase();
 return resources.filter(row=>(state==='all'||row.state===state)&&(!term||[row.name,row.kind,row.operationId].some(value=>value.toLowerCase().includes(term))));
}
export function observedMetricValues(resources:readonly Resource[],metric:ObservedMetric){
 return resources.flatMap(row=>row[metric]===null?[]:[{label:row.name+' ('+row.operationId.slice(0,8)+')',value:row[metric]!}]);
}
export function observationCounts(resources:readonly Resource[]){
 return resourceStates.map(state=>({state,count:resources.filter(row=>row.state===state).length}));
}
