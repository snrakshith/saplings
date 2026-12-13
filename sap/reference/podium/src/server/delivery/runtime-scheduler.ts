import type {RuntimeDomain,RuntimeScope} from '../../shared/runtime-operations.js';
import type {RuntimeRepository} from './runtime-repository.js';
import {runRuntimeOperation,type RuntimeDriver} from './runtime-worker.js';
type Binding={scope:RuntimeScope;domain:RuntimeDomain;driver:RuntimeDriver};
/** Explicit host bindings, round-robin across scope/domain. One job per binding per sweep.
 * No timer or live worker is started by importing this module. */
export function runtimeScheduler(store:RuntimeRepository,bindings:readonly Binding[],worker:string){
 if(!bindings.length||bindings.length>100||!/^[a-zA-Z0-9_.:-]{1,128}$/.test(worker))throw Error('Invalid runtime scheduler configuration.');
 const entries=bindings.map(b=>({...b,scope:{...b.scope}}));
 const keys=entries.map(b=>JSON.stringify([b.scope.projectId,b.scope.tenantId,b.scope.environment,b.domain]));
 if(new Set(keys).size!==keys.length)throw Error('Duplicate worker scope.');
 let cursor=0,busy=false;
 return {async tick(max=5,signal?:AbortSignal){
  if(busy)throw Error('Scheduler tick already running.');
  if(!Number.isSafeInteger(max)||max<1||max>100)throw Error('Invalid sweep limit.');
  busy=true;let processed=0,errors=0;
  try{
   for(let i=0;i<Math.min(max,entries.length)&&!signal?.aborted;i++){
    const b=entries[cursor++%entries.length]!;
    try{if(await runRuntimeOperation(store,b.scope,b.domain,worker,b.driver,signal))processed++;}catch{errors++;}
   }
   return {processed,errors};
  }finally{busy=false;}
 }};
}
