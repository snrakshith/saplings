import type { LiveOperation } from '../../../project-provisioning.js';
import type { ScmProvider } from './github.js';
import type { LiveProvisioning, Qualification } from './live.js';

/** Single local scheduler; SQLite stage claims fence concurrent request/worker execution.
 * Live use requires a host-supplied current authorization decision. Never replay running/unknown stages.
 */
export function provisioningWorker(engine:LiveProvisioning, provider:ScmProvider, owners:readonly string[],
  qualified:Qualification, authorize:(op:LiveOperation)=>boolean|Promise<boolean>, intervalMs=1000) {
  let timer:ReturnType<typeof setInterval>|undefined;
  let active:Promise<void>|undefined;
  let stopped=false;
  let healthy=true;
  async function cycle(){
    try{
      for(const op of engine.queued()){
        if(stopped)break;
        if(!(await authorize(op)))continue;
        if(stopped)break;
        try{await engine.advance(op.actor,op.id,provider,owners,qualified);}
        catch{ /* Concurrent claims or invalidated qualification are not automatically replayed. */ }
        break;
      }
      healthy=true;
    }catch{healthy=false;}
  }
  function tick(){
    if(!stopped&&!active)active=cycle().finally(()=>{active=undefined;});
    return active??Promise.resolve();
  }
  return {
    tick,
    start(){if(timer||stopped)return;timer=setInterval(()=>{void tick();},intervalMs);timer.unref();},
    async stop(){stopped=true;if(timer)clearInterval(timer);await active;},
    ready:()=>healthy&&!stopped,
  };
}
