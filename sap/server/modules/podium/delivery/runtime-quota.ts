import {InputError} from './input.ts';
import type {RuntimePlan,RuntimeStatus} from '../../../../shared/podium/delivery/index.ts';
export type QuotaRecord={id:string;plan:RuntimePlan;status:RuntimeStatus};
/** Conservative per project/tenant/environment reservation caps. CPU units = 1024/vCPU.
 * These are admission ceilings, not live infrastructure usage or billing. Unknown
 * writes reserve capacity. Successful resources remain reserved until a qualified
 * reclamation mechanism exists; do not release on a mere deletion request. */
export const runtimeQuotaLimits=Object.freeze({cpuUnits:81920,memoryMiB:327680,storageGiB:2000,kafkaReplicaPartitions:120,scheduledJobs:20,mobileBuilds:10});
type Budget=Record<keyof typeof runtimeQuotaLimits,number>;
const zero=():Budget=>({cpuUnits:0,memoryMiB:0,storageGiB:0,kafkaReplicaPartitions:0,scheduledJobs:0,mobileBuilds:0});
const active=new Set<RuntimeStatus>(['proposed','approved','running','unknown']);
const relevant=(r:QuotaRecord)=>active.has(r.status)||r.status==='succeeded';
const integer=(v:unknown,min:number,max:number)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)throw new InputError('Invalid resource reservation.',409);return v;};
const copies=(tier:unknown)=>{if(tier==='dev')return 1;if(tier==='standard')return 2;if(tier==='critical')return 3;throw new InputError('Invalid database tier.',409);};
export function runtimeReservations(records:readonly QuotaRecord[]):Budget{
 const total=zero(),containers=new Map<string,Budget>(),databases=new Map<string,{storage:number;copies:number}>(),resizes=new Map<string,number>(),restores=new Set<string>(),jobs=new Set<string>();
 for(const row of records){
  if(!relevant(row))continue;
  const p=row.plan,s=p.spec;
  if(p.kind==='container'){
   if(s.target!=='eks'&&s.target!=='ecs')throw new InputError('Invalid runtime target.',409);
   const key=JSON.stringify([s.target,p.name]),v=containers.get(key)??zero(),n=integer(s.maxReplicas,1,20);
   v.cpuUnits=Math.max(v.cpuUnits,integer(s.cpu,256,4096)*n);v.memoryMiB=Math.max(v.memoryMiB,integer(s.memoryMiB,512,16384)*n);containers.set(key,v);
  }else if(p.kind==='database'){
   if(s.engine==='kafka')total.kafkaReplicaPartitions+=integer(s.partitions,1,12)*integer(s.replicas,1,3);
   else databases.set(row.id,{storage:integer(s.storageGiB,1,200)+(s.engine==='mongodb'?1:0),copies:copies(s.plan)});
  }else if(p.kind==='resize'){
   const id=String(s.resourceId);resizes.set(id,Math.max(resizes.get(id)??0,integer(s.storageGiB,1,200)));
  }else if(p.kind==='restore'){
   // Restored resource is a new reservation. Reserve the maximum supported footprint
   // until an independent inventory/cleanup contract can account for its actual size.
   restores.add(String(s.targetName));
  }else if(p.kind==='scheduled-job'){jobs.add(p.name);}
  else if(p.kind==='mobile'&&active.has(row.status))total.mobileBuilds++;
 }
 for(const v of containers.values()){total.cpuUnits+=v.cpuUnits;total.memoryMiB+=v.memoryMiB;}
 for(const [id,v] of databases)total.storageGiB+=Math.max(v.storage,resizes.get(id)??0)*v.copies;
 for(const id of resizes.keys())if(!databases.has(id))throw new InputError('Database reservation unavailable.',409);
 total.storageGiB+=restores.size*600;total.scheduledJobs=jobs.size;
 return total;
}
export function enforceRuntimeQuota(existing:readonly QuotaRecord[],plan:RuntimePlan){
 const before=runtimeReservations(existing),after=runtimeReservations([...existing,{id:'new-reservation',plan,status:'proposed'}]);
 for(const key of Object.keys(runtimeQuotaLimits) as (keyof Budget)[]){
  // An already over-budget scope may perform non-growing operations, not acquire capacity.
  if(after[key]>runtimeQuotaLimits[key]&&after[key]>before[key])throw new InputError('Runtime resource quota exceeded: '+key+'.',409);
 }
}
