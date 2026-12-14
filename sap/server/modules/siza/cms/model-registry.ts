import type {Collection,Db} from 'mongodb';
import type {JsonObject} from '../../../../shared/contracts.ts';
import type {Principal} from '../../../../shared/identity.ts';
import {jsonObject,validName} from '../../../../shared/validation.ts';
import {validFields} from '../core-content.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
type Model={tenantId:string;slug:string;name:string;kind:'collection'|'single';fields:JsonObject;revision:number;createdAt:string;createdBy:string};
const canonical=(v:unknown):string=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+':'+canonical(x)).join(',')+'}':JSON.stringify(v)??'null';
const view=({tenantId:_tenant,...row}:Model)=>row;
export class ContentModels {
 readonly rows:Collection<Model>;
 constructor(db:Db){this.rows=db.collection<Model>('sap_siza_content_models');}
 async initialize(){await this.rows.createIndex({tenantId:1,slug:1,revision:1},{unique:true});}
 async list(tenantId:string){return (await this.rows.find({tenantId},transactionOptions()).sort({slug:1,revision:-1}).limit(200).toArray()).map(view);}
 async register(actor:Principal,raw:unknown){
 if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
 if(!jsonObject(raw)||!validName(raw.slug)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>120||(raw.kind!=='collection'&&raw.kind!=='single')||!jsonObject(raw.fields)||!validFields(raw.fields)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_content_model');
 const filter={tenantId:actor.tenantId,slug:raw.slug},old=await this.rows.findOne(filter,{...transactionOptions(),sort:{revision:-1}});if((old?.revision??0)!==raw.expectedRevision)throw new HttpError(409,'model_revision_conflict');
 if(await this.rows.countDocuments({tenantId:actor.tenantId},transactionOptions())>=200)throw new HttpError(409,'model_limit');
 if(old&&old.kind!==raw.kind)throw new HttpError(409,'model_kind_immutable');
 const row:Model={...filter,name:raw.name.trim(),kind:raw.kind,fields:raw.fields,revision:raw.expectedRevision+1,createdAt:new Date().toISOString(),createdBy:actor.userId};await this.rows.insertOne(row,transactionOptions());return view(row);
 }
 async bind(tenantId:string,data:JsonObject){
 if(data.modelRevision===undefined)return null;
 if(!validName(data.model)||typeof data.modelRevision!=='number'||!Number.isSafeInteger(data.modelRevision)||data.modelRevision<1||!jsonObject(data.fields))throw new HttpError(400,'invalid_model_binding');
 const row=await this.rows.findOne({tenantId,slug:data.model,revision:data.modelRevision},transactionOptions());if(!row||canonical(row.fields)!==canonical(data.fields))throw new HttpError(409,'model_schema_conflict');return row;
 }
}
