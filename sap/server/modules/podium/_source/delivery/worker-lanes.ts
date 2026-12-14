import {setTimeout as delay} from 'node:timers/promises';
export type WorkerLane={name:'flow'|'altair'|'website'|'outbox';tick(signal:AbortSignal):Promise<unknown>};
/** Independent bounded lanes: at most one outstanding tick per lane, no overlapping
 * polls, no retries outside the durable repository. Shutdown waits for active ticks;
 * host drivers must cooperate with abort and retain their durable write fence. */
export async function runWorkerLanes(lanes:readonly WorkerLane[],stop:AbortSignal,pollMs:number,onError:(name:WorkerLane['name'])=>void=()=>{}){
 if(!Number.isSafeInteger(pollMs)||pollMs<250||pollMs>60000||!lanes.length||lanes.length>4||
    new Set(lanes.map(l=>l.name)).size!==lanes.length)throw Error('Invalid delivery worker lanes.');
 const controller=new AbortController(),abort=()=>controller.abort();
 stop.addEventListener('abort',abort,{once:true});if(stop.aborted)abort();
 const signal=controller.signal;
 try{
  await Promise.all(lanes.map(async lane=>{
   while(!signal.aborted){
    try{await lane.tick(signal);}catch{try{onError(lane.name);}catch{/* diagnostic failures must not stop other lanes */}}
    if(signal.aborted)break;
    try{await delay(pollMs,undefined,{signal});}catch{if(!signal.aborted)throw Error('Worker poll failed.');}
   }
  }));
 }finally{controller.abort();stop.removeEventListener('abort',abort);}
}
