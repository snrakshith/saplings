import {jsonObject,validName} from './validation.ts';
import {featureInput} from './siza.ts';
import type {JsonObject} from './contracts.ts';

/** Adapt an original DCS document for review in SAP. Actor/tenant metadata is never imported as authority. */
export function originalDcsDraft(raw:unknown,now=Date.now()):{name:string;data:JsonObject;enabled:boolean}|null{
 if(!jsonObject(raw)||!validName(raw.name)||!Number.isSafeInteger(now)||now<0)return null;
 const type=raw.type??'NO_EXP';
 if(type!=='EXP'&&type!=='NO_EXP'||raw.status!==undefined&&typeof raw.status!=='boolean')return null;
 const accounts=raw.associated_accounts??[];
 if(!Array.isArray(accounts)||accounts.length>200||!accounts.every(validName))return null;
 const poc=raw.poc??{};
 if(!jsonObject(poc))return null;
 let expiresAt:number|null=null;
 if(type==='EXP'){
  if(typeof raw.exp!=='string')return null;
  const duration=/^([1-9]\d{0,5})\s*(min|mins|hr|hrs|day|days)$/i.exec(raw.exp.trim());
  if(!duration)return null;
  const unit=duration[2].toLowerCase(),factor=unit.startsWith('min')?60000:unit.startsWith('hr')?3600000:86400000;
  // A source timestamp is required so an expired flag is not silently renewed on migration.
  if(typeof raw.updatedAt!=='string'||!Number.isFinite(Date.parse(raw.updatedAt)))return null;
  expiresAt=Date.parse(raw.updatedAt)+Number(duration[1])*factor;
  if(!Number.isSafeInteger(expiresAt)||expiresAt<0||expiresAt>8640000000000000)return null;
 }
 const data:JsonObject={description:'Imported DCS flag '+raw.name,associationOnly:true,enabledAccounts:[...new Set(accounts)],disabledAccounts:[],expiresAt,poc:{name:typeof poc.name==='string'?poc.name:'',escalationMail:typeof poc.escalation_mail==='string'?poc.escalation_mail:'',oncallId:typeof poc.oncall_id==='string'?poc.oncall_id:''}};
 const draft=featureInput('flags',{name:raw.name,data});return draft?{...draft,enabled:raw.status===true}:null;
}
