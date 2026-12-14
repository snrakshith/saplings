/** Explicit local UI fixture; never a provider operation or persisted receipt. */
export type FixtureRunState='running'|'succeeded'|'failed'|'timed-out'|'cancelled'|'unknown'|'rejected-before-write';
export type FixtureRun={id:string;state:FixtureRunState;startedAt:number;endedAt:number|null;events:{at:number;code:string}[]};
export type JobFixture={active:boolean;runs:FixtureRun[];next:number};
export type FixtureAction='activate'|'trigger'|'cancel'|'complete'|'fail'|'timeout'|'unknown'|'reject'|'retry';
export const emptyJobFixture=():JobFixture=>({active:false,runs:[],next:1});
export function retryLabel(state:FixtureRunState){
 return state==='rejected-before-write'?'New approved attempt':state==='unknown'||state==='timed-out'?'Reconcile before retry':'No automatic retry';
}
export function applyJobFixture(state:JobFixture,action:FixtureAction,at:number,runId?:string):JobFixture{
 if(!Number.isSafeInteger(at)||at<0)throw Error('Invalid fixture clock.');
 if(action==='activate'){
  if(state.active||state.runs.some(r=>r.state==='running'||r.state==='unknown'||r.state==='timed-out'))throw Error('Review outstanding runs before activation.');
  return {...state,active:true};
 }
 if(action==='trigger'||action==='retry'){
  if(state.active||state.runs.length>=100||state.runs.some(r=>['running','unknown','timed-out'].includes(r.state)))throw Error('Suspend recurring schedule and resolve outstanding runs first.');
  if(action==='retry'&&state.runs.find(r=>r.id===runId)?.state!=='rejected-before-write')throw Error('Retry requires definite pre-dispatch rejection.');
  return {...state,next:state.next+1,runs:[{id:'fixture-run-'+state.next,state:'running',startedAt:at,endedAt:null,events:[{at,code:'job-started'}]},...state.runs]};
 }
 const previous=state.runs.find(r=>r.id===runId);
 if(!previous||previous.state!=='running'||at<previous.startedAt)throw Error('Only a running fixture can change state.');
 const outcomes={cancel:['cancelled','cancelled'],complete:['succeeded','job-completed'],fail:['failed','job-failed'],timeout:['timed-out','timeout'],unknown:['unknown','provider-unknown'],reject:['rejected-before-write','provider-rejected']} as const;
 const result=outcomes[action];
 if(!result)throw Error('Unknown fixture action.');
 return {...state,runs:state.runs.map(r=>r.id===runId?{...r,state:result[0],endedAt:at,events:[...r.events,{at,code:result[1]}]}:r)};
}
export function fixtureCost(runs:readonly FixtureRun[],start:number,end:number){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=end)throw Error('Invalid fixture period.');
 const selected=runs.filter(r=>r.endedAt!==null&&r.startedAt>=start&&r.endedAt<end);
 const rows=selected.filter(r=>['succeeded','failed','cancelled'].includes(r.state)).map(r=>{
  const seconds=Math.max(1,Math.ceil((r.endedAt!-r.startedAt)/1000));
  return {id:r.id,seconds,microUnits:seconds*25};
 });
 return {currency:'USD',source:'Synthetic rate: USD 0.000025 per elapsed second',rows,totalMicroUnits:rows.reduce((n,r)=>n+r.microUnits,0),unpriced:selected.length-rows.length,coverage:'fixture-only' as const};
}
