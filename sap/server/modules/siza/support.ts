import {activeBusinessActor} from './business-events.ts';
import attachmentRules from './support/support-attachment.cjs';
import {CustomerPortal} from './support/customer-portal.ts';
import {randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import {isBusinessAdmin,canBusiness,businessCatalog} from '../../../shared/business.ts';
import {ensureSla,slaView,supportMetadata,parseSlaSettings,defaultPolicies} from './support-sla.ts';
import rules from './closure-rules.cjs';
import {mergeEligible,validPriority} from './support/support-rules.mjs';
import type {SupportMeta} from './support-sla.ts';
interface Message {tenantId:string;id:string;ticketId:string;authorId:string;body:string;internal:boolean;createdAt:Date}
export class SupportRepository{
 readonly portal:CustomerPortal;readonly messages:Collection<Message>;readonly metadata:Collection<SupportMeta>;
 constructor(db:Db){this.portal=new CustomerPortal(db);this.messages=db.collection<Message>('sap_support_messages');this.metadata=supportMetadata(db);}
 async initialize(){await Promise.all([this.portal.initialize(),this.messages.createIndex({tenantId:1,ticketId:1,createdAt:1,id:1}),this.metadata.createIndex({tenantId:1,ticketId:1},{unique:true}),this.metadata.createIndex({tenantId:1,mergedInto:1}),this.metadata.createIndex({autoCheckAt:1,responseDueAt:1,ticketId:1}),this.metadata.createIndex({resolutionDueAt:1,autoEscalatedAt:1})]);}
 /** Automatic escalation preserves the existing SLA snapshot and uses the same
  * business fence as manual mutations; audit and recipient event are atomic. */
 async escalateOverdue(repos:Repositories,now=new Date()){
  const due={$or:[{firstResponseAt:{$exists:false},responseDueAt:{$lte:now}},{resolutionDueAt:{$lte:now}}]};
  const eligible={...due,pausedAt:null,mergedInto:{$exists:false},autoEscalatedAt:{$exists:false},resolvedAt:null,$and:[{$or:[{autoCheckAt:{$exists:false}},{autoCheckAt:{$lte:now}}]}]};
  const candidates=await this.metadata.find(eligible).sort({autoCheckAt:1,responseDueAt:1,ticketId:1}).limit(25).toArray();let count=0;
  for(const candidate of candidates){
   const changed=await repos.transaction(async()=>{
    await repos.business.fence(candidate.tenantId);
    const filter={tenantId:candidate.tenantId,ticketId:candidate.ticketId},meta=await this.metadata.findOne({...filter,...eligible},transactionOptions());if(!meta)return false;
    const ticket=await repos.business.rows.findOne({tenantId:meta.tenantId,resource:'tickets',id:meta.ticketId,state:{$in:['open','pending']}},transactionOptions());
    const recipient=ticket?await activeBusinessActor(repos,meta.tenantId,ticket.ownerId):null;
    if(!ticket||!recipient||!canBusiness(recipient,'tickets','read')||!await repos.business.entitlements.enabled(meta.tenantId,businessCatalog.tickets.capability)){
     await this.metadata.updateOne(filter,{$set:{autoCheckAt:new Date(now.getTime()+60000)}},transactionOptions());return false;
    }
    const result=await repos.business.rows.updateOne({tenantId:meta.tenantId,resource:'tickets',id:ticket.id,revision:ticket.revision},{$set:{'data.priority':'urgent',updatedAt:now.toISOString()},$inc:{revision:1}},transactionOptions());if(!result.modifiedCount)throw new HttpError(409,'revision_conflict');
    await this.metadata.updateOne(filter,{$set:{autoEscalatedAt:now},$push:{escalations:{priority:'urgent',reason:'SLA deadline exceeded',at:now}}},transactionOptions());
    const system:Principal={...recipient,userId:'system:siza-sla',sessionId:'sla-worker'};
    await repos.identity.record(system,'siza.support.sla_auto_escalated',ticket.id);
    await repos.business.events.append(system,'tickets',ticket.id,ticket.revision+1,'support.sla_auto_escalated',recipient.userId);return true;
   });if(changed)count++;
  }return count;
 }
 async details(actor:Principal,repos:Repositories,id:string){
  const ticket=await repos.business.get(actor,'tickets',id);
  const filter={tenantId:actor.tenantId,ticketId:{$eq:id}};
  const meta=await this.metadata.findOne(filter,{projection:{_id:0,tenantId:0}});
  const messages=await this.messages.find(filter,{projection:{_id:0,tenantId:0}}).sort({createdAt:1,id:1}).limit(500).toArray();
  const sources=await this.metadata.find({tenantId:actor.tenantId,mergedInto:id},{projection:{ticketId:1,_id:0}}).limit(20).toArray();
  const linked:string[]=[];
  for(const source of sources){try{const row=await repos.business.get(actor,'tickets',source.ticketId);if(row.ownerId===ticket.ownerId&&row.data.customerId===ticket.data.customerId&&(row.supportQueueId??null)===(ticket.supportQueueId??null))linked.push(row.id);}catch(e){if(!(e instanceof HttpError)||e.code!=='record_not_found')throw e;}}
  return {id:ticket.id,state:ticket.state,queueId:ticket.supportQueueId??null,ownerId:ticket.ownerId,tags:meta?.tags??[],firstResponseAt:meta?.firstResponseAt??null,escalations:meta?.escalations??[],messages,sla:slaView(meta,ticket),mergedInto:meta?.mergedInto??null,mergedSources:linked,rating:meta?.rating??null,attachments:meta?.attachments??[]};
 }
 async message(actor:Principal,repos:Repositories,id:string,body:string,internal:boolean){
  await repos.business.fence(actor.tenantId);const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(ticket.state==='closed')throw new HttpError(409,'ticket_closed');
  const sla=await ensureSla(this.metadata,actor.tenantId,ticket);
  if(sla.pausedAt&&!internal)throw new HttpError(409,'resume_sla_first');
  const row={tenantId:actor.tenantId,id:randomUUID(),ticketId:id,authorId:actor.userId,body,internal,createdAt:new Date()};
  await this.messages.insertOne(row,transactionOptions());
  const filter={tenantId:actor.tenantId,ticketId:id};
  if(!internal){const meta=await this.metadata.findOne(filter,transactionOptions());if(!meta?.firstResponseAt)await this.metadata.updateOne(filter,{$set:{firstResponseAt:row.createdAt},$setOnInsert:{...filter,tags:[]}},{...transactionOptions(),upsert:true});}
  return {id:row.id};
 }
 async tags(actor:Principal,repos:Repositories,id:string,tags:string[]){
  await repos.business.fence(actor.tenantId);const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(ticket.state==='closed')throw new HttpError(409,'ticket_closed');
  const filter={tenantId:actor.tenantId,ticketId:id};await this.metadata.updateOne(filter,{$set:{tags},$setOnInsert:filter},{...transactionOptions(),upsert:true});return {tags};
 }
 async escalate(actor:Principal,repos:Repositories,id:string,priority:string,reason:string){
  await repos.business.fence(actor.tenantId);const ticket=await repos.business.get(actor,'tickets',id,'write');
  const rank=['low','normal','high','urgent'];
  if(!validPriority(priority)||!['open','pending'].includes(ticket.state)||rank.indexOf(priority)<=rank.indexOf(String(ticket.data.priority)))throw new HttpError(409,'invalid_escalation');
  await repos.business.change(actor,'tickets',id,ticket.revision,{name:ticket.name,data:{...ticket.data,priority}});
  const filter={tenantId:actor.tenantId,ticketId:id};
  await this.metadata.updateOne(filter,{$push:{escalations:{priority,reason,at:new Date()}},$setOnInsert:{...filter,tags:[]}},{...transactionOptions(),upsert:true});
  return {priority};
 }
 async pause(actor:Principal,repos:Repositories,id:string,action:'pause'|'resume'){
  await repos.business.fence(actor.tenantId);
  const ticket=await repos.business.get(actor,'tickets',id,'write');
  const meta=await ensureSla(this.metadata,actor.tenantId,ticket);
  if(!['open','pending'].includes(ticket.state)||meta.mergedInto)throw new HttpError(409,'ticket_not_active');
  const now=new Date();
  if(action==='pause'){
   if(meta.pausedAt)throw new HttpError(409,'sla_already_paused');
   let snapshot:ReturnType<typeof rules.pauseSla>;try{snapshot=rules.pauseSla(now.getTime(),{first_response_at:meta.firstResponseAt,response_due_at:meta.responseDueAt,resolution_due_at:meta.resolutionDueAt,sla_calendar:meta.calendar??null});}catch{throw new HttpError(409,'sla_already_overdue');}
   await this.metadata.updateOne({tenantId:actor.tenantId,ticketId:id},{$set:{pausedAt:now,pauseSnapshot:snapshot}},transactionOptions());
  }else{
   if(!meta.pausedAt)throw new HttpError(409,'sla_not_paused');
   const elapsed=Math.max(0,now.getTime()-meta.pausedAt.getTime());
   const resumed=meta.pauseSnapshot?rules.resumeSla(now.getTime(),meta.pauseSnapshot):null;
   await this.metadata.updateOne({tenantId:actor.tenantId,ticketId:id},{$set:{pausedAt:null,pauseSnapshot:null,
    ...(!meta.firstResponseAt?{responseDueAt:new Date(resumed?.response??meta.responseDueAt!.getTime()+elapsed)}:{}),
    resolutionDueAt:new Date(resumed?.resolution??meta.resolutionDueAt!.getTime()+elapsed)}},transactionOptions());
  }
  return {action};
 }
 async merge(actor:Principal,repos:Repositories,sourceId:string,targetId:string){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'merge_admin_required');
  if(sourceId===targetId)throw new HttpError(409,'incompatible_merge');
  await repos.business.fence(actor.tenantId);
  const source=await repos.business.get(actor,'tickets',sourceId,'write'),target=await repos.business.get(actor,'tickets',targetId,'write');
  const sm=await ensureSla(this.metadata,actor.tenantId,source),tm=await ensureSla(this.metadata,actor.tenantId,target);
  if(sm.mergedInto===targetId)return {sourceId,targetId,replayed:true};
  const originalView=(row:typeof source,meta:typeof sm)=>({id:row.id,organization_id:actor.tenantId,customer_id:row.data.customerId,record_owner_id:row.ownerId,queue_id:row.supportQueueId??null,status:row.state,merged_into:meta.mergedInto??null});
  if(sm.pausedAt||tm.pausedAt||!mergeEligible(originalView(source,sm),originalView(target,tm)))throw new HttpError(409,'incompatible_merge');
  if(await this.metadata.countDocuments({tenantId:actor.tenantId,mergedInto:sourceId},transactionOptions()))throw new HttpError(409,'merge_chain_denied');
  if(await this.metadata.countDocuments({tenantId:actor.tenantId,mergedInto:targetId},transactionOptions())>=20)throw new HttpError(409,'merge_limit');
  const resolved=source.state==='resolved'?source:await repos.business.change(actor,'tickets',sourceId,source.revision,undefined,'resolved');
  await repos.business.change(actor,'tickets',sourceId,resolved.revision,undefined,'closed');
  await this.metadata.updateOne({tenantId:actor.tenantId,ticketId:sourceId},{$set:{mergedInto:targetId}},transactionOptions());
  return {sourceId,targetId,replayed:false};
 }
 async attach(actor:Principal,repos:Repositories,id:string,fileId:string,internal:boolean){
  await repos.business.fence(actor.tenantId);
  const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(ticket.state==='closed')throw new HttpError(409,'ticket_closed');
  const file=await repos.vaulta.download(actor,fileId);
  const meta=await ensureSla(this.metadata,actor.tenantId,ticket);
  const existing=meta.attachments?.find(x=>x.fileId===fileId);
  if(existing){if(existing.internal!==internal)throw new HttpError(409,'attachment_conflict');return existing;}
  if((meta.attachments?.length??0)>=20)throw new HttpError(409,'attachment_limit');
  const attachment={fileId,name:file.name,size:file.size,internal};
  await this.metadata.updateOne({tenantId:actor.tenantId,ticketId:id},{$push:{attachments:attachment}},transactionOptions());
  return attachment;
 }
 /** Original direct upload contract, stored through native Vaulta in the same transaction. */
 async uploadAttachment(actor:Principal,repos:Repositories,id:string,input:{filename:string;mime:string;contentBase64:string;internal:boolean}){
  if(!transactionOptions().session)throw new HttpError(409,'attachment_transaction_required');
  let proof:{bytes:number;digest:string};try{proof=attachmentRules.attachment(input);}catch{throw new HttpError(400,'invalid_attachment');}
  await repos.business.fence(actor.tenantId);
  const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(ticket.state==='closed')throw new HttpError(409,'ticket_closed');
  const meta=await ensureSla(this.metadata,actor.tenantId,ticket);
  if((meta.attachments?.length??0)>=20)throw new HttpError(409,'attachment_limit');
  // Store a distinct immutable object; the original safe display name is retained in metadata.
  const file=await repos.vaulta.create(actor,randomUUID()+'.'+input.filename.split('.').pop(),null,input.contentBase64);
  const attachment={fileId:file.id,name:input.filename,size:proof.bytes,internal:input.internal,mime:input.mime,digest:proof.digest};
  await this.metadata.updateOne({tenantId:actor.tenantId,ticketId:id},{$push:{attachments:attachment}},transactionOptions());
  return attachment;
 }
 async attachment(actor:Principal,repos:Repositories,id:string,fileId:string){
  await repos.business.get(actor,'tickets',id);
  const meta=await this.metadata.findOne({tenantId:actor.tenantId,ticketId:id},transactionOptions());
  const link=meta?.attachments?.find(x=>x.fileId===fileId);if(!link)throw new HttpError(404,'attachment_not_found');
  const file=await repos.vaulta.download(actor,fileId);
  if(link.digest){let actual:{bytes:number;digest:string};try{actual=attachmentRules.attachment({filename:link.name,mime:link.mime??'',contentBase64:file.base64});}catch{throw new HttpError(409,'attachment_integrity_conflict');}if(actual.digest!==link.digest||actual.bytes!==link.size)throw new HttpError(409,'attachment_integrity_conflict');}
  return {...file,name:link.name};
 }
 async recordRating(actor:Principal,repos:Repositories,id:string,score:number,comment:string){
  if(!Number.isInteger(score)||score<1||score>5||typeof comment!=='string'||comment.length>1000)throw new HttpError(400,'invalid_rating');
  await repos.business.fence(actor.tenantId);
  const ticket=await repos.business.get(actor,'tickets',id,'write');
  const meta=await ensureSla(this.metadata,actor.tenantId,ticket);
  if(!['resolved','closed'].includes(ticket.state)||meta.mergedInto||meta.rating)throw new HttpError(409,'rating_not_available');
  const rating={score,comment,recordedBy:actor.userId,at:new Date()};
  await this.metadata.updateOne({tenantId:actor.tenantId,ticketId:id},{$set:{rating}},transactionOptions());
  return rating;
 }
 async assign(actor:Principal,repos:Repositories,id:string,userId:string,revision:number){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'assignment_admin_required');
  await repos.business.fence(actor.tenantId);
  const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(!['open','pending'].includes(ticket.state))throw new HttpError(409,'ticket_not_active');
  if(await this.metadata.countDocuments({tenantId:actor.tenantId,mergedInto:id},transactionOptions()))throw new HttpError(409,'merged_ticket_assignment_denied');
  const member=(await repos.identity.members(actor.tenantId)).find(m=>m.active&&m.userId===userId);
  if(!member||!canBusiness({...member,sessionId:''},'tickets','write')||(ticket.supportQueueId&&!ticket.supportQueueMembers?.includes(userId)&&!isBusinessAdmin({...member,sessionId:''})))throw new HttpError(400,'invalid_assignee');
  if(ticket.revision!==revision)throw new HttpError(409,'revision_conflict');
  const changed=await repos.business.rows.updateOne({tenantId:actor.tenantId,resource:'tickets',id,revision},{$set:{ownerId:userId,updatedAt:new Date().toISOString()},$inc:{revision:1}},transactionOptions());
  if(!changed.modifiedCount)throw new HttpError(409,'revision_conflict');
  return {id,ownerId:userId,revision:revision+1};
 }
 async queues(actor:Principal,repos:Repositories){
  repos.business.authorize(actor,'tickets','read');
  const items=await repos.business.supportQueues.find({tenantId:actor.tenantId,...(isBusinessAdmin(actor)?{}:{memberIds:actor.userId})},{projection:{_id:0,tenantId:0},...transactionOptions()}).sort({name:1,id:1}).limit(100).toArray();
  const routes=isBusinessAdmin(actor)?await repos.business.supportRoutes.find({tenantId:actor.tenantId},{projection:{_id:0,tenantId:0},...transactionOptions()}).toArray():[];
  return {items,routes};
 }
 async saveQueue(actor:Principal,repos:Repositories,name:string,memberIds:string[],id?:string,revision?:number){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'queue_admin_required');
  await repos.business.fence(actor.tenantId);
  const eligible=(await repos.identity.members(actor.tenantId)).filter(m=>m.active&&canBusiness({...m,sessionId:''},'tickets','read'));
  if(memberIds.some(x=>!eligible.some(m=>m.userId===x)))throw new HttpError(400,'invalid_queue_member');
  const queues=repos.business.supportQueues;
  if(await queues.findOne({tenantId:actor.tenantId,name,...(id?{id:{$ne:id}}:{})},transactionOptions()))throw new HttpError(409,'queue_name_conflict');
  if(!id){
   if(await queues.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'queue_limit');
   const row={tenantId:actor.tenantId,id:randomUUID(),name,memberIds,revision:1};
   await queues.insertOne(row,transactionOptions());
   return {id:row.id,revision:1};
  }
  const queue=await queues.findOne({tenantId:actor.tenantId,id},transactionOptions());
  if(!queue)throw new HttpError(404,'queue_not_found');
  if(queue.revision!==revision)throw new HttpError(409,'revision_conflict');
  const filter={tenantId:actor.tenantId,resource:'tickets' as const,supportQueueId:id};
  if(await repos.business.rows.countDocuments(filter,transactionOptions())>5000)throw new HttpError(409,'queue_update_limit');
  await queues.updateOne({tenantId:actor.tenantId,id,revision},{$set:{name,memberIds},$inc:{revision:1}},transactionOptions());
  await repos.business.rows.updateMany(filter,{$set:{supportQueueMembers:memberIds},$inc:{revision:1}},transactionOptions());
  return {id,revision:queue.revision+1};
 }
 async route(actor:Principal,repos:Repositories,priority:string,queueId:string|null){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'queue_admin_required');
  await repos.business.fence(actor.tenantId);
  const filter={tenantId:actor.tenantId,priority};
  if(queueId===null)await repos.business.supportRoutes.deleteOne(filter,transactionOptions());
  else{
   if(!await repos.business.supportQueues.findOne({tenantId:actor.tenantId,id:queueId},transactionOptions()))throw new HttpError(404,'queue_not_found');
   await repos.business.supportRoutes.updateOne(filter,{$set:{queueId},$setOnInsert:filter},{...transactionOptions(),upsert:true});
  }
  return {priority,queueId};
 }
 async moveQueue(actor:Principal,repos:Repositories,id:string,queueId:string|null,revision:number){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'queue_admin_required');
  await repos.business.fence(actor.tenantId);
  const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(ticket.revision!==revision)throw new HttpError(409,'revision_conflict');
  if(!['open','pending'].includes(ticket.state)||await this.metadata.countDocuments({tenantId:actor.tenantId,mergedInto:id},transactionOptions()))throw new HttpError(409,'queue_move_denied');
  const queue=queueId===null?null:await repos.business.supportQueues.findOne({tenantId:actor.tenantId,id:queueId},transactionOptions());
  if(queueId!==null&&!queue)throw new HttpError(404,'queue_not_found');
  await repos.business.rows.updateOne({tenantId:actor.tenantId,resource:'tickets',id,revision},{$set:{supportQueueId:queueId,supportQueueMembers:queue?.memberIds??[],updatedAt:new Date().toISOString()},$inc:{revision:1}},transactionOptions());
  return {id,queueId,revision:revision+1};
 }
 async getSlaSettings(actor:Principal,repos:Repositories){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'sla_admin_required');
  const row=await repos.business.slaSettings.findOne({tenantId:actor.tenantId},transactionOptions());
  return {calendar:row?.calendar??null,policies:row?.policies??defaultPolicies};
 }
 async saveSlaSettings(actor:Principal,repos:Repositories,input:unknown){
  if(!isBusinessAdmin(actor))throw new HttpError(403,'sla_admin_required');
  await repos.business.fence(actor.tenantId);
  const settings=parseSlaSettings(input);
  await repos.business.slaSettings.replaceOne({tenantId:actor.tenantId},{tenantId:actor.tenantId,...settings},{...transactionOptions(),upsert:true});
  return settings;
 }
}
