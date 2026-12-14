import type {Collection,Db} from 'mongodb';
import {createHash} from 'node:crypto';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import type {Principal} from '../../../shared/identity.ts';
import type {Repositories} from '../../db/contracts.ts';
import {generateTemplate} from './templates/generate.ts';
import {jsonObject} from '../../../shared/validation.ts';
type Receipt={tenantId:string;id:string;digest:string;category:string;name:string;archiveSha256:string;templateVersion:string;state:'mock_completed';mode:'mock';createdAt:string;actorId:string;projectId:string;steps:{stage:string;status:'simulated'}[]};
const view=({tenantId:_tenant,actorId:_actor,...row}:Receipt)=>row;
export class PodiumProvisioning{
 readonly rows:Collection<Receipt>;
 constructor(db:Db){this.rows=db.collection<Receipt>('sap_podium_mock_provisioning');}
 async initialize(){await this.rows.createIndex({tenantId:1,id:1},{unique:true});}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({createdAt:-1,id:1}).limit(100).toArray()).map(row=>view(row));}
 async execute(actor:Principal,input:unknown,repos:Repositories){
 if(!jsonObject(input)||Object.keys(input).some(k=>!['id','category','name','archiveSha256','templateVersion'].includes(k))||typeof input.id!=='string'||! /^[a-z0-9][a-z0-9-]{7,63}$/.test(input.id)||typeof input.category!=='string'||typeof input.name!=='string'||typeof input.templateVersion!=='string'||typeof input.archiveSha256!=='string'||!/^[a-f0-9]{64}$/.test(input.archiveSha256))throw new HttpError(400,'invalid_provisioning_input');
 const {id,category,name,archiveSha256,templateVersion}=input;
 const digest=createHash('sha256').update(JSON.stringify({category,name,archiveSha256,templateVersion})).digest('hex');
 return repos.transaction(async()=>{
 const filter={tenantId:actor.tenantId,id};
 const old=await this.rows.findOne(filter,transactionOptions());
 if(old){if(old.digest!==digest)throw new HttpError(409,'provisioning_idempotency_conflict');return {receipt:view(old),replayed:true};}
 const generated=generateTemplate(category,{name,foundation:category==='mobile-saas'?'local':'starter'});
 if(generated.sha256!==archiveSha256)throw new HttpError(409,'archive_digest_conflict');
 await repos.podiumTemplateRegistry.consume(actor,category,templateVersion,name,archiveSha256);
 if(await this.rows.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'provisioning_limit');
 await repos.podiumCatalog.saveProject(actor.tenantId,{id:name,name,environments:['development','staging','production']},0);
 const row:Receipt={...filter,digest,category,name,archiveSha256,templateVersion,state:'mock_completed',mode:'mock',createdAt:new Date().toISOString(),actorId:actor.userId,projectId:name,steps:['create','publish','verify','govern','register'].map(stage=>({stage,status:'simulated'}))};
 await this.rows.insertOne(row,transactionOptions());await repos.identity.record(actor,'podium.provisioning.mock',id);return {receipt:view(row),replayed:false};
 });
 }
}
