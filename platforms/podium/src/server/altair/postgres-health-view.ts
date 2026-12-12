import type {PostgresHealthView,RuntimeScope,RuntimeOperation} from '@saplings/types/delivery';
import type {PgHealth} from './postgres-health.js';
export type PostgresHealthReader=(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal)=>Promise<PgHealth>;
export function emptyPostgresHealth(state:'unknown'|'unavailable'|'missing'):PostgresHealthView{
 return {state,observedAt:null,instances:null,readyInstances:null,replicas:null,streamingReplicas:null,maxReplayLagBytes:null,tls:null,writable:null};
}
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
function project(value:PgHealth):PostgresHealthView{
 if(value.state==='missing')return {...emptyPostgresHealth('missing'),observedAt:Date.now()};
 if(value.state!=='ready'&&value.state!=='degraded')return emptyPostgresHealth('unknown');
 if(!count(value.instances)||value.instances<1||value.instances>20||!count(value.readyInstances)||value.readyInstances>value.instances||typeof value.nativeObserved!=='boolean')return emptyPostgresHealth('unknown');
 if(!value.nativeObserved)return value.state==='ready'?emptyPostgresHealth('unknown'):{...emptyPostgresHealth('unknown'),state:'degraded',observedAt:Date.now(),instances:value.instances,readyInstances:value.readyInstances};
 if(!count(value.replicas)||!count(value.streamingReplicas)||value.streamingReplicas>value.replicas||
 value.maxReplayLagBytes!==null&&!count(value.maxReplayLagBytes)||typeof value.tls!=='boolean'||typeof value.writable!=='boolean')return emptyPostgresHealth('unknown');
 // A provider cannot claim readiness without the minimum observed native evidence.
 if(value.state==='ready'&&(!value.tls||!value.writable||value.readyInstances!==value.instances||value.streamingReplicas<value.instances-1))return emptyPostgresHealth('unknown');
 return {state:value.state,observedAt:Date.now(),instances:value.instances,readyInstances:value.readyInstances,replicas:value.replicas,
 streamingReplicas:value.streamingReplicas,maxReplayLagBytes:value.maxReplayLagBytes,tls:value.tls,writable:value.writable};
}
/** Host-only observation; no credentials, hostnames, raw errors or provider objects cross this boundary. */
export async function readPostgresHealth(reader:PostgresHealthReader|undefined,scope:RuntimeScope,operation:RuntimeOperation,timeoutMs=10000):Promise<PostgresHealthView>{
 if(operation.status!=='succeeded'||operation.plan.kind!=='database'||operation.plan.spec.engine!=='postgres')return emptyPostgresHealth('unavailable');
 if(!reader)return emptyPostgresHealth('unavailable');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)throw Error('Invalid health timeout.');
 const controller=new AbortController();
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Health observation timed out.'));},timeoutMs);});
  const observed=await Promise.race([Promise.resolve().then(()=>reader(scope,operation,controller.signal)),timeout]);
  if(controller.signal.aborted)return emptyPostgresHealth('unknown');
  return project(observed);
 }catch{return emptyPostgresHealth('unknown');}
 finally{if(timer!==undefined)clearTimeout(timer);controller.abort();}
}
