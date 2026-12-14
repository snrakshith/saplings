import type {Collection,Db} from 'mongodb';
import type {Flag,Json} from '../../../shared/pulse.ts';
import {evaluate} from '../../../shared/pulse.ts';
import {jsonObject,validName} from '../../../shared/validation.ts';
import type {EventScope} from '../../../shared/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type FlagInput=Omit<Flag,'version'>;
type Stored=Flag&EventScope&{tenantId:string;archived?:boolean};
type Revision=Stored&{recordedAt:Date};
export function flagInput(raw:unknown):FlagInput|null{
 if(!jsonObject(raw)||!validName(raw.key)||typeof raw.enabled!=='boolean'||!Object.hasOwn(raw,'defaultValue')||typeof raw.rollout!=='number'||!Number.isFinite(raw.rollout)||raw.rollout<0||raw.rollout>100||!Array.isArray(raw.rules)||raw.rules.length>30)return null;
 const rules:Flag['rules']=[];
 for(const r of raw.rules){if(!jsonObject(r)||!validName(r.attribute)||!['eq','neq','in','contains'].includes(String(r.operator))||!Object.hasOwn(r,'value')||(r.operator==='in'&&!Array.isArray(r.value))||(r.operator==='contains'&&typeof r.value!=='string')||(['eq','neq'].includes(String(r.operator))&&r.value!==null&&typeof r.value==='object'))return null;rules.push({attribute:r.attribute,operator:r.operator as Flag['rules'][number]['operator'],value:r.value});}
 let variants:Flag['variants'];
 if(raw.variants!==undefined){if(!Array.isArray(raw.variants)||raw.variants.length<2||raw.variants.length>20)return null;variants=[];for(const v of raw.variants){if(!jsonObject(v)||!validName(v.key)||typeof v.weight!=='number'||!Number.isInteger(v.weight)||v.weight<1||v.weight>100)return null;variants.push({key:v.key,weight:v.weight});}if(new Set(variants.map(v=>v.key)).size!==variants.length||variants.reduce((n,v)=>n+v.weight,0)!==100)return null;}
 return {key:raw.key,enabled:raw.enabled,defaultValue:raw.defaultValue,rules,rollout:raw.rollout,...(variants?{variants}:{})};
}
const present=({key,enabled,defaultValue,rules,rollout,variants,version}:Stored):Flag=>({key,enabled,defaultValue,rules,rollout,...(variants?{variants}:{}),version});
export class PulseFlags {
 readonly rows:Collection<Stored>;readonly historyRows:Collection<Revision>;readonly fences:Collection<EventScope&{tenantId:string;revision:number}>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_pulse_flags');this.historyRows=db.collection<Revision>('sap_pulse_flag_history');this.fences=db.collection('sap_pulse_flag_fences');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,projectId:1,environment:1,key:1},{unique:true}),this.historyRows.createIndex({tenantId:1,projectId:1,environment:1,key:1,version:1},{unique:true}),this.fences.createIndex({tenantId:1,projectId:1,environment:1},{unique:true})]);}
 async fence(tenantId:string,scope:EventScope){if(!transactionOptions().session)throw Error('Flag lifecycle requires transaction');await this.fences.updateOne({tenantId,projectId:scope.projectId,environment:scope.environment},{$inc:{revision:1}},{...transactionOptions(),upsert:true});}
 async remember(row:Stored){const {_id,...value}=row as Stored&{_id?:unknown};await this.historyRows.updateOne({tenantId:row.tenantId,projectId:row.projectId,environment:row.environment,key:row.key,version:row.version},{$setOnInsert:{...value,recordedAt:new Date()}},{...transactionOptions(),upsert:true});}
 async list(tenantId:string,scope:EventScope){return (await this.rows.find({tenantId,projectId:scope.projectId,environment:scope.environment,archived:{$ne:true}},transactionOptions()).sort({key:1}).limit(100).toArray()).map(present);}
 async lifecycle(tenantId:string,scope:EventScope,key:string){const row=await this.rows.findOne({tenantId,projectId:scope.projectId,environment:scope.environment,key:{$eq:key}},transactionOptions());if(!row)throw new HttpError(404,'flag_not_found');const history=await this.historyRows.find({tenantId,projectId:scope.projectId,environment:scope.environment,key:{$eq:key}},transactionOptions()).sort({version:-1}).limit(100).toArray();return {current:{...present(row),archived:row.archived===true},history:history.map(r=>({...present(r),archived:r.archived===true,recordedAt:r.recordedAt}))};}
 async transition(tenantId:string,scope:EventScope,key:string,expected:number,action:'archive'|'restore',sourceVersion?:number){await this.fence(tenantId,scope);const filter={tenantId,projectId:scope.projectId,environment:scope.environment,key:{$eq:key}},old=await this.rows.findOne(filter,transactionOptions());if(!old||old.version!==expected)throw new HttpError(409,'flag_revision_conflict');await this.remember(old);let row:Stored;if(action==='archive'){if(old.archived)throw new HttpError(409,'flag_already_archived');row={...old,enabled:false,archived:true,version:expected+1};}else{const historical=await this.historyRows.findOne({...filter,version:sourceVersion},transactionOptions());if(!historical||historical.archived)throw new HttpError(404,'flag_history_not_found');row={tenantId,projectId:scope.projectId,environment:scope.environment,...present(historical),version:expected+1,archived:false};}const {_id,...replacement}=row as Stored&{_id?:unknown};if(!(await this.rows.replaceOne({...filter,version:expected},replacement,transactionOptions())).modifiedCount)throw new HttpError(409,'flag_revision_conflict');await this.remember(replacement);return {...present(replacement),archived:replacement.archived===true};}
 async save(tenantId:string,scope:EventScope,input:FlagInput,expected:number){
  const filter={tenantId,projectId:scope.projectId,environment:scope.environment,key:input.key,version:expected};const row={tenantId,projectId:scope.projectId,environment:scope.environment,...input,version:expected+1};
  if(transactionOptions().session){await this.fence(tenantId,scope);const old=await this.rows.findOne({tenantId,projectId:scope.projectId,environment:scope.environment,key:{$eq:input.key}},transactionOptions());if(old?.archived)throw new HttpError(409,'flag_archived');if(old)await this.remember(old);if(!old&&await this.rows.countDocuments({tenantId,projectId:scope.projectId,environment:scope.environment},transactionOptions())>=100)throw new HttpError(409,'flag_limit');}
  try{const result=await this.rows.replaceOne(filter,row,{...transactionOptions(),upsert:expected===0});if(result.matchedCount||result.upsertedCount){if(transactionOptions().session)await this.remember(row);return present(row);}}
  catch(e){if(!(typeof e==='object'&&e!==null&&'code' in e&&e.code===11000))throw e;}
  throw new HttpError(409,'flag_revision_conflict');
 }
 async evaluate(tenantId:string,scope:EventScope,key:string,distinctId:string,attributes:Record<string,Json>){
  const row=await this.rows.findOne({tenantId,projectId:scope.projectId,environment:scope.environment,key},transactionOptions());if(!row||row.archived)throw new HttpError(404,'flag_not_found');
  return evaluate(present(row),distinctId,Object.assign(Object.create(null),attributes));
 }
}
