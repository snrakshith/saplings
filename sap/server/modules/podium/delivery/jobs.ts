import {MAX_JOB_ATTEMPTS,leaseExhausted} from '../../../app/job-lease.ts';
import {randomUUID} from 'node:crypto';
import {retryDelay} from '../../../app/job-retry.ts';
import {isEnvironment} from '../../../../shared/podium/environments.ts';
import type {Collection,Db} from 'mongodb';
import type {RuntimeScope} from '../../../../shared/podium/delivery/index.ts';
import type {Principal} from '../../../../shared/identity.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {jsonObject,validName} from '../../../../shared/validation.ts';
type Job=RuntimeScope&{id:string;operationId:string;operationRevision:number;actorId:string;state:'queued'|'running'|'succeeded'|'failed'|'cancelled';revision:number;attempts:number;availableAt:number;claim?:string;leaseUntil?:number;error?:string;createdAt:number;updatedAt:number};
const view=({tenantId:_t,claim:_c,...row}:Job)=>({...row,mode:'fixture'});
export class DeliveryJobs{
 readonly rows:Collection<Job>;
 constructor(db:Db){this.rows=db.collection('sap_podium_delivery_jobs');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,projectId:1,environment:1,operationId:1},{unique:true}),this.rows.createIndex({state:1,availableAt:1,leaseUntil:1})]);}
 private async auth(scope:RuntimeScope,actor:Principal,repos:Repositories){if(!(await repos.podiumGovernance.teams.access(scope,actor)).admin)throw new HttpError(403,'project_admin_required');}
 async list(scope:RuntimeScope){return (await this.rows.find(scope,transactionOptions()).sort({updatedAt:-1,id:1}).limit(200).toArray()).map(view);}
 async enqueue(scope:RuntimeScope,actor:Principal,raw:unknown,repos:Repositories){
  if(!jsonObject(raw)||!validName(raw.id)||raw.confirm!==raw.id||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<1)throw new HttpError(400,'invalid_delivery_job');
  await this.auth(scope,actor,repos);await repos.podiumDelivery.fence(scope);
  const filter={...scope,operationId:raw.id},old=await this.rows.findOne(filter,transactionOptions());
  if(old){if(old.operationRevision!==raw.revision||old.actorId!==actor.userId)throw new HttpError(409,'delivery_job_conflict');return view(old);}
  const operation=await repos.podiumDelivery.rows.findOne({...scope,id:raw.id,status:'approved',revision:raw.revision,approvedBy:actor.userId},transactionOptions());if(!operation)throw new HttpError(409,'delivery_not_approved');
  if(await this.rows.countDocuments(scope,transactionOptions())>=200)throw new HttpError(409,'delivery_job_limit');
  const now=Date.now(),job:Job={...filter,id:randomUUID(),operationRevision:raw.revision,actorId:actor.userId,state:'queued',revision:1,attempts:0,availableAt:now,createdAt:now,updatedAt:now};await this.rows.insertOne(job,transactionOptions());return view(job);
 }
 async change(scope:RuntimeScope,actor:Principal,raw:unknown,action:'cancel'|'retry',repos:Repositories){
  await this.auth(scope,actor,repos);await repos.podiumDelivery.fence(scope);
  if(!jsonObject(raw)||!validName(raw.id)||!Number.isSafeInteger(raw.revision))throw new HttpError(400,'invalid_delivery_job');
  const old=await this.rows.findOne({...scope,id:raw.id,revision:Number(raw.revision),state:action==='cancel'?'queued':'failed'},transactionOptions());if(!old||old.actorId!==actor.userId)throw new HttpError(409,'delivery_job_conflict');
  if(action==='retry'&&!await repos.podiumDelivery.rows.findOne({...scope,id:old.operationId,status:'approved',revision:old.operationRevision,approvedBy:actor.userId},transactionOptions()))throw new HttpError(409,'delivery_not_approved');
  const row=await this.rows.findOneAndUpdate({...scope,id:old.id,revision:old.revision},{$set:{state:action==='cancel'?'cancelled':'queued',availableAt:Date.now(),updatedAt:Date.now(),...(action==='retry'?{attempts:0}:{})},$unset:{claim:'',leaseUntil:'',error:''},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});if(!row)throw new HttpError(409,'delivery_job_conflict');return view(row);
 }
 async tick(repos:Repositories,now=Date.now()){
  const eligible={$or:[{state:'queued' as const,availableAt:{$lte:now}},{state:'running' as const,leaseUntil:{$lte:now}}]};
  await this.rows.updateMany({...eligible,attempts:{$gte:MAX_JOB_ATTEMPTS}},{$set:{state:'failed',error:'attempt_limit',updatedAt:now},$unset:{claim:'',leaseUntil:''},$inc:{revision:1}});
  let completed=0;
  for(const item of await this.rows.find({...eligible,attempts:{$lt:MAX_JOB_ATTEMPTS}}).sort({availableAt:1,id:1}).limit(10).toArray()){
   const scope={tenantId:item.tenantId,projectId:item.projectId,environment:item.environment},claim=randomUUID(),job=await this.rows.findOneAndUpdate({...scope,id:item.id,...eligible,attempts:{$lt:MAX_JOB_ATTEMPTS}},{$set:{state:'running',claim,leaseUntil:now+120000,updatedAt:now},$inc:{attempts:1,revision:1}},{returnDocument:'after'});if(!job)continue;
   try{await repos.transaction(async()=>{
    const fence={...scope,id:job.id,claim,state:'running' as const};if(!await this.rows.findOne(fence,transactionOptions()))throw new HttpError(409,'delivery_claim_lost');
    const tenant=await repos.identity.tenantStatus(scope.tenantId),member=(await repos.identity.members(scope.tenantId)).find(x=>x.userId===job.actorId&&x.active);
    if(!tenant.active||!member)throw new HttpError(403,'delivery_actor_unavailable');
    const actor:Principal={tenantId:scope.tenantId,userId:member.userId,email:member.email,role:member.role,sessionId:'delivery-worker'};
    await this.auth(scope,actor,repos);
    const project=await repos.podiumCatalog.requireProject(scope.tenantId,scope.projectId);if(!isEnvironment(scope.environment)||!project.environments.includes(scope.environment))throw new HttpError(404,'environment_not_found');
    const current=await repos.podiumDelivery.rows.findOne({...scope,id:job.operationId},transactionOptions());if(!current)throw new HttpError(404,'delivery_not_found');
    if(current.status!=='succeeded')await repos.podiumDelivery.transition(scope,actor,job.operationId,{revision:job.operationRevision,action:'execute',confirm:job.operationId});
    else if(current.approvedBy!==actor.userId||current.revision!==job.operationRevision+2)throw new HttpError(409,'delivery_revision_conflict');
    if(!(await this.rows.updateOne(fence,{$set:{state:'succeeded',updatedAt:now},$unset:{claim:'',leaseUntil:'',error:''},$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'delivery_claim_lost');
    await repos.identity.record(actor,'podium.delivery.worker',scope.projectId+':'+scope.environment);
   });completed++;}catch(err){const code=err instanceof HttpError?err.code:'delivery_worker_error';const terminal=leaseExhausted(job.attempts)||err instanceof HttpError&&[400,403,404].includes(err.status);await this.rows.updateOne({...scope,id:job.id,claim,state:'running'},{$set:{state:terminal?'failed':'queued',error:code,updatedAt:now,availableAt:now+retryDelay(job.attempts)},$unset:{claim:'',leaseUntil:''},$inc:{revision:1}});}
  }return completed;
 }
}
