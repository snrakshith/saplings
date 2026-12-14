import {MAX_JOB_ATTEMPTS,leaseExhausted} from '../../../app/job-lease.ts';
import {createHash,randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {HttpError} from '../../../app/errors.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {jsonObject} from '../../../../shared/validation.ts';
import {generateTemplate} from './generate.ts';
type Input={id:string;category:string;name:string;archiveSha256:string;templateVersion:string};
type Job={tenantId:string;id:string;actorId:string;input:Input;digest:string;state:'queued'|'running'|'succeeded'|'failed'|'cancelled';attempts:number;revision:number;claim?:string;leaseUntil?:Date;error?:string;receipt?:unknown;createdAt:Date;updatedAt:Date};
const view=({tenantId:_t,claim:_c,...row}:Job)=>row;
function inputOf(raw:unknown):Input{
 if(!jsonObject(raw)||Object.keys(raw).some(k=>!['id','category','name','archiveSha256','templateVersion'].includes(k))||typeof raw.id!=='string'||! /^[a-z0-9][a-z0-9-]{7,63}$/.test(raw.id)||typeof raw.category!=='string'||typeof raw.name!=='string'||typeof raw.archiveSha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.archiveSha256)||typeof raw.templateVersion!=='string'||!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(raw.templateVersion))throw new HttpError(400,'invalid_provisioning_input');
 return {id:raw.id,category:raw.category,name:raw.name,archiveSha256:raw.archiveSha256,templateVersion:raw.templateVersion};
}
export class ProvisioningJobs{
 readonly rows:Collection<Job>;
 constructor(db:Db){this.rows=db.collection<Job>('sap_podium_provisioning_jobs');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,id:1},{unique:true}),this.rows.createIndex({tenantId:1,state:1,leaseUntil:1})]);}
 async tick(repos:Repositories,now=new Date()){
 const eligible={$or:[{state:'queued' as const},{state:'running' as const,leaseUntil:{$lte:now}}]};
 await this.rows.updateMany({...eligible,attempts:{$gte:MAX_JOB_ATTEMPTS}},{$set:{state:'failed',error:'attempt_limit',updatedAt:now},$unset:{claim:'',leaseUntil:''},$inc:{revision:1}});
 const candidates=await this.rows.find({...eligible,attempts:{$lt:MAX_JOB_ATTEMPTS}}).sort({updatedAt:1,id:1}).limit(10).toArray();let processed=0;
 for(const job of candidates){
 let member;try{const tenant=await repos.identity.tenantStatus(job.tenantId);if(tenant.active)member=(await repos.identity.members(job.tenantId)).find(m=>m.userId===job.actorId&&m.active&&['owner','admin'].includes(m.role));}catch(e){if(!(e instanceof HttpError&&e.status===404))continue;}
 if(!member){await this.rows.updateOne({tenantId:job.tenantId,id:job.id,revision:job.revision,...eligible},{$set:{state:'failed',error:'provisioning_actor_unavailable',updatedAt:now},$unset:{claim:'',leaseUntil:''},$inc:{revision:1}});continue;}
 const actor:Principal={tenantId:job.tenantId,userId:member.userId,email:member.email,role:member.role,sessionId:'provisioning-worker'};
 try{await this.run(actor,job.id,repos);processed++;}catch{/* Job state already records retry or failure; another worker may own the lease. */}
 }return processed;
 }
 async list(actor:Principal){return (await this.rows.find({tenantId:actor.tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(view);}
 async change(actor:Principal,id:string,expectedRevision:number,action:'cancel'|'retry',repos:Repositories){
 if(!['owner','admin'].includes(actor.role)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)throw new HttpError(403,'provisioning_change_denied');
 return repos.transaction(async()=>{
 const filter={tenantId:actor.tenantId,id:{$eq:id},actorId:actor.userId,revision:expectedRevision,state:action==='cancel'?'queued' as const:'failed' as const};
 const row=await this.rows.findOneAndUpdate(filter,{$set:{state:action==='cancel'?'cancelled':'queued',updatedAt:new Date(),...(action==='retry'?{attempts:0}:{})},$unset:{error:'',claim:'',leaseUntil:''},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});
 if(!row)throw new HttpError(409,'provisioning_job_conflict');
 await repos.identity.record(actor,'podium.provisioning.'+action,id);return view(row);
 });
 }
 async enqueue(actor:Principal,raw:unknown,repos:Repositories){
 const input=inputOf(raw),digest=createHash('sha256').update(JSON.stringify(input)).digest('hex');
 return repos.transaction(async()=>{
 const old=await this.rows.findOne({tenantId:actor.tenantId,id:input.id},transactionOptions());if(old){if(old.digest!==digest||old.actorId!==actor.userId)throw new HttpError(409,'provisioning_idempotency_conflict');return view(old);}
 const generated=generateTemplate(input.category,{name:input.name,foundation:input.category==='mobile-saas'?'local':'starter'});if(generated.sha256!==input.archiveSha256)throw new HttpError(409,'archive_digest_conflict');
 const reviewed=(await repos.podiumTemplateRegistry.list(actor)).find(x=>x.id===input.category&&x.version===input.templateVersion&&x.state==='approved'&&x.applicationName===input.name&&x.archiveSha256===input.archiveSha256);if(!reviewed)throw new HttpError(409,'reviewed_template_required');
 if(await this.rows.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'provisioning_job_limit');
 const now=new Date(),job:Job={tenantId:actor.tenantId,id:input.id,actorId:actor.userId,input,digest,state:'queued',attempts:0,revision:1,createdAt:now,updatedAt:now};
 await this.rows.insertOne(job,transactionOptions());await repos.identity.record(actor,'podium.provisioning.enqueue',job.id);return view(job);
 });
 }
 /** A bounded explicit worker tick. Expired claims can be reclaimed; source transaction is idempotent. */
 async run(actor:Principal,id:string,repos:Repositories){
 if(!/^[a-z0-9][a-z0-9-]{7,63}$/.test(id))throw new HttpError(400,'invalid_provisioning_job');
 const filter={tenantId:actor.tenantId,id:{$eq:id},actorId:actor.userId},now=new Date(),claim=randomUUID();
 const job=await this.rows.findOneAndUpdate({...filter,attempts:{$lt:MAX_JOB_ATTEMPTS},$or:[{state:'queued'},{state:'running',leaseUntil:{$lte:now}}]},{$set:{state:'running',claim,leaseUntil:new Date(now.getTime()+120000),updatedAt:now},$inc:{attempts:1,revision:1}},{returnDocument:'after'});
 if(!job){const existing=await this.rows.findOne(filter);if(!existing)throw new HttpError(404,'provisioning_job_not_found');if(existing.state==='succeeded'||existing.state==='failed'||existing.state==='cancelled')return view(existing);throw new HttpError(409,'provisioning_job_busy');}
 try{
 const receipt=await repos.podiumProvisioning.execute(actor,job.input,repos);
 const done=await this.rows.findOneAndUpdate({...filter,state:'running',claim},{$set:{state:'succeeded',receipt,updatedAt:new Date()},$unset:{claim:'',leaseUntil:''},$inc:{revision:1}},{returnDocument:'after'});if(!done)throw new HttpError(409,'provisioning_lease_lost');return view(done);
 }catch(err){
 const code=err instanceof HttpError?err.code:'provisioning_worker_error';
 const terminal=err instanceof HttpError&&err.status<500&&code!=='concurrent_update_retry'||leaseExhausted(job.attempts);
 await this.rows.updateOne({...filter,state:'running',claim},{$set:{state:terminal?'failed':'queued',error:code,updatedAt:new Date()},$unset:{claim:'',leaseUntil:''},$inc:{revision:1}});throw err;
 }
 }
}
