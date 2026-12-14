import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {BusinessResource} from '../../../shared/business.ts';
import {isBusinessAdmin} from '../../../shared/business.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type Event={tenantId:string;id:string;actorId:string;recipientId:string;resource:BusinessResource;resourceId:string;eventType:'business.create'|'business.update'|'support.sla_auto_escalated';revision:number;createdAt:Date;availableAt:Date;attempts:number;state:'pending'|'delivered'|'dead'|'suppressed';finishedAt?:Date};
type Receipt={tenantId:string;eventId:string;consumer:'workspace-inbox';createdAt:Date};
type Notice={tenantId:string;id:string;recipientId:string;resource:BusinessResource;resourceId:string;message:string;createdAt:Date;readAt?:Date};
export async function activeBusinessActor(repos:Repositories,tenantId:string,userId:string):Promise<Principal|null>{
 try{if(!(await repos.identity.tenantStatus(tenantId)).active)return null;}catch(e){if(e instanceof HttpError&&e.code==='tenant_not_found')return null;throw e;}
 const member=(await repos.identity.members(tenantId)).find(m=>m.active&&m.userId===userId);
 return member?{tenantId,userId,email:member.email,role:member.role,businessGrants:member.businessGrants,sessionId:'siza-worker'}:null;
}
export class BusinessEvents{
 readonly rows:Collection<Event>;readonly receipts:Collection<Receipt>;readonly notices:Collection<Notice>;
 constructor(db:Db){this.rows=db.collection('sap_siza_business_outbox');this.receipts=db.collection('sap_siza_business_event_receipts');this.notices=db.collection('sap_siza_business_notifications');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,id:1},{unique:true}),this.rows.createIndex({state:1,availableAt:1,id:1}),this.rows.createIndex({tenantId:1,resource:1,resourceId:1,revision:1,eventType:1},{unique:true}),this.receipts.createIndex({tenantId:1,eventId:1,consumer:1},{unique:true}),this.notices.createIndex({tenantId:1,id:1},{unique:true}),this.notices.createIndex({tenantId:1,recipientId:1,createdAt:-1,id:1})]);}
 async append(actor:Principal,resource:BusinessResource,resourceId:string,revision:number,eventType:Event['eventType'],recipientId=actor.userId){
  if(!transactionOptions().session)throw new Error('Business event requires transaction');
  const now=new Date(),id=randomUUID();
  await this.rows.insertOne({tenantId:actor.tenantId,id,actorId:actor.userId,recipientId,resource,resourceId,eventType,revision,createdAt:now,availableAt:now,attempts:0,state:'pending'},transactionOptions());return id;
 }
 private async readable(repos:Repositories,actor:Principal,resource:BusinessResource,id:string){
  try{await repos.business.get(actor,resource,id);return true;}catch(e){if(e instanceof HttpError&&(e.status===403||e.status===404))return false;throw e;}
 }
 async processOne(repos:Repositories,now=new Date()){
  const candidate=await this.rows.findOne({state:'pending',availableAt:{$lte:now}},{sort:{availableAt:1,id:1}});if(!candidate)return false;
  try{return await repos.transaction(async()=>{
   const filter={tenantId:candidate.tenantId,id:candidate.id,state:'pending' as const,availableAt:{$lte:now},attempts:candidate.attempts};
   const row=await this.rows.findOne(filter,transactionOptions());if(!row)return false;
   const actor=await activeBusinessActor(repos,row.tenantId,row.recipientId);
   const allowed=!!actor&&await this.readable(repos,actor,row.resource,row.resourceId);
   // Claim, receipt, inbox projection and acknowledgement commit atomically.
   if(!(await this.rows.updateOne(filter,{$set:{state:allowed?'delivered':'suppressed',finishedAt:now}},transactionOptions())).modifiedCount)return false;
   if(!allowed)return true;
   const key={tenantId:row.tenantId,eventId:row.id,consumer:'workspace-inbox' as const};
   const receipt=await this.receipts.updateOne(key,{$setOnInsert:{...key,createdAt:now}},{...transactionOptions(),upsert:true});
   if(receipt.upsertedCount)await this.notices.insertOne({tenantId:row.tenantId,id:row.id,recipientId:row.recipientId,resource:row.resource,resourceId:row.resourceId,message:row.resource+' '+row.eventType,createdAt:now},transactionOptions());
   return true;
  });}catch{
   const attempts=candidate.attempts+1;
   await repos.transaction(async()=>{await this.rows.updateOne({tenantId:candidate.tenantId,id:candidate.id,state:'pending',attempts:candidate.attempts},{$set:{attempts,state:attempts>=8?'dead':'pending',availableAt:new Date(now.getTime()+Math.min(300,2**candidate.attempts)*1000)}},transactionOptions());});
   return true;
  }
 }
 async tick(repos:Repositories,now=new Date()){let count=0;for(let i=0;i<25;i++){if(!await this.processOne(repos,now))break;count++;}return count;}
 async inbox(actor:Principal,repos:Repositories){
  const rows=await this.notices.find({tenantId:actor.tenantId,recipientId:actor.userId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray();
  const items=[];for(const row of rows)if(await this.readable(repos,actor,row.resource,row.resourceId))items.push({id:row.id,message:row.message,resource:row.resource,resourceId:row.resourceId,createdAt:row.createdAt,readAt:row.readAt});return items;
 }
 async markRead(actor:Principal,repos:Repositories,id:string){
  const filter={tenantId:actor.tenantId,recipientId:actor.userId,id:{$eq:id}},row=await this.notices.findOne(filter,transactionOptions());
  if(!row||!await this.readable(repos,actor,row.resource,row.resourceId))throw new HttpError(404,'notification_not_found');
  await this.notices.updateOne(filter,{$set:{readAt:new Date()}},transactionOptions());return {read:true};
 }
 async dead(actor:Principal){if(!isBusinessAdmin(actor))throw new HttpError(403,'forbidden');return this.rows.find({tenantId:actor.tenantId,state:'dead'},{projection:{_id:0,tenantId:0}}).sort({availableAt:1,id:1}).limit(100).toArray();}
 async replay(actor:Principal,id:string){if(!isBusinessAdmin(actor)||!transactionOptions().session)throw new HttpError(403,'forbidden');const result=await this.rows.updateOne({tenantId:actor.tenantId,id:{$eq:id},state:'dead'},{$set:{state:'pending',attempts:0,availableAt:new Date()},$unset:{finishedAt:''}},transactionOptions());if(!result.modifiedCount)throw new HttpError(404,'event_not_found');return {replayed:true};}
}
