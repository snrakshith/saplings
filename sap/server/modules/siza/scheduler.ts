import { randomUUID } from 'node:crypto';
import type { Db, Collection } from 'mongodb';
import type { Principal } from '../../../shared/identity.ts';
import {workspaceCapability,canWorkspace} from '../../../shared/workspace-access.ts';
import {requireWorkspace} from './workspace-access.ts';
import { permits } from '../../../shared/identity.ts';
import { transactionOptions } from '../../db/transaction.ts';
import type { Repositories } from '../../db/contracts.ts';
import { HttpError } from '../../app/errors.ts';

export type JobKind = 'publish' | 'remind';
export interface Job { tenantId: string; id: string; actorId: string; kind: JobKind; feature: 'content-studio' | 'task-master' | 'web-builder' | 'cms'; targetId: string; revision: number; dueAt: Date; state: 'pending' | 'done' | 'cancelled' | 'stale'; createdAt: Date; finishedAt?: Date }
interface Notification { tenantId: string; id: string; recipientId: string; taskId: string; message: string; createdAt: Date; readAt?: Date }
const present = ({id,kind,feature,targetId,revision,dueAt,state,createdAt,finishedAt}:Job)=>({id,kind,feature,targetId,revision,dueAt,state,createdAt,finishedAt});
export class SizaScheduler {
  readonly jobs: Collection<Job>;
  readonly notices: Collection<Notification>;
  constructor(db:Db){this.jobs=db.collection<Job>('sap_siza_jobs');this.notices=db.collection<Notification>('sap_siza_notifications');}
  async initialize(){
    await Promise.all([
      this.jobs.createIndex({tenantId:1,id:1},{unique:true}),
      this.jobs.createIndex({state:1,dueAt:1,id:1}),
      this.jobs.createIndex({tenantId:1,kind:1,targetId:1,revision:1},{unique:true,partialFilterExpression:{state:'pending'}}),
      this.notices.createIndex({tenantId:1,recipientId:1,createdAt:-1}),
      this.notices.createIndex({tenantId:1,id:1},{unique:true}),
    ]);
  }
  async enqueue(actor:Principal, repos:Repositories, input:Pick<Job,'kind'|'feature'|'targetId'|'revision'|'dueAt'>){
    const cap=workspaceCapability(input.feature);if(cap)await requireWorkspace(repos,actor,cap,'write');
    const target=await repos.siza.get(actor.tenantId,input.feature,input.targetId);
    if(!target||target.revision!==input.revision)throw new HttpError(409,'revision_conflict');
    if(input.kind==='publish' && !((input.feature==='content-studio' && target.state==='review')||(['cms','web-builder'].includes(input.feature)&&target.state==='draft')))throw new HttpError(409,'invalid_publication');
    if(input.kind==='remind'&&(input.feature!=='task-master'||target.state==='done'||typeof target.data.assigneeId!=='string'))throw new HttpError(409,'invalid_reminder');
    if(input.kind==='publish')await repos.siza.workspace.requireApproval(actor.tenantId,target);
    const row:Job={...input,tenantId:actor.tenantId,actorId:actor.userId,id:randomUUID(),state:'pending',createdAt:new Date()};
    try{await this.jobs.insertOne(row,transactionOptions());}catch(e){if(typeof e==='object'&&e&&'code'in e&&e.code===11000)throw new HttpError(409,'already_scheduled');throw e;}
    return present(row);
  }
  async list(actor:Principal){return (await this.jobs.find({tenantId:actor.tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(present);}
  async cancel(actor:Principal,id:string){
    const row=await this.jobs.findOneAndUpdate({tenantId:actor.tenantId,id:{$eq:id},state:'pending',...(['owner','admin'].includes(actor.role)?{}:{actorId:actor.userId})},{$set:{state:'cancelled',finishedAt:new Date()}},{...transactionOptions(),returnDocument:'after'});
    if(!row)throw new HttpError(404,'job_not_found');return present(row);
  }
  async inbox(actor:Principal){return (await this.notices.find({tenantId:actor.tenantId,recipientId:actor.userId},{projection:{_id:0,tenantId:0,recipientId:0}}).sort({createdAt:-1,id:1}).limit(100).toArray());}
  async markRead(actor:Principal,id:string){
    const changed=await this.notices.updateOne({tenantId:actor.tenantId,recipientId:actor.userId,id:{$eq:id}},{$set:{readAt:new Date()}},transactionOptions());
    if(!changed.matchedCount)throw new HttpError(404,'notification_not_found');
    return {read:true};
  }
  async tick(repos:Repositories, now=new Date()){
    const jobs=await this.jobs.find({state:'pending',dueAt:{$lte:now}}).sort({dueAt:1,id:1}).limit(25).toArray();
    let processed=0;
    for(const candidate of jobs){
      await repos.transaction(async()=>{
        const row=await this.jobs.findOne({tenantId:candidate.tenantId,id:candidate.id,state:'pending',dueAt:{$lte:now}},transactionOptions());
        if(!row)return;
        const tenant=await repos.identity.tenantStatus(row.tenantId);

        const members=await repos.identity.members(row.tenantId);
        const member=members.find(m=>m.userId===row.actorId&&m.active);
        const actor:Principal={tenantId:row.tenantId,userId:row.actorId,email:member?.email??'',role:member?.role??'viewer',businessGrants:member?.businessGrants,sessionId:'scheduled-job'};
        const target=await repos.siza.get(row.tenantId,row.feature,row.targetId);
        const cap=workspaceCapability(row.feature),workspaceAllowed=!cap||canWorkspace(actor,cap,'write')&&await repos.business.entitlements.enabled(row.tenantId,cap);
        const valid=tenant.active&&!!member&&permits(member.role,'write')&&workspaceAllowed&&!!target&&target.revision===row.revision;
        const recipient=target?.data.assigneeId;
        const canPublish=valid&&row.kind==='publish'&&((row.feature==='content-studio'&&target?.state==='review')||(['cms','web-builder'].includes(row.feature)&&target?.state==='draft'));
        const canRemind=valid&&row.kind==='remind'&&target?.state!=='done'&&typeof recipient==='string'&&members.some(m=>m.userId===recipient&&m.active);
        const state=canPublish||canRemind?'done':'stale';
        // Claim and effects share a transaction. Retried or concurrent workers cannot duplicate a delivery.
        const changed=await this.jobs.updateOne({tenantId:row.tenantId,id:row.id,state:'pending'},{$set:{state,finishedAt:now}},transactionOptions());
        if(!changed.modifiedCount)return;
        if(canPublish)await repos.siza.transition(actor,row.feature,row.targetId,row.revision,'published');
        if(canRemind)await this.notices.insertOne({tenantId:row.tenantId,id:row.id,recipientId:String(recipient),taskId:row.targetId,message:'Task reminder: '+target!.name,createdAt:now},transactionOptions());
        await repos.identity.record(actor,'siza.job.'+state,row.id);
        processed++;
      });
    }
    return processed;
  }
}
