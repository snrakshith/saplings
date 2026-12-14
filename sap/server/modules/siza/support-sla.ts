import type {Collection,Db} from 'mongodb';
import type {BusinessRecord} from '../../../shared/business.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import rules from './closure-rules.cjs';
import type {BusinessCalendar} from './closure-rules.cjs';
export interface SlaSettings {tenantId:string;calendar:BusinessCalendar|null;policies:Record<string,{responseHours:number;resolutionHours:number}>}
export const slaSettings=(db:Db):Collection<SlaSettings>=>db.collection<SlaSettings>('sap_support_sla_settings');
export const defaultPolicies={low:{responseHours:48,resolutionHours:120},normal:{responseHours:24,resolutionHours:72},high:{responseHours:4,resolutionHours:24},urgent:{responseHours:1,resolutionHours:8}};
export function parseSlaSettings(raw:unknown):Omit<SlaSettings,'tenantId'> {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new HttpError(400,'invalid_sla_settings');
 const input=raw as Record<string,unknown>;
 const calendar=input.calendar as BusinessCalendar|null;
 if(calendar!==null){try{rules.validateCalendar(calendar);}catch{throw new HttpError(400,'invalid_calendar');}}
 const policies=input.policies as SlaSettings['policies'];
 if(!policies||typeof policies!=='object'||Array.isArray(policies)||Object.keys(policies).length!==4)throw new HttpError(400,'invalid_sla_policies');
 for(const priority of Object.keys(defaultPolicies)){const v=policies[priority];if(!v||!Number.isSafeInteger(v.responseHours)||!Number.isSafeInteger(v.resolutionHours)||v.responseHours<1||v.resolutionHours<v.responseHours||v.resolutionHours>720)throw new HttpError(400,'invalid_sla_policy');}
 return {calendar:calendar?{timezone:calendar.timezone,weekdays:calendar.weekdays,startHour:calendar.startHour,endHour:calendar.endHour,holidays:calendar.holidays??[]}:null,policies:Object.fromEntries(Object.keys(defaultPolicies).map(k=>[k,{responseHours:policies[k].responseHours,resolutionHours:policies[k].resolutionHours}]))};
}
export interface SupportMeta {
 tenantId:string;ticketId:string;tags:string[];firstResponseAt?:Date;
 escalations?:Array<{priority:string;reason:string;at:Date}>;
 calendar?:BusinessCalendar|null;policies?:SlaSettings['policies'];pauseSnapshot?:ReturnType<typeof rules.pauseSla>|null;responseDueAt?:Date;resolutionDueAt?:Date;resolvedAt?:Date|null;pausedAt?:Date|null;
 autoEscalatedAt?:Date;autoCheckAt?:Date;
 mergedInto?:string;rating?:{score:number;comment:string;recordedBy:string;at:Date};
 attachments?:Array<{fileId:string;name:string;size:number;internal:boolean;mime?:string;digest?:string}>;
}
export const supportMetadata=(db:Db):Collection<SupportMeta>=>db.collection<SupportMeta>('sap_support_metadata');
export function deadlines(priority:unknown,at:Date,settings?:Pick<SlaSettings,'calendar'|'policies'>){
 const policy=settings?.policies[String(priority)]??defaultPolicies[String(priority) as keyof typeof defaultPolicies]??defaultPolicies.normal;
 const calendar=settings?.calendar??null;
 return {responseDueAt:new Date(rules.advanceWorkingTime(at.getTime(),policy.responseHours*3600000,calendar)),resolutionDueAt:new Date(rules.advanceWorkingTime(at.getTime(),policy.resolutionHours*3600000,calendar))};
}
export function slaView(meta:SupportMeta|null,ticket:BusinessRecord,now=new Date()){
 const due=deadlines(ticket.data.priority,new Date(ticket.updatedAt));
 const responseDueAt=meta?.responseDueAt??due.responseDueAt,resolutionDueAt=meta?.resolutionDueAt??due.resolutionDueAt;
 const clock=meta?.pausedAt??now;
 const resolvedAt=meta?.resolvedAt??(['resolved','closed'].includes(ticket.state)?new Date(ticket.updatedAt):null);
 return {responseDueAt,resolutionDueAt,resolvedAt,pausedAt:meta?.pausedAt??null,
 responseOverdue:(meta?.firstResponseAt??clock)>responseDueAt,resolutionOverdue:(resolvedAt??clock)>resolutionDueAt};
}
export async function ensureSla(rows:Collection<SupportMeta>,tenantId:string,ticket:BusinessRecord,settings?:SlaSettings|null){
 const filter={tenantId,ticketId:ticket.id};
 const meta=await rows.findOne(filter,transactionOptions());
 if(meta?.responseDueAt&&meta.resolutionDueAt)return meta;
 const due=deadlines(ticket.data.priority,new Date(ticket.updatedAt),settings??undefined);
 const resolvedAt=['resolved','closed'].includes(ticket.state)?new Date(ticket.updatedAt):null;
 const row=await rows.findOneAndUpdate(filter,{$set:{...due,resolvedAt,calendar:settings?.calendar??null,policies:settings?.policies??defaultPolicies},$setOnInsert:{...filter,tags:[]}},{...transactionOptions(),upsert:true,returnDocument:'after'});
 if(!row)throw new Error('Missing support metadata');
 return row;
}
export async function updateTicketSla(rows:Collection<SupportMeta>,tenantId:string,before:BusinessRecord,after:BusinessRecord){
 const meta=await ensureSla(rows,tenantId,before);
 if(meta.mergedInto)throw new HttpError(409,'ticket_merged');
 const changedPriority=before.data.priority!==after.data.priority;
 if(meta.pausedAt&&(changedPriority||['resolved','closed'].includes(after.state)))throw new HttpError(409,'resume_sla_first');
 const set:Partial<SupportMeta>={};
 if(changedPriority){
  const due=deadlines(after.data.priority,new Date(),{calendar:meta.calendar??null,policies:meta.policies??defaultPolicies});
  if(!meta.firstResponseAt)set.responseDueAt=new Date(Math.min(meta.responseDueAt!.getTime(),due.responseDueAt.getTime()));
  if(!meta.resolvedAt)set.resolutionDueAt=new Date(Math.min(meta.resolutionDueAt!.getTime(),due.resolutionDueAt.getTime()));
 }
 if(before.state!==after.state){
  if(after.state==='resolved')set.resolvedAt=new Date();
  if(after.state==='open'&&['resolved','closed'].includes(before.state)){
   const due=deadlines(after.data.priority,new Date(),{calendar:meta.calendar??null,policies:meta.policies??defaultPolicies});
   await rows.updateOne({tenantId,ticketId:before.id},{$set:{...due,resolvedAt:null,pausedAt:null,pauseSnapshot:null},$unset:{firstResponseAt:'',autoEscalatedAt:'',autoCheckAt:''}},transactionOptions());return;
  }
 }
 if(Object.keys(set).length)await rows.updateOne({tenantId,ticketId:before.id},{$set:set},transactionOptions());
}
