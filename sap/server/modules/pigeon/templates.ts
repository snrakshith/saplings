import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
import {jsonObject} from '../../../shared/validation.ts';
export type TemplateInput={key:string;channel:'sms'|'email';subject:string;body:string};
type Template=TemplateInput&{id:string;revision:number;updatedAt:string};
type Stored=Template&{tenantId:string};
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
 readonly rows:Collection<Stored>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_pigeon_templates');}
 async initialize(){await this.rows.createIndex({tenantId:1,key:1,channel:1},{unique:true});}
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
}
