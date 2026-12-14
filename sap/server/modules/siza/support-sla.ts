import type {Collection,Db} from 'mongodb';
import type {BusinessRecord} from '../../../shared/business.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
export interface SupportMeta {
 tenantId:string;ticketId:string;tags:string[];firstResponseAt?:Date;
 escalations?:Array<{priority:string;reason:string;at:Date}>;
 responseDueAt?:Date;resolutionDueAt?:Date;resolvedAt?:Date|null;pausedAt?:Date|null;
 mergedInto?:string;rating?:{score:number;comment:string;recordedBy:string;at:Date};
 attachments?:Array<{fileId:string;name:string;size:number;internal:boolean}>;
}
export const supportMetadata=(db:Db):Collection<SupportMeta>=>db.collection<SupportMeta>('sap_support_metadata');
export function deadlines(priority:unknown,at:Date){
 const hours=priority==='urgent'?[1,8]:priority==='high'?[4,24]:priority==='low'?[48,120]:[24,72];
 return {responseDueAt:new Date(at.getTime()+hours[0]*3600000),resolutionDueAt:new Date(at.getTime()+hours[1]*3600000)};
}
export function slaView(meta:SupportMeta|null,ticket:BusinessRecord,now=new Date()){
 const due=deadlines(ticket.data.priority,new Date(ticket.updatedAt));
 const responseDueAt=meta?.responseDueAt??due.responseDueAt,resolutionDueAt=meta?.resolutionDueAt??due.resolutionDueAt;
 const clock=meta?.pausedAt??now;
 const resolvedAt=meta?.resolvedAt??(['resolved','closed'].includes(ticket.state)?new Date(ticket.updatedAt):null);
 return {responseDueAt,resolutionDueAt,resolvedAt,pausedAt:meta?.pausedAt??null,
 responseOverdue:(meta?.firstResponseAt??clock)>responseDueAt,resolutionOverdue:(resolvedAt??clock)>resolutionDueAt};
}
export async function ensureSla(rows:Collection<SupportMeta>,tenantId:string,ticket:BusinessRecord){
 const filter={tenantId,ticketId:ticket.id};
 const meta=await rows.findOne(filter,transactionOptions());
 if(meta?.responseDueAt&&meta.resolutionDueAt)return meta;
 const due=deadlines(ticket.data.priority,new Date(ticket.updatedAt));
 const resolvedAt=['resolved','closed'].includes(ticket.state)?new Date(ticket.updatedAt):null;
 const row=await rows.findOneAndUpdate(filter,{$set:{...due,resolvedAt},$setOnInsert:{...filter,tags:[]}},{...transactionOptions(),upsert:true,returnDocument:'after'});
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
  const due=deadlines(after.data.priority,new Date());
  if(!meta.firstResponseAt)set.responseDueAt=new Date(Math.min(meta.responseDueAt!.getTime(),due.responseDueAt.getTime()));
  if(!meta.resolvedAt)set.resolutionDueAt=new Date(Math.min(meta.resolutionDueAt!.getTime(),due.resolutionDueAt.getTime()));
 }
 if(before.state!==after.state){
  if(after.state==='resolved')set.resolvedAt=new Date();
  if(after.state==='open'&&before.state==='resolved')set.resolvedAt=null;
 }
 if(Object.keys(set).length)await rows.updateOne({tenantId,ticketId:before.id},{$set:set},transactionOptions());
}
