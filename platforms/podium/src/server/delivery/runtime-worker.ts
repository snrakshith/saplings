import type { RuntimeScope, RuntimeDomain, RuntimeOperation } from '../../shared/runtime-operations.js';
import { recordRuntimeOutcome,traceRuntimeOperation } from './runtime-telemetry.js';
import type { RuntimeRepository } from './runtime-repository.js';

/** Qualified host adapters implement this boundary. No browser access or default live driver.
 * Implementations must verify current grants, target identity, policy, provider fencing and observed readiness. */
export interface RuntimeDriver {
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 execute(input:{scope:RuntimeScope;operation:RuntimeOperation;fence:string;signal:AbortSignal}):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 observe(input:{scope:RuntimeScope;operation:RuntimeOperation;signal:AbortSignal}):Promise<'verified'|'unknown'>;
}
export async function runRuntimeOperation(store:RuntimeRepository,scope:RuntimeScope,domain:RuntimeDomain,worker:string,driver:RuntimeDriver,stop?:AbortSignal){
 return traceRuntimeOperation(domain,async()=>{
 if(stop?.aborted)return null;
 const started=Date.now();
 const claim=await store.claim(scope,domain,worker);if(!claim)return null;
 const {operation,token}=claim,controller=new AbortController();
 const abort=()=>controller.abort();
 stop?.addEventListener('abort',abort,{once:true});if(stop?.aborted)abort();
 let lost=false,beating=false;
 const heartbeat=async()=>{if(beating||controller.signal.aborted)return;beating=true;try{if(!await store.heartbeat(scope,domain,operation.id,token))throw Error('Lost lease');}catch{lost=true;controller.abort();}finally{beating=false;}};
 const tick=setInterval(heartbeat,15000),timeout=setTimeout(()=>controller.abort(),15*60*1000);
 try{
  let status:'succeeded'|'failed'|'unknown'='unknown';
  if(!await driver.authorize(scope,operation))status='failed';
  else if(!controller.signal.aborted){
   const result=await driver.execute({scope,operation,fence:token,signal:controller.signal});
   if(result==='rejected-before-write')status='failed';
   else if(result==='submitted'&&!controller.signal.aborted&&await driver.observe({scope,operation,signal:controller.signal})==='verified')status='succeeded';
  }
  if(lost||controller.signal.aborted)status='unknown';
  const settled=await store.settle(scope,domain,operation.id,token,worker,status);
  // Instrumentation failure must not attempt a second durable settlement.
  try{await recordRuntimeOutcome(domain,settled.status,Date.now()-started);}catch{/* best effort */}
  return settled;
 }catch{
  try{const settled=await store.settle(scope,domain,operation.id,token,worker,'unknown');try{await recordRuntimeOutcome(domain,settled.status,Date.now()-started);}catch{/* best effort */}return settled;}catch{throw Error('Operation outcome uncertain; reconcile before redispatch.');}
 }finally{clearInterval(tick);clearTimeout(timeout);stop?.removeEventListener('abort',abort);controller.abort();}
 });
}
