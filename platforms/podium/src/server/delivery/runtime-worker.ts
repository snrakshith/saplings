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
export async function runRuntimeOperation(store:RuntimeRepository,scope:RuntimeScope,domain:RuntimeDomain,worker:string,driver:RuntimeDriver){
 return traceRuntimeOperation(domain,async()=>{
 const started=Date.now();
 const claim=await store.claim(scope,domain,worker);if(!claim)return null;
 const {operation,token}=claim,controller=new AbortController();
 let lost=false;
 const heartbeat=async()=>{try{if(!await store.heartbeat(scope,domain,operation.id,token))throw Error('Lost lease');}catch{lost=true;controller.abort();}};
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
  await recordRuntimeOutcome(domain,settled.status,Date.now()-started);
  return settled;
 }catch{
  try{const settled=await store.settle(scope,domain,operation.id,token,worker,'unknown');await recordRuntimeOutcome(domain,settled.status,Date.now()-started);return settled;}catch{throw Error('Operation outcome uncertain; reconcile before redispatch.');}
 }finally{clearInterval(tick);clearTimeout(timeout);controller.abort();}
 });
}
