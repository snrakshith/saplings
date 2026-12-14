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
  let lost=false,pending:Promise<boolean>|undefined;
  // Serialize renewal; an in-flight timer renewal must not be mistaken for a fresh lease.
  function renew():Promise<boolean>{
   if(lost||controller.signal.aborted)return Promise.resolve(false);
   if(pending)return pending;
   pending=Promise.resolve().then(()=>store.heartbeat(scope,domain,operation.id,token)).then(ok=>{
    if(!ok){lost=true;controller.abort();}
    return ok&&!controller.signal.aborted;
   }).catch(()=>{lost=true;controller.abort();return false;}).finally(()=>{pending=undefined;});
   return pending;
  }
  const tick=setInterval(()=>{void renew();},15000),timeout=setTimeout(()=>controller.abort(),15*60*1000);
  let status:'succeeded'|'failed'|'unknown'='unknown';
  try{
   try{
    if(!controller.signal.aborted){
     if(!await driver.authorize(scope,operation))status='failed';
     else if(await renew()&&!controller.signal.aborted){
      const result=await driver.execute({scope,operation,fence:token,signal:controller.signal});
      if(result==='rejected-before-write')status='failed';
      else if(result==='submitted'&&await renew()&&!controller.signal.aborted&&
       await driver.observe({scope,operation,signal:controller.signal})==='verified'&&
       !controller.signal.aborted&&await driver.authorize(scope,operation)&&await renew())status='succeeded';
     }
    }
   }catch{/* A driver exception may follow a provider write; never classify it as safely retryable. */}
   clearInterval(tick);
   if(pending)await pending;
   if(lost||controller.signal.aborted)status='unknown';
   // Attempt settlement exactly once. A transport error can mean the first settlement committed.
   // Do not write again or redispatch; recovery must read the authoritative journal.
   let settled:RuntimeOperation;
   try{settled=await store.settle(scope,domain,operation.id,token,worker,status);}
   catch{throw Error('Operation outcome uncertain; reconcile before redispatch.');}
   try{await recordRuntimeOutcome(domain,settled.status,Date.now()-started);}catch{/* best effort */}
   return settled;
  }finally{clearInterval(tick);clearTimeout(timeout);stop?.removeEventListener('abort',abort);controller.abort();}
 });
}
