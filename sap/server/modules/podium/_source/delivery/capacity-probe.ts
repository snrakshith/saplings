import {performance} from 'node:perf_hooks';
/** Bounded, in-process qualification probe; no URL target, network traffic or default
 * workload. The caller supplies an isolated fixture/approved local workload. */
export async function probeDeliveryCapacity(run:(index:number,signal:AbortSignal)=>Promise<void>,options:{samples:number;concurrency:number;timeoutMs:number;p95BudgetMs:number;maxErrors:number},stop:AbortSignal){
 const {samples,concurrency,timeoutMs,p95BudgetMs,maxErrors}=options;
 if(![samples,concurrency,timeoutMs,p95BudgetMs,maxErrors].every(Number.isSafeInteger)||samples<1||samples>1000||concurrency<1||concurrency>16||concurrency>samples||timeoutMs<1||timeoutMs>10000||p95BudgetMs<1||maxErrors<0||maxErrors>samples)throw Error('Invalid capacity probe limits.');
 let cursor=0,errors=0,completed=0;const durations:number[]=[];
 const start=performance.now();
 await Promise.all(Array.from({length:concurrency},async()=>{
  while(!stop.aborted){
   const i=cursor++;if(i>=samples)return;
   const signal=AbortSignal.any([stop,AbortSignal.timeout(timeoutMs)]),began=performance.now();
   // The callback must cooperate with abort; do not start another sample while it is outstanding.
   try{await run(i,signal);if(signal.aborted)errors++;}catch{errors++;}
   durations.push(performance.now()-began);completed++;
  }
 }));
 durations.sort((a,b)=>a-b);
 const p95=durations.length?durations[Math.ceil(durations.length*.95)-1]!:null;
 return {completed,errors,p95Ms:p95,elapsedMs:performance.now()-start,passed:!stop.aborted&&completed===samples&&errors<=maxErrors&&p95!==null&&p95<=p95BudgetMs};
}
