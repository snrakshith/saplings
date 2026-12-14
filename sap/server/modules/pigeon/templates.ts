import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import {jsonObject} from '../../../shared/validation.ts';
export type TemplateInput={key:string;channel:'sms'|'email';subject:string;body:string};
type Template=TemplateInput&{id:string;revision:number;updatedAt:string};
type Stored=Template&{tenantId:string};
type ServiceTemplate=Stored&{serviceId:string;active:boolean};
type History=ServiceTemplate&{recordedAt:Date};
export function templateInput(raw:unknown):TemplateInput|null{
 if(!jsonObject(raw)||typeof raw.key!=='string'||!/^[a-z0-9_-]{1,100}$/.test(raw.key)||(raw.channel!=='sms'&&raw.channel!=='email')||typeof raw.body!=='string'||!raw.body.trim()||raw.body.length>16000||(raw.subject!==undefined&&(typeof raw.subject!=='string'||raw.subject.length>300||/[\r\n]/.test(raw.subject))))return null;
 return {key:raw.key,channel:raw.channel,subject:typeof raw.subject==='string'?raw.subject:'',body:raw.body};
}
const view=({id,key,channel,subject,body,revision,updatedAt}:Stored):Template=>({id,key,channel,subject,body,revision,updatedAt});
export function previewText(text:string,raw:unknown){
 if(!jsonObject(raw)||Object.entries(raw).some(([k,v])=>!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)||!['string','number','boolean'].includes(typeof v)||String(v).length>2000))throw new HttpError(400,'invalid_template_variables');
 // Safe subset of the source Handlebars syntax: simple escaped placeholders, no helpers or property traversal.
 const marker=/\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*\}\}/g;
 if(/[{}]/.test(text.replace(marker,'')))throw new HttpError(400,'unsupported_template_syntax');
 const output=text.replace(marker,(_all,key:string)=>{if(!Object.hasOwn(raw,key))throw new HttpError(400,'missing_template_variable');return String(raw[key]);});
 if(output.length>64000)throw new HttpError(400,'template_output_too_large');return output;
}
export class PigeonTemplates{
 readonly rows:Collection<Stored>;readonly scoped:Collection<ServiceTemplate>;readonly history:Collection<History>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_pigeon_templates');this.scoped=db.collection<ServiceTemplate>('sap_pigeon_service_templates');this.history=db.collection<History>('sap_pigeon_template_history');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,key:1,channel:1},{unique:true}),this.scoped.createIndex({tenantId:1,serviceId:1,key:1,channel:1},{unique:true}),this.history.createIndex({tenantId:1,serviceId:1,key:1,channel:1,revision:1},{unique:true})]);}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({key:1,channel:1}).limit(100).toArray()).map(view);}
 async save(tenantId:string,input:TemplateInput,expected:number){
  const filter={tenantId,key:input.key,channel:input.channel,revision:expected};
  try{const row=await this.rows.findOneAndUpdate(filter,{$set:{subject:input.subject,body:input.body,updatedAt:new Date().toISOString()},$setOnInsert:{id:randomUUID(),tenantId,key:input.key,channel:input.channel},$inc:{revision:1}},{...transactionOptions(),upsert:expected===0,returnDocument:'after'});if(row)return view(row);}
  catch(e){if(!(typeof e==='object'&&e!==null&&'code' in e&&e.code===11000))throw e;}
  throw new HttpError(409,'template_revision_conflict');
 }
 async preview(tenantId:string,key:string,channel:'sms'|'email',variables:unknown){
  const t=await this.rows.findOne({tenantId,key,channel},transactionOptions());if(!t)throw new HttpError(404,'template_not_found');return {channel,subject:previewText(t.subject,variables),body:previewText(t.body,variables)};
 }
 async remember(row:ServiceTemplate){const {_id,...value}=row as ServiceTemplate&{_id?:unknown};await this.history.updateOne({tenantId:row.tenantId,serviceId:row.serviceId,key:row.key,channel:row.channel,revision:row.revision},{$setOnInsert:{...value,recordedAt:new Date()}},{...transactionOptions(),upsert:true});}
 async serviceList(tenantId:string,serviceId:string){return (await this.scoped.find({tenantId,serviceId:{$eq:serviceId}},transactionOptions()).sort({key:1,channel:1}).limit(100).toArray()).map(t=>({...view(t),active:t.active}));}
 async serviceHistory(tenantId:string,serviceId:string,key:string,channel:'sms'|'email'){return (await this.history.find({tenantId,serviceId:{$eq:serviceId},key:{$eq:key},channel},transactionOptions()).sort({revision:-1}).limit(100).toArray()).map(t=>({...view(t),active:t.active}));}
 async serviceSave(tenantId:string,serviceId:string,input:TemplateInput,expected:number,active:boolean,sourceRevision?:number){
 if(!transactionOptions().session)throw Error('Template changes require transaction');const filter={tenantId,serviceId,key:input.key,channel:input.channel},old=await this.scoped.findOne(filter,transactionOptions());if((old?.revision??0)!==expected)throw new HttpError(409,'template_revision_conflict');
 if(!old&&await this.scoped.countDocuments({tenantId,serviceId},transactionOptions())>=100)throw new HttpError(409,'template_limit');
 if(sourceRevision!==undefined){const source=await this.history.findOne({...filter,revision:sourceRevision},transactionOptions());if(!source)throw new HttpError(404,'template_history_not_found');input={key:source.key,channel:source.channel,subject:source.subject,body:source.body};}
 const marker=/\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*\}\}/g;if(/[{}]/.test(input.subject.replace(marker,''))||/[{}]/.test(input.body.replace(marker,'')))throw new HttpError(400,'unsupported_template_syntax');
 if(old)await this.remember(old);const row:ServiceTemplate={...filter,...input,id:old?.id??randomUUID(),active,revision:expected+1,updatedAt:new Date().toISOString()};if(old){if(!(await this.scoped.replaceOne({...filter,revision:expected},row,transactionOptions())).modifiedCount)throw new HttpError(409,'template_revision_conflict');}else await this.scoped.insertOne(row,transactionOptions());await this.remember(row);return {...view(row),active:row.active};
 }
 async previewService(tenantId:string,serviceId:string,key:string,channel:'sms'|'email',variables:unknown,allowLegacy=true){
 const t=await this.scoped.findOne({tenantId,serviceId:{$eq:serviceId},key:{$eq:key},channel},transactionOptions());if(!t){if(allowLegacy)return this.preview(tenantId,key,channel,variables);throw new HttpError(404,'template_not_found');}if(!t.active)throw new HttpError(409,'template_inactive');const subject=previewText(t.subject,variables);if(/[\r\n]/.test(subject))throw new HttpError(400,'invalid_template_subject');return {channel,subject,body:previewText(t.body,variables),templateRevision:t.revision};
 }
}
