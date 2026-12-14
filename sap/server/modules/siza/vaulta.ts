import { randomUUID, randomBytes, createHash } from 'node:crypto';
import type { Collection, Db, Filter } from 'mongodb';
import type { Principal } from '../../../shared/identity.ts';
import type { VaultaItem } from '../../../shared/vaulta.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { digestToken } from '../../identity/credentials.ts';
import { HttpError } from '../../app/errors.ts';
import {MongoVaultaObjects,type VaultaObjectStore} from './vaulta-objects.ts';

interface Stored extends Omit<VaultaItem, 'starred'> { tenantId: string; base64?: string; objectSha256?:string; starredBy: string[]; sharedWith: string[]; memberGrants?:{userId:string;expiresAt:string|null;permission?:'read'|'write'}[]; trashRoot?: string }
interface Upload {tenantId:string;id:string;ownerId:string;name:string;parentId:string|null;size:number;received:number;parts:string[];expectedSha256?:string;expiresAt:Date}
interface Share {tenantId:string;id:string;fileId:string;digest:string;expiresAt:Date;ownerId:string}
interface Fence {tenantId:string;version:number}
export const MAX_VAULTA_FILE=8*1024*1024;
export const VAULTA_QUOTA=64*1024*1024;
const admin = (actor: Principal) => actor.role === 'owner' || actor.role === 'admin';
export class VaultaRepository {
  readonly items: Collection<Stored>;
  readonly objects:VaultaObjectStore;
  get replica(){if(!(this.objects instanceof MongoVaultaObjects))throw new HttpError(409,'replication_provider_unavailable');return this.objects.replica;}
  async stageReplica(actor:Principal,id:string){if(!admin(actor))throw new HttpError(403,'forbidden');await this.fence(actor.tenantId);await this.objects.read(actor.tenantId,id);await this.replica.stage(actor.tenantId,id,'put');return {queued:true,provider:'mock-s3'};}
  readonly uploads:Collection<Upload>;
  readonly shares:Collection<Share>;
  readonly fences:Collection<Fence>;
  constructor(db: Db,objects:VaultaObjectStore=new MongoVaultaObjects(db)) { this.objects=objects;this.items = db.collection<Stored>('sap_vaulta_items');this.uploads=db.collection<Upload>('sap_vaulta_uploads');this.shares=db.collection<Share>('sap_vaulta_shares');this.fences=db.collection<Fence>('sap_vaulta_fences'); }
  async initialize() {
    await Promise.all([
      this.objects.initialize(),
      this.fences.createIndex({tenantId:1},{unique:true}),
      this.uploads.createIndex({tenantId:1,id:1},{unique:true}),
      this.uploads.createIndex({expiresAt:1},{expireAfterSeconds:0}),
      this.shares.createIndex({digest:1},{unique:true}),
      this.shares.createIndex({tenantId:1,fileId:1,id:1}),
      this.shares.createIndex({expiresAt:1},{expireAfterSeconds:0}),
      this.items.createIndex({ tenantId: 1, id: 1 }, { unique: true }),
      this.items.createIndex({ tenantId: 1, ownerId: 1, parentId: 1, name: 1 }, { unique: true, partialFilterExpression: { trashed: false } }),
      this.items.createIndex({ tenantId: 1, parentId: 1, trashed: 1 }),
      this.items.createIndex({ tenantId: 1, sharedWith: 1, trashed: 1 }),
    ]);
  }
  async fence(tenantId:string){
    if(!transactionOptions().session)throw new Error('Vaulta mutations require a transaction');
    await this.fences.updateOne({tenantId:{$eq:tenantId}},{$inc:{version:1},$setOnInsert:{tenantId}},{...transactionOptions(),upsert:true});
  }
  async usage(tenantId:string){
    const rows=await this.items.aggregate<{bytes:number;items:number}>([{$match:{tenantId}},{$group:{_id:null,bytes:{$sum:'$size'},items:{$sum:1}}}],transactionOptions()).toArray();
    return {bytes:rows[0]?.bytes??0,items:rows[0]?.items??0,quotaBytes:VAULTA_QUOTA,maxItems:1000,maxFileBytes:MAX_VAULTA_FILE};
  }
  async reserve(actor:Principal,bytes:number){
    const usage=await this.usage(actor.tenantId);
    const reserved=await this.uploads.aggregate<{bytes:number;items:number}>([{$match:{tenantId:actor.tenantId,expiresAt:{$gt:new Date()}}},{$group:{_id:null,bytes:{$sum:'$size'},items:{$sum:1}}}],transactionOptions()).toArray();
    if(usage.bytes+(reserved[0]?.bytes??0)+bytes>VAULTA_QUOTA||usage.items+(reserved[0]?.items??0)>=1000)throw new HttpError(409,'quota_exceeded');
  }
  async beginUpload(actor:Principal,name:string,parentId:string|null,size:number,expectedSha256?:string){
    await this.fence(actor.tenantId);await this.reserve(actor,size);
    if(size<1||size>MAX_VAULTA_FILE||!Number.isSafeInteger(size)||expectedSha256!==undefined&&!/^[a-f0-9]{64}$/.test(expectedSha256))throw new HttpError(400,'invalid_size');
    if(await this.uploads.countDocuments({tenantId:actor.tenantId,expiresAt:{$gt:new Date()}},transactionOptions())>=8)throw new HttpError(409,'upload_limit');
    await this.writableParent(actor,parentId);
    const id=randomUUID();await this.uploads.insertOne({tenantId:actor.tenantId,id,ownerId:actor.userId,name,parentId,size,received:0,parts:[],...(expectedSha256?{expectedSha256}:{}),expiresAt:new Date(Date.now()+3600000)},transactionOptions());
    return {id,offset:0,maxChunkBytes:131072};
  }
  async chunk(actor:Principal,id:string,offset:number,base64:string){
    const bytes=Buffer.from(base64,'base64').length;
    if(bytes<1||bytes>131072||Buffer.from(base64,'base64').toString('base64')!==base64)throw new HttpError(400,'invalid_chunk');
    const filter={tenantId:actor.tenantId,ownerId:actor.userId,id:{$eq:id},expiresAt:{$gt:new Date()}};
    const row=await this.uploads.findOne(filter,transactionOptions());
    if(!row)throw new HttpError(404,'upload_not_found');
    if(row.received!==offset||row.received+bytes>row.size||row.parts.length>=64)throw new HttpError(409,'upload_offset_conflict');
    const next=await this.uploads.updateOne({...filter,received:{$eq:offset}},{$push:{parts:base64},$inc:{received:bytes}},transactionOptions());
    if(!next.modifiedCount)throw new HttpError(409,'upload_offset_conflict');
    return {offset:offset+bytes};
  }
  async finishUpload(actor:Principal,id:string){
    const filter={tenantId:actor.tenantId,ownerId:actor.userId,id:{$eq:id},expiresAt:{$gt:new Date()}};
    const row=await this.uploads.findOne(filter,transactionOptions());
    if(!row)throw new HttpError(404,'upload_not_found');
    if(row.received!==row.size)throw new HttpError(409,'upload_incomplete');
    const bytes=Buffer.concat(row.parts.map(x=>Buffer.from(x,'base64')));
    if(bytes.length!==row.size)throw new HttpError(409,'upload_incomplete');
    if(row.expectedSha256&&createHash('sha256').update(bytes).digest('hex')!==row.expectedSha256)throw new HttpError(409,'upload_digest_conflict');
    await this.fence(actor.tenantId);await this.uploads.deleteOne(filter,transactionOptions());
    const file=await this.create(actor,row.name,row.parentId,bytes.toString('base64'));return file;
  }
  async uploadStatus(actor:Principal,id:string){
    const row=await this.uploads.findOne({tenantId:actor.tenantId,ownerId:actor.userId,id:{$eq:id},expiresAt:{$gt:new Date()}},transactionOptions());if(!row)throw new HttpError(404,'upload_not_found');return {id:row.id,name:row.name,size:row.size,offset:row.received,expectedSha256:row.expectedSha256,expiresAt:row.expiresAt,maxChunkBytes:131072};
  }
  async abortUpload(actor:Principal,id:string){
    await this.uploads.deleteOne({tenantId:actor.tenantId,ownerId:actor.userId,id:{$eq:id}},transactionOptions());return {aborted:true};
  }
  async descendants(tenantId:string,id:string){
    const result:Stored[]=[];let frontier=[id];const seen=new Set(frontier);
    while(frontier.length){
      const rows=await this.items.find({tenantId,parentId:{$in:frontier}},{projection:{base64:0},...transactionOptions()}).limit(501).toArray();
      frontier=[];
      for(const row of rows){if(seen.has(row.id)||result.length>=500)throw new HttpError(409,'folder_tree_limit');seen.add(row.id);result.push(row);frontier.push(row.id);}
    }
    return result;
  }
  async issueShare(actor:Principal,id:string,hours:number){
    await this.fence(actor.tenantId);
    const row=await this.items.findOne({...this.owned(actor),id:{$eq:id},kind:'file',trashed:false},transactionOptions());
    if(!row)throw new HttpError(404,'file_not_found');
    if(await this.shares.countDocuments({tenantId:actor.tenantId,fileId:id,expiresAt:{$gt:new Date()}},transactionOptions())>=10)throw new HttpError(409,'share_limit');
    const token=randomBytes(32).toString('base64url'),shareId=randomUUID(),expiresAt=new Date(Date.now()+hours*3600000);
    await this.shares.insertOne({tenantId:actor.tenantId,id:shareId,fileId:id,digest:await digestToken(token),expiresAt,ownerId:row.ownerId},transactionOptions());
    return {id:shareId,token,expiresAt};
  }
  async listShares(actor:Principal,id:string){
    if(!await this.items.findOne({...this.owned(actor),id:{$eq:id},kind:'file'},transactionOptions()))throw new HttpError(404,'file_not_found');
    return this.shares.find({tenantId:actor.tenantId,fileId:{$eq:id},expiresAt:{$gt:new Date()}},{projection:{_id:0,digest:0,tenantId:0,ownerId:0}}).limit(10).toArray();
  }
  async revokeShare(actor:Principal,id:string,shareId:string){
    await this.fence(actor.tenantId);
    if(!await this.items.findOne({...this.owned(actor),id:{$eq:id},kind:'file'},transactionOptions()))throw new HttpError(404,'file_not_found');
    await this.shares.deleteOne({tenantId:actor.tenantId,fileId:{$eq:id},id:{$eq:shareId}},transactionOptions());return {revoked:true};
  }
  async publicDownload(token:string,active:(tenantId:string)=>Promise<boolean>){
    const share=await this.shares.findOne({digest:await digestToken(token),expiresAt:{$gt:new Date()}},transactionOptions());
    if(!share||!await active(share.tenantId))throw new HttpError(404,'share_not_found');
    const row=await this.items.findOne({tenantId:share.tenantId,id:share.fileId,kind:'file',trashed:false},transactionOptions());
    if(!row)throw new HttpError(404,'share_not_found');
    return {name:row.name,...await this.content(row)};
  }
  async emptyTrash(actor:Principal,expiredOnly:boolean){
    await this.fence(actor.tenantId);
    const filter:Filter<Stored>={...this.owned(actor),trashed:true,$or:[{trashRoot:{$exists:false}},{trashRoot:''},{$expr:{$eq:['$trashRoot','$id']}}],...(expiredOnly?{updatedAt:{$lte:new Date(Date.now()-30*86400000).toISOString()}}:{})};
    const rows=await this.items.find(filter,transactionOptions()).sort({updatedAt:1,id:1}).limit(5).toArray();let deleted=0;for(const row of rows)deleted+=(await this.purge(actor,row.id,row.revision)).deleted;
    return {deleted,remaining:await this.items.countDocuments(filter,transactionOptions())};
  }
  async purge(actor:Principal,id:string,revision:number){
    await this.fence(actor.tenantId);
    const row=await this.items.findOne({...this.owned(actor),id:{$eq:id},revision:{$eq:revision},trashed:true},transactionOptions());
    if(!row)throw new HttpError(404,'item_not_found');
    if(row.trashRoot&&row.trashRoot!==row.id)throw new HttpError(409,'purge_parent_first');
    const children=row.kind==='folder'?await this.descendants(actor.tenantId,row.id):[];
    if(children.some(x=>!x.trashed))throw new HttpError(409,'folder_not_trashed');
    const ids=[row.id,...children.map(x=>x.id)];
    await this.objects.remove(actor.tenantId,ids);
    await this.items.deleteMany({tenantId:actor.tenantId,id:{$in:ids}},transactionOptions());
    await this.shares.deleteMany({tenantId:actor.tenantId,fileId:{$in:ids}},transactionOptions());
    return {deleted:ids.length};
  }
  memberAccess(userId:string):Filter<Stored> {return {$or:[{sharedWith:userId,'memberGrants.userId':{$ne:userId}},{memberGrants:{$elemMatch:{userId,$or:[{expiresAt:null},{expiresAt:{$gt:new Date().toISOString()}}]}}}]};}
  async inherited(actor:Principal,writeOnly=false){
    const roots=await this.items.find({tenantId:actor.tenantId,kind:'folder',trashed:false,...(writeOnly?{memberGrants:{$elemMatch:{userId:actor.userId,permission:'write',$or:[{expiresAt:null},{expiresAt:{$gt:new Date().toISOString()}}]}}}:this.memberAccess(actor.userId))},{...transactionOptions(),projection:{base64:0}}).limit(1001).toArray();
    if(roots.length>1000)throw new HttpError(409,'share_scope_limit');
    const ids=new Set<string>();let frontier=roots.map(x=>x.id);
    while(frontier.length){const next=await this.items.find({tenantId:actor.tenantId,parentId:{$in:frontier},trashed:false},{...transactionOptions(),projection:{id:1,kind:1}}).limit(1001).toArray();frontier=[];for(const child of next){if(ids.has(child.id))continue;ids.add(child.id);if(ids.size>1000)throw new HttpError(409,'share_scope_limit');if(child.kind==='folder')frontier.push(child.id);}}
    return [...ids];
  }
  async visible(actor: Principal): Promise<Filter<Stored>> {
    return { tenantId: actor.tenantId, ...(admin(actor) ? {} : { $or: [{ ownerId: actor.userId }, this.memberAccess(actor.userId),{id:{$in:await this.inherited(actor)}}] }) };
  }
  owned(actor: Principal): Filter<Stored> {
    return { tenantId: actor.tenantId, ...(admin(actor) ? {} : { ownerId: actor.userId }) };
  }
  view(actor: Principal, row: Stored): VaultaItem {
    const { id, kind, name, parentId, ownerId, size, trashed, revision, updatedAt } = row;
    return { id, kind, name, parentId, ownerId, size, trashed, revision, updatedAt, starred: row.starredBy.includes(actor.userId) };
  }
  async parent(actor: Principal, parentId: string | null, ownerId: string) {
    if (parentId === null) return;
    const folder = await this.items.findOne({ tenantId: actor.tenantId, ownerId: { $eq: String(ownerId) }, id: { $eq: String(parentId) }, kind: 'folder', trashed: false }, transactionOptions());
    if (!folder) throw new HttpError(404, 'folder_not_found');
    // Fence a concurrent folder mutation, including trash.
    await this.items.updateOne({ tenantId: actor.tenantId, id: { $eq: String(parentId) }, revision: folder.revision, trashed: false }, { $inc: { revision: 1 } }, transactionOptions());
  }
  async writableParent(actor:Principal,parentId:string|null){
    if(parentId===null)return actor.userId;
    const folder=await this.items.findOne({tenantId:actor.tenantId,id:{$eq:parentId},kind:'folder',trashed:false},transactionOptions());
    if(!folder)throw new HttpError(404,'folder_not_found');
    if(folder.ownerId!==actor.userId){const direct=(folder.memberGrants??[]).some(g=>g.userId===actor.userId&&g.permission==='write'&&(g.expiresAt===null||Date.parse(g.expiresAt)>Date.now()));if(!direct&&!(await this.inherited(actor,true)).includes(folder.id))throw new HttpError(404,'folder_not_found');}
    await this.parent(actor,parentId,folder.ownerId);return folder.ownerId;
  }
  async list(actor: Principal, parentId: string | null, mode: 'folder' | 'trash' | 'starred' | 'shared' | 'search', query = '') {
    const filter: Filter<Stored> = { ...await this.visible(actor), trashed: mode === 'trash' };
    if (mode === 'folder') filter.parentId = { $eq: parentId === null ? null : String(parentId) };
    if (mode === 'shared') filter.$and=[this.memberAccess(actor.userId)];
    if(mode==='trash')Object.assign(filter,this.owned(actor),{$or:undefined});if(mode==='trash')delete filter.$or;
    if (mode === 'starred') filter.starredBy = actor.userId;
    if (mode === 'search') filter.name = { $regex: query.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    return (await this.items.find(filter, { projection: { base64: 0 }, ...transactionOptions() }).sort({ kind: -1, name: 1, id: 1 }).limit(200).toArray()).map(x => this.view(actor, x));
  }
  async create(actor: Principal, name: string, parentId: string | null, base64?: string) {
    await this.fence(actor.tenantId);
    const size=base64===undefined?0:Buffer.from(base64,'base64').length;
    if(size>MAX_VAULTA_FILE)throw new HttpError(400,'invalid_size');
    await this.reserve(actor,size);
    const ownerId=await this.writableParent(actor,parentId);
    const id=randomUUID(),object=base64===undefined?undefined:await this.objects.put(actor.tenantId,id,base64);
    const row: Stored = { tenantId: actor.tenantId, ownerId, id, kind: base64 === undefined ? 'folder' : 'file', name, parentId, size: base64 === undefined ? 0 : Buffer.from(base64, 'base64').length,
      ...(object===undefined?{}:{objectSha256:object.sha256}), trashed: false, starredBy: [], sharedWith: [], revision: 1, updatedAt: new Date().toISOString() };
    try { await this.items.insertOne(row, transactionOptions()); } catch (e) { this.conflict(e); }
    return this.view(actor, row);
  }
  conflict(error: unknown): never {
    if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new HttpError(409, 'name_conflict');
    throw error;
  }
  async migrateInline(actor:Principal,limit:number){
    if(!admin(actor))throw new HttpError(403,'forbidden');
    await this.fence(actor.tenantId);
    const rows=await this.items.find({tenantId:actor.tenantId,kind:'file',base64:{$exists:true},objectSha256:{$exists:false}},transactionOptions()).sort({id:1}).limit(limit).toArray();
    for(const row of rows){
      const content=await this.content(row),object=await this.objects.put(actor.tenantId,row.id,content.base64);
      const result=await this.items.updateOne({tenantId:actor.tenantId,id:row.id,revision:row.revision,objectSha256:{$exists:false}},{$set:{objectSha256:object.sha256},$unset:{base64:''}},transactionOptions());
      if(!result.modifiedCount)throw new HttpError(409,'object_migration_conflict');
    }
    const remaining=await this.items.countDocuments({tenantId:actor.tenantId,kind:'file',base64:{$exists:true},objectSha256:{$exists:false}},transactionOptions());
    return {migrated:rows.length,remaining,provider:'mongo-local'};
  }
  async content(row:Stored){
    if(row.objectSha256!==undefined){
      const object=await this.objects.read(row.tenantId,row.id);
      if(object.sha256!==row.objectSha256||object.size!==row.size)throw new HttpError(409,'file_integrity_conflict');
      return {base64:object.base64,size:object.size,sha256:object.sha256};
    }
    // Legacy inline rows remain readable; new writes use immutable objects only.
    if(row.base64===undefined)throw new HttpError(409,'file_content_missing');
    const bytes=Buffer.from(row.base64,'base64');if(bytes.length!==row.size||bytes.toString('base64')!==row.base64)throw new HttpError(409,'file_integrity_conflict');
    return {base64:row.base64,size:row.size,sha256:createHash('sha256').update(bytes).digest('hex')};
  }
  async download(actor: Principal, id: string,ownerOnly=false) {
    const row = await this.items.findOne({ ...(ownerOnly?this.owned(actor):await this.visible(actor)), id:{$eq:id}, kind: 'file', trashed: false }, transactionOptions());
    if (!row) throw new HttpError(404, 'file_not_found');
    return {name:row.name,...await this.content(row)};
  }
  async mutate(actor: Principal, id: string, revision: number, action: 'rename' | 'move' | 'trash' | 'restore' | 'copy', value?: string | null) {
    await this.fence(actor.tenantId);
    const access:Filter<Stored>=action==='rename'&&!admin(actor)?{tenantId:actor.tenantId,$or:[{ownerId:actor.userId},{memberGrants:{$elemMatch:{userId:actor.userId,permission:'write',$or:[{expiresAt:null},{expiresAt:{$gt:new Date().toISOString()}}]}}},{id:{$in:await this.inherited(actor,true)}}]}:this.owned(actor);
    const row = await this.items.findOne({ ...access, id }, transactionOptions());
    if (!row) throw new HttpError(404, 'item_not_found');
    if (row.revision !== revision) throw new HttpError(409, 'revision_conflict');
    if (row.trashed && action !== 'restore') throw new HttpError(409, 'item_trashed');
    if (!row.trashed && action === 'restore') throw new HttpError(409, 'not_trashed');
    if (action === 'copy') {
      if (typeof value !== 'string') throw new HttpError(400, 'invalid_copy');
      const parentId=row.ownerId===actor.userId?row.parentId:null;
      if(row.kind==='file'){
        return this.create(actor,value,parentId,(await this.content(row)).base64);
      }
      // Breadth-first metadata traversal, no trashed descendants or cross-owner copies.
      const descendants=await this.descendants(actor.tenantId,row.id);
      const active=[row,...descendants.filter(x=>!x.trashed)];
      if(active.some(x=>x.ownerId!==row.ownerId))throw new HttpError(409,'folder_owner_mismatch');
      const usage=await this.usage(actor.tenantId),bytes=active.reduce((sum,x)=>sum+x.size,0);
      const reserved=await this.uploads.aggregate<{bytes:number;items:number}>([{$match:{tenantId:actor.tenantId,expiresAt:{$gt:new Date()}}},{$group:{_id:null,bytes:{$sum:'$size'},items:{$sum:1}}}],transactionOptions()).toArray();
      if(usage.bytes+(reserved[0]?.bytes??0)+bytes>VAULTA_QUOTA||usage.items+(reserved[0]?.items??0)+active.length>1000)throw new HttpError(409,'quota_exceeded');
      await this.parent(actor,parentId,actor.userId);
      const ids=new Map<string,string>();
      let root:Stored|undefined;
      for(const item of active){
        const isRoot=item.id===row.id;
        const destination=isRoot?parentId:ids.get(item.parentId??'');
        if(destination===undefined)throw new HttpError(409,'folder_tree_invalid');
        const id=randomUUID();
        const source=item.kind==='file'?await this.items.findOne({tenantId:actor.tenantId,id:item.id,ownerId:row.ownerId,trashed:false,kind:'file'},transactionOptions()):null;
        if(item.kind==='file'&&(!source||source.size!==item.size))throw new HttpError(409,'file_content_missing');
        const object=source?await this.objects.put(actor.tenantId,id,(await this.content(source)).base64):undefined;
        const next:Stored={tenantId:actor.tenantId,id,ownerId:actor.userId,parentId:destination,kind:item.kind,name:isRoot?value:item.name,size:item.size,
          ...(object?{objectSha256:object.sha256}:{}),trashed:false,starredBy:[],sharedWith:[],revision:1,updatedAt:new Date().toISOString()};
        try{await this.items.insertOne(next,transactionOptions());}catch(e){this.conflict(e);}
        ids.set(item.id,id);if(isRoot)root=next;
      }
      if(!root)throw new Error('Missing copied folder');
      return this.view(actor,root);
    }
    const children=row.kind==='folder'&&['move','trash','restore'].includes(action)?await this.descendants(actor.tenantId,row.id):[];
    if(action==='move'&&(value===id||children.some(x=>x.id===value)))throw new HttpError(409,'invalid_parent');
    if(action==='restore'&&row.trashRoot&&row.trashRoot!==row.id)throw new HttpError(409,'restore_parent_first');
    if (action === 'move') await this.parent(actor, value ?? null, row.ownerId);
    if (action === 'restore') await this.parent(actor, row.parentId, row.ownerId);
    const patch = action === 'rename' ? { name: String(value) } : action === 'move' ? { parentId: value == null ? null : String(value) } : action==='trash'?{trashed:true,trashRoot:row.id}:{trashed:false,trashRoot:''};
    if(action==='trash'){
      const ids=[row.id,...children.filter(x=>!x.trashed).map(x=>x.id)];
      await this.items.updateMany({tenantId:actor.tenantId,id:{$in:ids.filter(x=>x!==row.id)},trashed:false},{$set:{trashed:true,trashRoot:row.id,updatedAt:new Date().toISOString()},$inc:{revision:1}},transactionOptions());
      await this.shares.deleteMany({tenantId:actor.tenantId,fileId:{$in:ids}},transactionOptions());
      await this.items.updateMany({tenantId:actor.tenantId,id:{$in:ids}},{$set:{sharedWith:[],memberGrants:[]}},transactionOptions());
    }
    if(action==='restore')await this.items.updateMany({tenantId:actor.tenantId,id:{$in:children.filter(x=>x.trashRoot===row.id).map(x=>x.id)},trashed:true},{$set:{trashed:false,trashRoot:'',updatedAt:new Date().toISOString()},$inc:{revision:1}},transactionOptions());
    try {
      const next = await this.items.findOneAndUpdate({ ...access, id: { $eq: String(id) }, revision: { $eq: Number(revision) } }, { $set: { ...patch, updatedAt: new Date().toISOString() }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
      if (!next) throw new HttpError(409, 'revision_conflict');
      return this.view(actor, next);
    } catch (e) { this.conflict(e); }
  }
  async star(actor: Principal, id: string, enabled: boolean) {
    const result = await this.items.updateOne({ ...await this.visible(actor), id, trashed: false }, enabled ? { $addToSet: { starredBy: actor.userId } } : { $pull: { starredBy: actor.userId } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(404, 'item_not_found');
    return { starred: enabled };
  }
  async share(actor: Principal, id: string, userId: string, enabled: boolean,expiresAt:string|null=null,permission:'read'|'write'='read') {
    await this.fence(actor.tenantId);
    if(expiresAt!==null&&(!Number.isFinite(Date.parse(expiresAt))||Date.parse(expiresAt)<=Date.now()))throw new HttpError(400,'invalid_expiry');
    const row = await this.items.findOne({ ...this.owned(actor), id, trashed: false }, transactionOptions());
    if (!row) throw new HttpError(404, 'file_not_found');
    if (row.ownerId === userId) throw new HttpError(400, 'already_owner');
    const grants=(row.memberGrants??[]).filter(x=>x.userId!==userId);
    if(enabled)grants.push({userId,permission,expiresAt:expiresAt===null?null:new Date(expiresAt).toISOString()});
    await this.items.updateOne({ ...this.owned(actor), id },{$set:{memberGrants:grants,sharedWith:enabled?[...new Set([...row.sharedWith,userId])]:row.sharedWith.filter(x=>x!==userId)}},transactionOptions());
    return { shared: enabled };
  }
}
