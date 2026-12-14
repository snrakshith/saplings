import {randomUUID} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import {jsonObject,validName} from '../../../shared/validation.ts';
import {validEmail} from '../../../shared/identity.ts';
import type {Principal} from '../../../shared/identity.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type Base={tenantId:string;id:string;revision:number;updatedAt:string};
type Realm=Base&{name:string;slug:string;status:'active'|'suspended';description:string;contactEmail:string;settings:{passwordPolicy:{minLength:number;requireNumbers:boolean;requireSymbols:boolean};session:{tokenTTLMinutes:number}}};
type User=Base&{realmId:string;userId:string;email:string;status:'active'|'disabled';profile:Record<string,string>;groups:string[]};
type Group=Base&{realmId:string;name:string;description:string;parentGroupId:string|null};
const clean=<T extends Base>(x:T)=>{const {tenantId:_t,...rest}=x;return rest;};
const text=(x:unknown,n:number):x is string=>typeof x==='string'&&x.length<=n&&!/[\x00-\x1f]/.test(x);
const rev=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const slug=(x:string)=>x.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,64);
export class RealmDirectory{
 readonly realms:Collection<Realm>;readonly users:Collection<User>;readonly groups:Collection<Group>;readonly fences:Collection<{tenantId:string;version:number}>;
 constructor(db:Db){this.realms=db.collection<Realm>('sap_kingsman_realms');this.users=db.collection<User>('sap_kingsman_realm_users');this.groups=db.collection<Group>('sap_kingsman_groups');this.fences=db.collection('sap_kingsman_fences');}
 async initialize(){await Promise.all([this.realms.createIndex({tenantId:1,id:1},{unique:true}),this.realms.createIndex({tenantId:1,slug:1},{unique:true}),this.users.createIndex({tenantId:1,realmId:1,id:1},{unique:true}),this.users.createIndex({tenantId:1,realmId:1,userId:1},{unique:true}),this.groups.createIndex({tenantId:1,realmId:1,id:1},{unique:true}),this.fences.createIndex({tenantId:1},{unique:true})]);}
 async fence(actor:Principal){if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');if(!transactionOptions().session)throw Error('Directory writes require transaction');await this.fences.updateOne({tenantId:actor.tenantId},{$inc:{version:1}},{...transactionOptions(),upsert:true});}
 async list(actor:Principal){return (await this.realms.find({tenantId:actor.tenantId},transactionOptions()).sort({slug:1}).limit(100).toArray()).map(clean);}
 async scope(actor:Principal,id:string){if(!validName(id))throw new HttpError(400,'invalid_realm');const r=await this.realms.findOne({tenantId:actor.tenantId,id:{$eq:id}},transactionOptions());if(!r)throw new HttpError(404,'realm_not_found');return r;}
 private async save<T extends Base>(c:Collection<T>,actor:Principal,raw:Record<string,unknown>,fields:Omit<T,keyof Base>,extra:Record<string,string>={}){
 if(!rev(raw.expectedRevision)||raw.id!==undefined&&!validName(raw.id))throw new HttpError(400,'invalid_revision');const id=typeof raw.id==='string'?raw.id:randomUUID(),filter={tenantId:actor.tenantId,id:{$eq:id},...extra},old=await c.findOne(filter as never,transactionOptions());if((old?.revision??0)!==raw.expectedRevision||!old&&raw.id!==undefined)throw new HttpError(409,'directory_revision_conflict');
 if(!old&&await c.countDocuments({tenantId:actor.tenantId,...extra} as never,transactionOptions())>=200)throw new HttpError(409,'directory_limit');
 const row={...fields,tenantId:actor.tenantId,id,revision:raw.expectedRevision+1,updatedAt:new Date().toISOString()} as T;
 try{if(old){if(!(await c.replaceOne({...filter,revision:old.revision} as never,row as never,transactionOptions())).modifiedCount)throw new HttpError(409,'directory_revision_conflict');}else await c.insertOne(row as never,transactionOptions());}catch(e){if(e&&typeof e==='object'&&'code'in e&&e.code===11000)throw new HttpError(409,'directory_duplicate');throw e;}return clean(row);
 }
 async realm(actor:Principal,raw:unknown){if(!jsonObject(raw)||!text(raw.name,100)||!slug(raw.name)||!text(raw.description,2000)||!validEmail(raw.contactEmail)||!['active','suspended'].includes(String(raw.status)))throw new HttpError(400,'invalid_realm');
 await this.fence(actor);const settings=raw.settings;if(!jsonObject(settings)||!jsonObject(settings.passwordPolicy)||!jsonObject(settings.session))throw new HttpError(400,'invalid_realm_settings');const p=settings.passwordPolicy,s=settings.session;if(!rev(p.minLength)||p.minLength<12||p.minLength>128||typeof p.requireNumbers!=='boolean'||typeof p.requireSymbols!=='boolean'||!rev(s.tokenTTLMinutes)||s.tokenTTLMinutes<5||s.tokenTTLMinutes>1440)throw new HttpError(400,'invalid_realm_settings');
 return this.save(this.realms,actor,raw,{name:raw.name.trim(),slug:slug(raw.name),description:raw.description,contactEmail:raw.contactEmail,status:raw.status as Realm['status'],settings:{passwordPolicy:{minLength:p.minLength,requireNumbers:p.requireNumbers,requireSymbols:p.requireSymbols},session:{tokenTTLMinutes:s.tokenTTLMinutes}}});
 }
 async inventory(actor:Principal,id:string){await this.scope(actor,id);const filter={tenantId:actor.tenantId,realmId:id};const users=await this.users.find(filter,transactionOptions()).limit(200).toArray(),groups=await this.groups.find(filter,transactionOptions()).limit(200).toArray();return {users:users.map(clean),groups:groups.map(g=>({...clean(g),members:users.filter(u=>u.groups.includes(g.id)).map(u=>u.id)}))};}
 async user(actor:Principal,id:string,raw:unknown,repos:Repositories){if(!jsonObject(raw)||!validName(raw.userId)||!['active','disabled'].includes(String(raw.status))||!jsonObject(raw.profile)||Object.keys(raw.profile).length>30||!Object.entries(raw.profile).every(([k,v])=>validName(k)&&text(v,200))||!Array.isArray(raw.groups)||raw.groups.length>50||!raw.groups.every(validName)||new Set(raw.groups).size!==raw.groups.length)throw new HttpError(400,'invalid_realm_user');await this.fence(actor);if((await this.scope(actor,id)).status!=='active')throw new HttpError(409,'realm_suspended');
 const member=(await repos.identity.members(actor.tenantId)).find(m=>m.userId===raw.userId&&m.active);if(!member)throw new HttpError(400,'invalid_realm_member');if(await this.groups.countDocuments({tenantId:actor.tenantId,realmId:id,id:{$in:raw.groups as string[]}},transactionOptions())!==raw.groups.length)throw new HttpError(400,'invalid_realm_group');return this.save(this.users,actor,raw,{realmId:id,userId:member.userId,email:member.email,status:raw.status as User['status'],profile:raw.profile as Record<string,string>,groups:raw.groups as string[]},{realmId:id});
 }
 async group(actor:Principal,id:string,raw:unknown){if(!jsonObject(raw)||!text(raw.name,100)||!raw.name.trim()||!text(raw.description,2000)||raw.parentGroupId!==null&&!validName(raw.parentGroupId))throw new HttpError(400,'invalid_group');await this.fence(actor);if((await this.scope(actor,id)).status!=='active')throw new HttpError(409,'realm_suspended');const groups=await this.groups.find({tenantId:actor.tenantId,realmId:id},transactionOptions()).limit(201).toArray();const seen=new Set<string>();let parent=raw.parentGroupId;while(parent!==null){if(parent===raw.id||seen.has(parent))throw new HttpError(409,'group_cycle');seen.add(parent);const row=groups.find(g=>g.id===parent);if(!row)throw new HttpError(400,'invalid_parent_group');parent=row.parentGroupId;}return this.save(this.groups,actor,raw,{realmId:id,name:raw.name.trim(),description:raw.description,parentGroupId:raw.parentGroupId as string|null},{realmId:id});}
}
