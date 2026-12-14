import type {Collection,Db} from 'mongodb';
import type {EventScope,JsonObject} from '../../../shared/contracts.ts';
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
type Profile=EventScope&{tenantId:string;distinctId:string;properties:JsonObject;updatedAt:Date};
type Alias=EventScope&{tenantId:string;anonymousId:string;distinctId:string};
export class PulseAnalytics{
 readonly rows:Collection<Stored>;
 readonly profiles:Collection<Profile>;readonly aliases:Collection<Alias>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_tenant_pulse_events');this.profiles=db.collection<Profile>('sap_pulse_profiles');this.aliases=db.collection<Alias>('sap_pulse_aliases');}
 async initialize(){await Promise.all([this.profiles.createIndex({tenantId:1,projectId:1,environment:1,distinctId:1},{unique:true}),this.aliases.createIndex({tenantId:1,projectId:1,environment:1,anonymousId:1},{unique:true}),this.aliases.createIndex({tenantId:1,projectId:1,environment:1,distinctId:1}),this.rows.createIndex({tenantId:1,projectId:1,environment:1,distinctId:1,receivedAt:-1})]);}
 async identify(tenantId:string,scope:EventScope,distinctId:string,properties:JsonObject,anonymousId?:string){
  const filter={tenantId,...scope,distinctId};
  if(anonymousId&&anonymousId!==distinctId){
   const alias={tenantId,...scope,anonymousId};
   const existing=await this.aliases.findOne(alias,transactionOptions());
   if(existing&&existing.distinctId!==distinctId)throw new HttpError(409,'alias_conflict');
   // Reject alias chains, which otherwise make attribution ambiguous.
   if(await this.aliases.findOne({tenantId,...scope,anonymousId:distinctId},transactionOptions())||await this.aliases.findOne({tenantId,...scope,distinctId:anonymousId},transactionOptions()))throw new HttpError(409,'alias_chain');
   try{await this.aliases.updateOne({...alias,distinctId},{$setOnInsert:{...alias,distinctId}},{...transactionOptions(),upsert:true});}catch(e){if(typeof e==='object'&&e!==null&&'code' in e&&e.code===11000)throw new HttpError(409,'alias_conflict');throw e;}
  }
  await this.profiles.updateOne(filter,{$set:{properties,updatedAt:new Date()}},{...transactionOptions(),upsert:true});return {distinctId,properties};
 }
 async profile(tenantId:string,scope:EventScope,distinctId:string){
  const filter={tenantId,...scope,distinctId};const row=await this.profiles.findOne(filter,transactionOptions());if(!row)throw new HttpError(404,'profile_not_found');
  const aliases=await this.aliases.find(filter,transactionOptions()).limit(101).toArray();if(aliases.length>100)throw new HttpError(422,'profile_alias_limit');
  const events=await this.rows.find({tenantId,...scope,distinctId:{$in:[distinctId,...aliases.map(a=>a.anonymousId)]}},transactionOptions()).sort({receivedAt:-1,eventId:1}).limit(30).toArray();
  return {distinctId,properties:row.properties,updatedAt:row.updatedAt.toISOString(),aliases:aliases.map(a=>a.anonymousId),events:events.map(e=>({event:e.event,eventId:e.eventId,receivedAt:e.receivedAt.toISOString()}))};
 }
 async window(tenantId:string,scope:EventScope,days:number,asOf:Date,event?:string){
  const start=new Date(asOf);start.setUTCHours(0,0,0,0);start.setUTCDate(start.getUTCDate()-days+1);
  const rows=await this.rows.find({tenantId,...scope,receivedAt:{$gte:start,$lte:asOf},...(event?{event}:{})},{...transactionOptions(),projection:{_id:0,event:1,distinctId:1,eventId:1,receivedAt:1},maxTimeMS:5000}).sort({receivedAt:1,eventId:1}).limit(20001).toArray();
  if(rows.length>20000)throw new HttpError(422,'analytics_window_too_large');
  const aliases=await this.aliases.find({tenantId,...scope},transactionOptions()).limit(20001).toArray();if(aliases.length>20000)throw new HttpError(422,'analytics_alias_limit');
  const lookup=new Map(aliases.map(a=>[a.anonymousId,a.distinctId]));return rows.map(row=>({...row,distinctId:lookup.get(row.distinctId)??row.distinctId}));
 }
}
