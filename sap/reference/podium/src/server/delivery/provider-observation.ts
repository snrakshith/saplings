import type {DeliveryObservation,DeliveryObservedResource,RuntimeScope,RuntimeDomain} from '@saplings/types/delivery';
import {runtimeDomain,runtimeKinds} from '@saplings/types/delivery';
import type {RuntimeRepository} from './runtime-repository.js';
/** Trusted host supplies scoped native observation only; no raw provider payloads. */
export type DeliveryObservationReader=(scope:RuntimeScope,domain:RuntimeDomain,signal:AbortSignal)=>Promise<unknown>;
const empty=(state:'unavailable'|'unknown'):DeliveryObservation=>({basis:'provider-observation',state,mode:null,observedAt:null,resources:[],alerts:[]});
const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid observation.');return v as Record<string,unknown>;};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function metric(v:unknown,max:number):number|null{
 if(v===null||v===undefined)return null;
 if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max)throw Error('Invalid observed metric.');
 return v;
}
/** Ordered native samples, not journal estimates. Reject stale/future/duplicate points. */
function history(v:unknown,at:number){
 if(v===undefined)return undefined;
 if(!Array.isArray(v)||v.length>24)throw Error('Invalid usage history.');
 let previous=at-86400000-1;
 return v.map(value=>{const row=obj(value),time=row.at;
  if(typeof time!=='number'||!Number.isSafeInteger(time)||time<=previous||time>at)throw Error('Invalid usage sample time.');
  previous=time;return {at:time,cpuPercent:metric(row.cpuPercent,100),memoryMiB:metric(row.memoryMiB,1000000000),storageGiB:metric(row.storageGiB,1000000000)};
 });
}
export async function readDeliveryObservation(reader:DeliveryObservationReader|undefined,scope:RuntimeScope,domain:RuntimeDomain,repository:Pick<RuntimeRepository,'get'>,timeoutMs=5000):Promise<DeliveryObservation>{
 if(!reader)return empty('unavailable');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>5000)throw Error('Invalid observation timeout.');
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const work=async():Promise<DeliveryObservation>=>{
   const raw=obj(await reader({projectId:scope.projectId,tenantId:scope.tenantId,environment:scope.environment},domain,controller.signal)),bound=obj(raw.scope);
   if(bound.projectId!==scope.projectId||bound.tenantId!==scope.tenantId||bound.environment!==scope.environment||raw.domain!==domain)throw Error('Observation scope mismatch.');
   const mode=raw.mode,at=raw.observedAt,now=Date.now();
   if((mode!=='live'&&mode!=='fixture')||(mode==='fixture'&&!['development','test'].includes(scope.environment))||typeof at!=='number'||!Number.isSafeInteger(at)||at>now||at<now-60000||!Array.isArray(raw.resources)||raw.resources.length>100)throw Error('Invalid observation envelope.');
   const resources:DeliveryObservedResource[]=[],seen=new Set<string>();
   for(const entry of raw.resources){
    if(controller.signal.aborted)throw Error('Observation cancelled.');
    const row=obj(entry),id=row.operationId,kind=row.kind,state=row.state;
    if(typeof id!=='string'||!uuid.test(id)||seen.has(id)||typeof kind!=='string'||!runtimeKinds.includes(kind as DeliveryObservedResource['kind'])||runtimeDomain(kind as DeliveryObservedResource['kind'])!==domain||typeof state!=='string'||!['ready','degraded','pending','missing','unknown'].includes(state))throw Error('Invalid resource observation.');
    const operation=await repository.get(scope,domain,id);
    if(operation.id!==id||operation.plan.kind!==kind||operation.status!=='succeeded')throw Error('Unverified resource association.');
    const usageHistory=history(row.usageHistory,at);
    seen.add(id);resources.push({operationId:id,name:operation.plan.name,kind:operation.plan.kind,state:state as DeliveryObservedResource['state'],cpuPercent:metric(row.cpuPercent,100),memoryMiB:metric(row.memoryMiB,1000000000),storageGiB:metric(row.storageGiB,1000000000),...(usageHistory===undefined?{}:{usageHistory})});
   }
   const alerts:DeliveryObservation['alerts']=resources.flatMap(r=>r.state==='degraded'||r.state==='missing'||r.state==='unknown'?[{operationId:r.operationId,code:r.state}]:[]);
   if(controller.signal.aborted||Date.now()-at>60000)throw Error('Observation expired.');
   return {basis:'provider-observation',state:'available',mode,observedAt:at,resources,alerts};
  };
  return await Promise.race([work(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Observation timeout.'));},timeoutMs);})]);
 }catch{return empty('unknown');}
 finally{if(timer!==undefined)clearTimeout(timer);controller.abort();}
}
