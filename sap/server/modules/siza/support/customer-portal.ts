import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {validName} from '../../../../shared/validation.ts';
import {portalTicket,customerMessage} from './support-rules.mjs';
type Link={tenantId:string;userId:string;customerId:string;revision:number;revoked:boolean};
const admin=(a:Principal)=>{if(!['owner','admin'].includes(a.role))throw new HttpError(403,'forbidden');};
export class CustomerPortal{
 readonly links:Collection<Link>;
 constructor(db:Db){this.links=db.collection<Link>('sap_support_customer_links');}
 async initialize(){await this.links.createIndex({tenantId:1,userId:1},{unique:true});}
 async bind(actor:Principal,repos:Repositories,userId:string,customerId:string,expected:number){
 admin(actor);await repos.business.fence(actor.tenantId);
 if(!(await repos.identity.members(actor.tenantId)).some(m=>m.userId===userId&&m.active&&m.role==='viewer'))throw new HttpError(400,'portal_viewer_required');
 const customer=await repos.business.get(actor,'customers',customerId);if(['cancelled','disqualified','archived'].includes(customer.state))throw new HttpError(409,'customer_inactive');
 const filter={tenantId:actor.tenantId,userId},prior=await this.links.findOne(filter,transactionOptions());if((prior?.revision??0)!==expected)throw new HttpError(409,'portal_link_revision_conflict');
 const row:Link={...filter,customerId,revision:expected+1,revoked:false};if(prior){const r=await this.links.replaceOne({...filter,revision:expected},row,transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'portal_link_revision_conflict');}else await this.links.insertOne(row,transactionOptions());return {userId,customerId,revision:row.revision};
 }
 async revoke(actor:Principal,repos:Repositories,userId:string,revision:number){admin(actor);await repos.business.fence(actor.tenantId);const r=await this.links.updateOne({tenantId:actor.tenantId,userId:{$eq:userId},revision,revoked:false},{$set:{revoked:true},$inc:{revision:1}},transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'portal_link_revision_conflict');return {userId,revoked:true};}
 async customer(actor:Principal,repos:Repositories){
 if(actor.role!=='viewer')throw new HttpError(403,'portal_viewer_required');
 const link=await this.links.findOne({tenantId:actor.tenantId,userId:actor.userId,revoked:false},transactionOptions());if(!link)throw new HttpError(403,'portal_link_required');
 const customer=await repos.business.rows.findOne({tenantId:actor.tenantId,resource:'customers',id:link.customerId,state:{$nin:['cancelled','disqualified','archived']}},transactionOptions());if(!customer)throw new HttpError(403,'portal_link_required');return link.customerId;
 }
 async ticket(actor:Principal,repos:Repositories,id:string){
 if(!validName(id))throw new HttpError(400,'invalid_ticket');
 const customerId=await this.customer(actor,repos),row=await repos.business.rows.findOne({tenantId:actor.tenantId,resource:'tickets',id:{$eq:id},'data.customerId':customerId},transactionOptions());if(!row)throw new HttpError(404,'ticket_not_found');return row;
 }
 async list(actor:Principal,repos:Repositories){
 const customerId=await this.customer(actor,repos);
 const rows=await repos.business.rows.find({tenantId:actor.tenantId,resource:'tickets','data.customerId':customerId},transactionOptions()).sort({updatedAt:-1,id:1}).limit(100).toArray();
 return {items:rows.map(r=>portalTicket({id:r.id,subject:r.name,status:r.state,priority:r.data.priority,created_at:null,resolved_at:['resolved','closed'].includes(r.state)?r.updatedAt:null}))};
 }
 async detail(actor:Principal,repos:Repositories,id:string){
 const row=await this.ticket(actor,repos,id),meta=await repos.support.metadata.findOne({tenantId:actor.tenantId,ticketId:id},transactionOptions());
 const messages=await repos.support.messages.find({tenantId:actor.tenantId,ticketId:id,internal:false},transactionOptions()).sort({createdAt:1,id:1}).limit(500).toArray();
 return {ticket:portalTicket({id:row.id,subject:row.name,status:row.state,priority:row.data.priority,created_at:null,resolved_at:meta?.resolvedAt??null}),messages:messages.map(m=>customerMessage({id:m.id,body:m.body,created_at:m.createdAt})),rating:meta?.rating?{score:meta.rating.score,comment:meta.rating.comment}:null};
 }
 async message(actor:Principal,repos:Repositories,id:string,body:string){
 await repos.business.fence(actor.tenantId);const row=await this.ticket(actor,repos,id),meta=await repos.support.metadata.findOne({tenantId:actor.tenantId,ticketId:id},transactionOptions());if(!['open','pending'].includes(row.state)||meta?.mergedInto)throw new HttpError(409,'ticket_not_active');
 if(await repos.support.messages.countDocuments({tenantId:actor.tenantId,ticketId:id},transactionOptions())>=500)throw new HttpError(409,'ticket_message_limit');
 const m={tenantId:actor.tenantId,id:randomUUID(),ticketId:id,authorId:actor.userId,body,internal:false,createdAt:new Date()};await repos.support.messages.insertOne(m,transactionOptions());return customerMessage({id:m.id,body:m.body,created_at:m.createdAt});
 }
 async rate(actor:Principal,repos:Repositories,id:string,score:number,comment:string){
 await repos.business.fence(actor.tenantId);const row=await this.ticket(actor,repos,id);if(!['resolved','closed'].includes(row.state))throw new HttpError(409,'rating_not_available');
 const filter={tenantId:actor.tenantId,ticketId:id},meta=await repos.support.metadata.findOne(filter,transactionOptions());if(!meta||meta.mergedInto||meta.rating)throw new HttpError(409,'rating_not_available');
 const r=await repos.support.metadata.updateOne({...filter,rating:{$exists:false}},{$set:{rating:{score,comment,recordedBy:actor.userId,at:new Date()}}},transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'rating_not_available');return {score,comment};
 }
}
