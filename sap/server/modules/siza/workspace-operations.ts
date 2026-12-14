import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {SizaRecord,FeatureId} from '../../../shared/siza.ts';
import type {JsonObject} from '../../../shared/contracts.ts';
import {jsonObject,validName} from '../../../shared/validation.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type TaskProject={tenantId:string;id:string;name:string;description:string;owner:string;members:string[];state:'active'|'archived';revision:number;updatedAt:string};
type Review={tenantId:string;feature:FeatureId;id:string;recordRevision:number;requester:string;state:'pending'|'approved'|'rejected';reviewer?:string;comment?:string;at:string};
type Account={tenantId:string;projectId:string;environment:string;account:string;revision:number;active:boolean;attributes:Record<string,string>;expiresAt:number|null;poc:{name:string;escalationMail:string;oncallId:string}};
type Fence={tenantId:string;version:number};
const admin=(a:Principal)=>['owner','admin'].includes(a.role);
const rev=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const short=(x:unknown,max=120):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const view=<T extends {tenantId:string}>(x:T)=>{const {tenantId:_t,...rest}=x;return rest;};
export class WorkspaceOperations{
 readonly projects:Collection<TaskProject>;readonly reviews:Collection<Review>;readonly accounts:Collection<Account>;readonly fences:Collection<Fence>;
 constructor(db:Db){this.projects=db.collection<TaskProject>('sap_siza_task_projects');this.reviews=db.collection<Review>('sap_siza_content_reviews');this.accounts=db.collection<Account>('sap_siza_dcs_accounts');this.fences=db.collection<Fence>('sap_siza_workspace_fences');}
 async initialize(){await Promise.all([this.projects.createIndex({tenantId:1,id:1},{unique:true}),this.reviews.createIndex({tenantId:1,feature:1,id:1,recordRevision:1},{unique:true}),this.accounts.createIndex({tenantId:1,projectId:1,environment:1,account:1},{unique:true}),this.fences.createIndex({tenantId:1},{unique:true})]);}
 async fence(tenantId:string){if(!transactionOptions().session)throw Error('Workspace mutations require transaction');await this.fences.updateOne({tenantId},{$inc:{version:1},$setOnInsert:{tenantId}},{...transactionOptions(),upsert:true});}
 async listProjects(actor:Principal){return (await this.projects.find({tenantId:actor.tenantId},transactionOptions()).sort({name:1,id:1}).limit(100).toArray()).map(view);}
 async saveProject(actor:Principal,raw:unknown,activeMember:(id:string)=>Promise<boolean>,openTasks:(id:string)=>Promise<boolean>,assignedOutside:(id:string,members:string[])=>Promise<boolean>=async()=>false){
 if(!jsonObject(raw)||!short(raw.name)||typeof raw.description!=='string'||raw.description.length>2000||!validName(raw.owner)||!Array.isArray(raw.members)||raw.members.length>100||!raw.members.every(validName)||!['active','archived'].includes(String(raw.state))||!rev(raw.expectedRevision)||raw.id!==undefined&&!validName(raw.id))throw new HttpError(400,'invalid_task_project');
 await this.fence(actor.tenantId);const id=typeof raw.id==='string'?raw.id:randomUUID(),filter={tenantId:actor.tenantId,id},old=await this.projects.findOne(filter,transactionOptions());if((old?.revision??0)!==raw.expectedRevision||!old&&raw.id!==undefined)throw new HttpError(409,'task_project_revision_conflict');
 if(old&&!admin(actor)&&old.owner!==actor.userId||!old&&!admin(actor)&&raw.owner!==actor.userId||old&&old.owner!==raw.owner&&!admin(actor))throw new HttpError(403,'forbidden');
 const members=[...new Set([raw.owner,...raw.members as string[]])];for(const member of members)if(!await activeMember(member))throw new HttpError(400,'invalid_task_project_member');
 if(old&&await assignedOutside(id,members))throw new HttpError(409,'task_project_member_in_use');
 if(raw.state==='archived'&&await openTasks(id))throw new HttpError(409,'task_project_has_open_tasks');
 if(!old&&await this.projects.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'task_project_limit');
 const row:TaskProject={...filter,name:raw.name.trim(),description:raw.description,owner:raw.owner,members,state:raw.state as TaskProject['state'],revision:raw.expectedRevision+1,updatedAt:new Date().toISOString()};if(old){const r=await this.projects.replaceOne({...filter,revision:old.revision},row,transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'task_project_revision_conflict');}else await this.projects.insertOne(row,transactionOptions());return view(row);
 }
 async validateTask(actor:Principal,data:JsonObject){if(data.projectId===undefined)return;await this.fence(actor.tenantId);if(!validName(data.projectId))throw new HttpError(400,'invalid_task_project');const p=await this.projects.findOne({tenantId:actor.tenantId,id:data.projectId,state:'active'},transactionOptions());if(!p||!admin(actor)&&!p.members.includes(actor.userId))throw new HttpError(409,'task_project_unavailable');if(data.assigneeId!==undefined&&!p.members.includes(String(data.assigneeId)))throw new HttpError(409,'task_assignee_outside_project');}
 async review(actor:Principal,record:SizaRecord,action:unknown,comment:unknown){
 if(!['cms','content-studio','web-builder','lms'].includes(record.feature)||record.data.approvalRequired!==true||!['draft','review'].includes(record.state)||!['request','approve','reject'].includes(String(action))||typeof comment!=='string'||comment.length>2000)throw new HttpError(400,'invalid_content_review');
 await this.fence(actor.tenantId);const filter={tenantId:actor.tenantId,feature:record.feature,id:record.id,recordRevision:record.revision},prior=await this.reviews.findOne(filter,transactionOptions());
 if(action==='request'){if(prior)throw new HttpError(409,'content_review_exists');const row:Review={...filter,requester:actor.userId,state:'pending',at:new Date().toISOString(),comment};await this.reviews.insertOne(row,transactionOptions());return view(row);}
 if(!admin(actor)||!prior||prior.state!=='pending'||prior.requester===actor.userId||record.updatedBy===actor.userId)throw new HttpError(409,'independent_content_review_required');
 const row=await this.reviews.findOneAndUpdate({...filter,state:'pending'},{$set:{state:action==='approve'?'approved':'rejected',reviewer:actor.userId,comment,at:new Date().toISOString()}},{...transactionOptions(),returnDocument:'after'});if(!row)throw new HttpError(409,'content_review_conflict');return view(row);
 }
 async reviewsFor(tenantId:string,feature:FeatureId,id:string){return (await this.reviews.find({tenantId,feature,id},transactionOptions()).sort({recordRevision:-1}).limit(100).toArray()).map(view);}
 async requireApproval(tenantId:string,record:SizaRecord){if(record.data.approvalRequired!==true)return;await this.fence(tenantId);if(!await this.reviews.findOne({tenantId,feature:record.feature,id:record.id,recordRevision:record.revision,state:'approved'},transactionOptions()))throw new HttpError(409,'content_approval_required');}
 async listAccounts(tenantId:string,projectId:string,environment:string){return (await this.accounts.find({tenantId,projectId,environment},transactionOptions()).sort({account:1}).limit(200).toArray()).map(view);}
 async saveAccount(actor:Principal,raw:unknown){
 if(!admin(actor))throw new HttpError(403,'forbidden');
 if(!jsonObject(raw)||!validName(raw.projectId)||!['development','staging','production'].includes(String(raw.environment))||!validName(raw.account)||!rev(raw.expectedRevision)||typeof raw.active!=='boolean'||!jsonObject(raw.attributes)||Object.keys(raw.attributes).length>30||!Object.entries(raw.attributes).every(([k,v])=>validName(k)&&typeof v==='string'&&v.length<=256)||raw.expiresAt!==null&&(!rev(raw.expiresAt)||raw.expiresAt<=Date.now())||!jsonObject(raw.poc)||typeof raw.poc.name!=='string'||raw.poc.name.length>120||typeof raw.poc.escalationMail!=='string'||raw.poc.escalationMail.length>254||typeof raw.poc.oncallId!=='string'||raw.poc.oncallId.length>120)throw new HttpError(400,'invalid_dcs_account');
 await this.fence(actor.tenantId);const filter={tenantId:actor.tenantId,projectId:raw.projectId,environment:String(raw.environment),account:raw.account},prior=await this.accounts.findOne(filter,transactionOptions());if((prior?.revision??0)!==raw.expectedRevision)throw new HttpError(409,'dcs_account_revision_conflict');if(!prior&&await this.accounts.countDocuments({tenantId:actor.tenantId},transactionOptions())>=1000)throw new HttpError(409,'dcs_account_limit');
 const row:Account={...filter,revision:raw.expectedRevision+1,active:raw.active,attributes:raw.attributes as Record<string,string>,expiresAt:raw.expiresAt as number|null,poc:{name:raw.poc.name,escalationMail:raw.poc.escalationMail,oncallId:raw.poc.oncallId}};if(prior){const r=await this.accounts.replaceOne({...filter,revision:prior.revision},row,transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'dcs_account_revision_conflict');}else await this.accounts.insertOne(row,transactionOptions());return view(row);
 }
 async accountContext(tenantId:string,record:SizaRecord,account:string,supplied:Record<string,string>){
 if(record.data.requireRegisteredAccount!==true)return supplied;
 const row=await this.accounts.findOne({tenantId,projectId:String(record.data.projectId??'default'),environment:String(record.data.environment??'development'),account,active:true,$or:[{expiresAt:null},{expiresAt:{$gt:Date.now()}}]},transactionOptions());return row?row.attributes:null;
 }
}
