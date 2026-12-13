import {randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
interface Message {tenantId:string;id:string;ticketId:string;authorId:string;body:string;internal:boolean;createdAt:Date}
interface Meta {tenantId:string;ticketId:string;tags:string[];firstResponseAt?:Date;escalations?:Array<{priority:string;reason:string;at:Date}>}
export class SupportRepository{
 readonly messages:Collection<Message>;readonly metadata:Collection<Meta>;
 constructor(db:Db){this.messages=db.collection<Message>('sap_support_messages');this.metadata=db.collection<Meta>('sap_support_metadata');}
 async initialize(){await Promise.all([this.messages.createIndex({tenantId:1,ticketId:1,createdAt:1,id:1}),this.metadata.createIndex({tenantId:1,ticketId:1},{unique:true})]);}
 async details(actor:Principal,repos:Repositories,id:string){
  const ticket=await repos.business.get(actor,'tickets',id);
  const filter={tenantId:actor.tenantId,ticketId:{$eq:id}};
  const meta=await this.metadata.findOne(filter,{projection:{_id:0,tenantId:0}});
  const messages=await this.messages.find(filter,{projection:{_id:0,tenantId:0}}).sort({createdAt:1,id:1}).limit(500).toArray();
  return {id:ticket.id,state:ticket.state,tags:meta?.tags??[],firstResponseAt:meta?.firstResponseAt??null,escalations:meta?.escalations??[],messages};
 }
 async message(actor:Principal,repos:Repositories,id:string,body:string,internal:boolean){
  await repos.business.fence(actor.tenantId);const ticket=await repos.business.get(actor,'tickets',id,'write');
  if(ticket.state==='closed')throw new HttpError(409,'ticket_closed');
  const row={tenantId:actor.tenantId,id:randomUUID(),ticketId:id,authorId:actor.userId,body,internal,createdAt:new Date()};
  await this.messages.insertOne(row,transactionOptions());
  const filter={tenantId:actor.tenantId,ticketId:id};
  if(!internal){const meta=await this.metadata.findOne(filter,transactionOptions());if(!meta?.firstResponseAt)await this.metadata.updateOne(filter,{$set:{firstResponseAt:row.createdAt},$setOnInsert:{...filter,tags:[]}},{...transactionOptions(),upsert:true});}
  return {id:row.id};
 }
 async tags(actor:Principal,repos:Repositories,id:string,tags:string[]){
  await repos.business.fence(actor.tenantId);await repos.business.get(actor,'tickets',id,'write');
  const filter={tenantId:actor.tenantId,ticketId:id};await this.metadata.updateOne(filter,{$set:{tags},$setOnInsert:filter},{...transactionOptions(),upsert:true});return {tags};
 }
 async escalate(actor:Principal,repos:Repositories,id:string,priority:string,reason:string){
  await repos.business.fence(actor.tenantId);const ticket=await repos.business.get(actor,'tickets',id,'write');
  const rank=['low','normal','high','urgent'];
  if(!['open','pending'].includes(ticket.state)||rank.indexOf(priority)<=rank.indexOf(String(ticket.data.priority)))throw new HttpError(409,'invalid_escalation');
  await repos.business.change(actor,'tickets',id,ticket.revision,{name:ticket.name,data:{...ticket.data,priority}});
  const filter={tenantId:actor.tenantId,ticketId:id};
  await this.metadata.updateOne(filter,{$push:{escalations:{priority,reason,at:new Date()}},$setOnInsert:{...filter,tags:[]}},{...transactionOptions(),upsert:true});
  return {priority};
 }
}
