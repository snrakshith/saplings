import type {Collection,Db} from 'mongodb';
import type {EventScope} from '../../../shared/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';

// Port the original Pulse trend/funnel/retention rules from the staged API.
// SAP uses server receipt timestamps; a bounded query fails explicitly instead of silently sampling.
export type AnalyticsEvent={event:string;distinctId:string;eventId:string;receivedAt:Date};
type Stored=AnalyticsEvent&EventScope&{tenantId:string};
const day=(time:Date)=>time.toISOString().slice(0,10);
const dayOffset=(date:string,n:number)=>day(new Date(Date.parse(date)+n*86400000));
export function trends(rows:AnalyticsEvent[]){
 const groups=new Map<string,{day:string;event:string;count:number;users:Set<string>}>();
 for(const row of rows){const d=day(row.receivedAt),key=JSON.stringify([d,row.event]);const item=groups.get(key)??{day:d,event:row.event,count:0,users:new Set<string>()};item.count++;item.users.add(row.distinctId);groups.set(key,item);}
 return [...groups.values()].map(x=>({day:x.day,event:x.event,count:x.count,users:x.users.size})).sort((a,b)=>a.day.localeCompare(b.day)||a.event.localeCompare(b.event));
}
export function funnel(rows:AnalyticsEvent[],steps:string[]){
 const positions=new Map<string,number>();const counts=steps.map(()=>0);
 // Stable order, consuming each event at most once (including repeated step names).
 for(const row of [...rows].sort((a,b)=>a.receivedAt.getTime()-b.receivedAt.getTime()||a.eventId.localeCompare(b.eventId))){
  const i=positions.get(row.distinctId)??0;
  if(i<steps.length&&row.event===steps[i]){counts[i]=(counts[i]??0)+1;positions.set(row.distinctId,i+1);}
 }
 return steps.map((name,i)=>({name,users:counts[i]??0,conversion:counts[0]?Math.round(10000*(counts[i]??0)/counts[0])/100:0}));
}
export function retention(rows:AnalyticsEvent[],event:string,asOf:Date){
 const users=new Map<string,Set<string>>();
 for(const row of rows){if(row.event!==event)continue;const days=users.get(row.distinctId)??new Set<string>();days.add(day(row.receivedAt));users.set(row.distinctId,days);}
 const cohorts=new Map<string,{cohort:string;users:number;day1:number|null;day7:number|null}>();
 for(const days of users.values()){const cohort=[...days].sort()[0];if(!cohort)continue;
  const d1=dayOffset(cohort,1),d7=dayOffset(cohort,7);
  const item=cohorts.get(cohort)??{cohort,users:0,day1:d1<day(asOf)?0:null,day7:d7<day(asOf)?0:null};
  item.users++;if(item.day1!==null&&days.has(d1))item.day1++;if(item.day7!==null&&days.has(d7))item.day7++;cohorts.set(cohort,item);
 }
 return [...cohorts.values()].sort((a,b)=>b.cohort.localeCompare(a.cohort));
}
export class PulseAnalytics{
 readonly rows:Collection<Stored>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_tenant_pulse_events');}
 async window(tenantId:string,scope:EventScope,days:number,asOf:Date,event?:string){
  const start=new Date(asOf);start.setUTCHours(0,0,0,0);start.setUTCDate(start.getUTCDate()-days+1);
  const rows=await this.rows.find({tenantId,...scope,receivedAt:{$gte:start,$lte:asOf},...(event?{event}:{})},{...transactionOptions(),projection:{_id:0,event:1,distinctId:1,eventId:1,receivedAt:1},maxTimeMS:5000}).sort({receivedAt:1,eventId:1}).limit(20001).toArray();
  if(rows.length>20000)throw new HttpError(422,'analytics_window_too_large');
  return rows;
 }
}
