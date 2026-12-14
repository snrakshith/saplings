import type {Collection,Db} from 'mongodb';
import type {Flag,Json} from '../../../shared/pulse.ts';
import {evaluate} from '../../../shared/pulse.ts';
import {jsonObject,validName} from '../../../shared/validation.ts';
import type {EventScope} from '../../../shared/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type FlagInput=Omit<Flag,'version'>;
type Stored=Flag&EventScope&{tenantId:string};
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
 readonly rows:Collection<Stored>;
 constructor(db:Db){this.rows=db.collection<Stored>('sap_pulse_flags');}
 async initialize(){await this.rows.createIndex({tenantId:1,projectId:1,environment:1,key:1},{unique:true});}
 async list(tenantId:string,scope:EventScope){return (await this.rows.find({tenantId,...scope},transactionOptions()).sort({key:1}).limit(100).toArray()).map(present);}
 async save(tenantId:string,scope:EventScope,input:FlagInput,expected:number){
  const filter={tenantId,...scope,key:input.key,version:expected};const row={tenantId,...scope,...input,version:expected+1};
  try{const result=await this.rows.replaceOne(filter,row,{...transactionOptions(),upsert:expected===0});if(result.matchedCount||result.upsertedCount)return present(row);}
  catch(e){if(!(typeof e==='object'&&e!==null&&'code' in e&&e.code===11000))throw e;}
  throw new HttpError(409,'flag_revision_conflict');
 }
 async evaluate(tenantId:string,scope:EventScope,key:string,distinctId:string,attributes:Record<string,Json>){
  const row=await this.rows.findOne({tenantId,...scope,key},transactionOptions());if(!row)throw new HttpError(404,'flag_not_found');
  return evaluate(present(row),distinctId,Object.assign(Object.create(null),attributes));
 }
}
