import type {Collection,Db} from 'mongodb';
import {createHash} from 'node:crypto';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import type {Principal} from '../../../shared/identity.ts';
import type {Repositories} from '../../db/contracts.ts';
import {generateTemplate} from './templates/generate.ts';
import {ProvisioningJobs} from './templates/provisioning-jobs.ts';
import {MongoMockScm} from './templates/mock-scm.ts';
import {jsonObject} from '../../../shared/validation.ts';
type Receipt={tenantId:string;id:string;digest:string;category:string;name:string;archiveSha256:string;templateVersion:string;repository?:{id:string;url:string;branch:'main'};commit?:string;ci?:{mode:string;status:string;commit:string;governed:boolean;fileCount:number};state:'mock_completed';mode:'mock';createdAt:string;actorId:string;projectId:string;steps:{stage:string;status:'simulated'}[]};
const view=({tenantId:_tenant,actorId:_actor,...row}:Receipt)=>row;
export class PodiumProvisioning{
 readonly rows:Collection<Receipt>;readonly scm:MongoMockScm;readonly jobs:ProvisioningJobs;
 constructor(db:Db){this.rows=db.collection<Receipt>('sap_podium_mock_provisioning');this.scm=new MongoMockScm(db);this.jobs=new ProvisioningJobs(db);}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,id:1},{unique:true}),this.scm.initialize(),this.jobs.initialize()]);}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(row=>view(row));}
 async recoverArchive(tenantId:string,id:string){
 const row=await this.rows.findOne({tenantId,id:{$eq:id}},transactionOptions());
 if(!row)throw new HttpError(404,'mock_repository_unavailable');
 const archive=await this.scm.archive(tenantId,id);
 if(archive.sha256!==row.archiveSha256||archive.commit!==row.commit||archive.repository.id!==row.repository?.id)throw new HttpError(409,'archive_digest_conflict');
 return archive;
 }
 async execute(actor:Principal,input:unknown,repos:Repositories){
 if(!jsonObject(input)||Object.keys(input).some(k=>!['id','category','name','archiveSha256','templateVersion'].includes(k))||typeof input.id!=='string'||! /^[a-z0-9][a-z0-9-]{7,63}$/.test(input.id)||typeof input.category!=='string'||typeof input.name!=='string'||typeof input.templateVersion!=='string'||typeof input.archiveSha256!=='string'||!/^[a-f0-9]{64}$/.test(input.archiveSha256))throw new HttpError(400,'invalid_provisioning_input');
 const {id,category,name,archiveSha256,templateVersion}=input;
 const digest=createHash('sha256').update(JSON.stringify({category,name,archiveSha256,templateVersion})).digest('hex');
 return repos.transaction(async()=>{
 const filter={tenantId:actor.tenantId,id:{$eq:id}};
 const old=await this.rows.findOne(filter,transactionOptions());
 if(old){if(old.digest!==digest||old.actorId!==actor.userId)throw new HttpError(409,'provisioning_idempotency_conflict');return {receipt:view(old),replayed:true};}
 const generated=generateTemplate(category,{name,foundation:category==='mobile-saas'?'local':'starter'});
 if(generated.sha256!==archiveSha256)throw new HttpError(409,'archive_digest_conflict');
 await repos.podiumTemplateRegistry.consume(actor,category,templateVersion,name,archiveSha256);
 if(await this.rows.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'provisioning_limit');
 const destination='workspace/'+name;
 const repository=await this.scm.create(actor.tenantId,id,destination);
 const commit=await this.scm.publish(actor.tenantId,destination,repository,generated.plan.files);
 await this.scm.verify(actor.tenantId,destination,repository,commit,generated.plan.files);
 await this.scm.govern(actor.tenantId,destination,repository);
 const ci=await this.scm.evidence(actor.tenantId,destination,repository,commit);
 await repos.podiumCatalog.saveProject(actor.tenantId,{id:name,name,environments:['development','staging','production']},0);
 const row:Receipt={tenantId:actor.tenantId,id,digest,category,name,archiveSha256,templateVersion,repository,commit,ci,state:'mock_completed',mode:'mock',createdAt:new Date().toISOString(),actorId:actor.userId,projectId:name,steps:['create','publish','verify','govern','register'].map(stage=>({stage,status:'simulated'}))};
 await this.rows.insertOne(row,transactionOptions());await repos.identity.record(actor,'podium.provisioning.mock',id);return {receipt:view(row),replayed:false};
 });
 }
}
