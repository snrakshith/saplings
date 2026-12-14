import type {Collection,Db} from 'mongodb';
import type {JsonObject} from '../../../../shared/contracts.ts';
import type {Principal} from '../../../../shared/identity.ts';
import {jsonObject,validName} from '../../../../shared/validation.ts';
import {validFields} from '../core-content.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
type Component={tenantId:string;slug:string;name:string;fields:JsonObject;revision:number;createdAt:string};
type Locale={tenantId:string;code:string;name:string};
type Model={tenantId:string;slug:string;name:string;kind:'collection'|'single';fields:JsonObject;revision:number;createdAt:string;createdBy:string};
const canonical=(v:unknown):string=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+':'+canonical(x)).join(',')+'}':JSON.stringify(v)??'null';
const view=({tenantId:_tenant,...row}:Model)=>row;
export class ContentModels {
 readonly rows:Collection<Model>;readonly components:Collection<Component>;readonly locales:Collection<Locale>;
 constructor(db:Db){this.rows=db.collection<Model>('sap_siza_content_models');this.components=db.collection('sap_cms_components');this.locales=db.collection('sap_cms_locales');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,slug:1,revision:1},{unique:true}),this.components.createIndex({tenantId:1,slug:1,revision:1},{unique:true}),this.locales.createIndex({tenantId:1,code:1},{unique:true})]);}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({slug:1,revision:-1}).limit(200).toArray()).map(view);}
 async listComponents(tenantId:string){return this.components.find({tenantId},{projection:{tenantId:0,_id:0}}).sort({slug:1,revision:-1}).limit(200).toArray();}
 async listLocales(tenantId:string){return this.locales.find({tenantId},{projection:{tenantId:0,_id:0}}).sort({code:1}).limit(100).toArray();}
 async registerLocale(actor:Principal,raw:unknown){if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');if(!jsonObject(raw)||typeof raw.code!=='string'||!/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(raw.code)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100)throw new HttpError(400,'invalid_locale');if(await this.locales.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100||await this.locales.findOne({tenantId:actor.tenantId,code:raw.code},transactionOptions()))throw new HttpError(409,'locale_conflict');const row={tenantId:actor.tenantId,code:raw.code,name:raw.name.trim()};await this.locales.insertOne(row,transactionOptions());return {code:row.code,name:row.name};}
 async registerComponent(actor:Principal,raw:unknown){if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');if(!jsonObject(raw)||!validName(raw.slug)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120||!jsonObject(raw.fields)||!Object.keys(raw.fields).length||!validFields(raw.fields)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_component');const filter={tenantId:actor.tenantId,slug:raw.slug},prior=await this.components.findOne(filter,{...transactionOptions(),sort:{revision:-1}});if((prior?.revision??0)!==raw.expectedRevision||await this.components.countDocuments({tenantId:actor.tenantId},transactionOptions())>=200)throw new HttpError(409,'component_revision_conflict');const row:Component={...filter,name:raw.name.trim(),fields:raw.fields,revision:raw.expectedRevision+1,createdAt:new Date().toISOString()};await this.components.insertOne(row,transactionOptions());const {tenantId:_t,...result}=row;return result;}
 async register(actor:Principal,raw:unknown){
 if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
 if(!jsonObject(raw)||!validName(raw.slug)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120||(raw.kind!=='collection'&&raw.kind!=='single')||!jsonObject(raw.fields)||!validFields(raw.fields)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_content_model');
 const filter={tenantId:actor.tenantId,slug:raw.slug},old=await this.rows.findOne(filter,{...transactionOptions(),sort:{revision:-1}});if((old?.revision??0)!==raw.expectedRevision)throw new HttpError(409,'model_revision_conflict');
 if(await this.rows.countDocuments({tenantId:actor.tenantId},transactionOptions())>=200)throw new HttpError(409,'model_limit');
 if(old&&old.kind!==raw.kind)throw new HttpError(409,'model_kind_immutable');
 const fields:JsonObject={...raw.fields};
 if(raw.componentRefs!==undefined){if(!jsonObject(raw.componentRefs))throw new HttpError(400,'invalid_component_refs');for(const [key,ref] of Object.entries(raw.componentRefs)){if(Object.hasOwn(fields,key)||!jsonObject(ref)||!validName(ref.slug)||typeof ref.revision!=='number'||!Number.isSafeInteger(ref.revision)||ref.revision<1||ref.required!==undefined&&typeof ref.required!=='boolean')throw new HttpError(400,'invalid_component_ref');const component=await this.components.findOne({tenantId:actor.tenantId,slug:ref.slug,revision:ref.revision},transactionOptions());if(!component)throw new HttpError(404,'component_not_found');fields[key]={type:'component',fields:component.fields,required:ref.required===true};}}
 if(!validFields(fields))throw new HttpError(400,'invalid_content_model');
 const row:Model={...filter,name:raw.name.trim(),kind:raw.kind,fields,revision:raw.expectedRevision+1,createdAt:new Date().toISOString(),createdBy:actor.userId};await this.rows.insertOne(row,transactionOptions());return view(row);
 }
 async bind(tenantId:string,data:JsonObject){
 if(data.modelRevision===undefined)return null;
 if(!validName(data.model)||typeof data.modelRevision!=='number'||!Number.isSafeInteger(data.modelRevision)||data.modelRevision<1||!jsonObject(data.fields))throw new HttpError(400,'invalid_model_binding');
 const row=await this.rows.findOne({tenantId,slug:data.model,revision:data.modelRevision},transactionOptions());if(!row||canonical(row.fields)!==canonical(data.fields))throw new HttpError(409,'model_schema_conflict');return row;
 }
}
