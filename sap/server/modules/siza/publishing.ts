import {randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import {publicationBlocks,staticHtml} from '../../../shared/content.ts';
import type {ContentBlock} from '../../../shared/content.ts';
import {transactionOptions} from '../../db/transaction.ts';
import type {Repositories} from '../../db/contracts.ts';
import {HttpError} from '../../app/errors.ts';
interface Asset {tenantId:string;id:string;ownerId:string;name:string;mime:'image/png'|'image/jpeg';base64:string;size:number;public:boolean;createdAt:Date}
interface PageSpec {slug:string;recordId:string;revision:number}
interface Deployment {tenantId:string;id:string;site:string;revision:number;pages:Array<PageSpec & {title:string;html:string}>;createdAt:Date}
interface Site {tenantId:string;slug:string;activeId:string|null;revision:number;updatedAt:Date}
interface Fence {tenantId:string;revision:number}
export const validSlug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/.test(v);
function mimeOf(bytes:Buffer):Asset['mime']|null{
 if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR')return 'image/png';
 if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217)return 'image/jpeg';return null;
}
const presentAsset=({id,name,mime,size,public:isPublic,createdAt}:Asset)=>({id,name,mime,size,public:isPublic,createdAt});
export class PublishingRepository{
 readonly assets:Collection<Asset>;readonly sites:Collection<Site>;readonly deployments:Collection<Deployment>;readonly fences:Collection<Fence>;
 constructor(db:Db){this.assets=db.collection<Asset>('sap_siza_assets');this.sites=db.collection<Site>('sap_siza_sites');this.deployments=db.collection<Deployment>('sap_siza_deployments');this.fences=db.collection<Fence>('sap_siza_publish_fences');}
 async initialize(){await Promise.all([this.assets.createIndex({tenantId:1,id:1},{unique:true}),this.sites.createIndex({tenantId:1,slug:1},{unique:true}),this.deployments.createIndex({tenantId:1,site:1,id:1},{unique:true}),this.deployments.createIndex({tenantId:1,site:1,revision:1},{unique:true}),this.fences.createIndex({tenantId:1},{unique:true})]);}
 async fence(tenantId:string){if(!transactionOptions().session)throw Error('Publishing requires transaction');await this.fences.updateOne({tenantId:{$eq:tenantId}},{$inc:{revision:1},$setOnInsert:{tenantId}},{...transactionOptions(),upsert:true});}
 async registerAsset(actor:Principal,repos:Repositories,fileId:string,isPublic:boolean){
  await this.fence(actor.tenantId);
  const row=await repos.vaulta.download(actor,fileId,true).catch(error=>{if(error instanceof HttpError&&error.code==='file_not_found')throw new HttpError(400,'invalid_asset_file');throw error;});
  if(row.size>131072)throw new HttpError(400,'invalid_asset_file');
  const bytes=Buffer.from(row.base64,'base64'),mime=mimeOf(bytes);
  if(!mime)throw new HttpError(400,'unsupported_image');
  const existing=await this.assets.countDocuments({tenantId:actor.tenantId},transactionOptions());
  if(existing>=80)throw new HttpError(409,'asset_limit');
  const asset:Asset={tenantId:actor.tenantId,id:randomUUID(),ownerId:actor.userId,name:row.name,mime,base64:row.base64,size:row.size,public:isPublic,createdAt:new Date()};
  await this.assets.insertOne(asset,transactionOptions());return presentAsset(asset);
 }
 async listAssets(tenantId:string){return (await this.assets.find({tenantId},{projection:{base64:0}}).sort({createdAt:-1,id:1}).limit(80).toArray()).map(presentAsset);}
 async asset(tenantId:string,id:string,isPublic=false){
  const row=await this.assets.findOne({tenantId,id:{$eq:id},...(isPublic?{public:true}:{})},transactionOptions());
  if(!row)throw new HttpError(404,'asset_not_found');
  return {mime:row.mime,base64:row.base64};
 }
 async images(tenantId:string,blocks:ContentBlock[],isPublic:boolean){
  const ids=[...new Set(blocks.filter(x=>x.kind==='image'&&x.assetId).map(x=>x.assetId!))];
  const result:Record<string,string>={};
  if(ids.length>20)throw new HttpError(409,'image_limit');
  for(const id of ids){const row=await this.asset(tenantId,id,isPublic);result[id]='data:'+row.mime+';base64,'+row.base64;}
  return result;
 }
 async removeAsset(actor:Principal,id:string,repos?:Repositories){
  await this.fence(actor.tenantId);
  if(repos)await repos.siza.assertAssetUnused(actor.tenantId,id);
  const result=await this.assets.deleteOne({tenantId:actor.tenantId,id:{$eq:id},...(['owner','admin'].includes(actor.role)?{}:{ownerId:actor.userId})},transactionOptions());
  if(!result.deletedCount)throw new HttpError(404,'asset_not_found');return {deleted:true};
 }
 async deploy(actor:Principal,repos:Repositories,slug:string,expected:number,pages:PageSpec[]){
  await this.fence(actor.tenantId);
  const site=await this.sites.findOne({tenantId:actor.tenantId,slug:{$eq:slug}},transactionOptions());
  if((site?.revision??0)!==expected)throw new HttpError(409,'revision_conflict');
  if(await this.deployments.countDocuments({tenantId:actor.tenantId},transactionOptions())>=100)throw new HttpError(409,'deployment_limit');
  const rendered:Deployment['pages']=[];
  let total=0;
  for(const spec of pages){
   const page=await repos.siza.publicRecord(actor.tenantId,'web-builder',spec.recordId);
   if(page.revision!==spec.revision)throw new HttpError(409,'revision_conflict');
   const blocks=publicationBlocks(page.data),images=await this.images(actor.tenantId,blocks,true);
   const html=staticHtml(page.name,blocks,images);total+=Buffer.byteLength(html);
   if(total>4*1024*1024)throw new HttpError(409,'deployment_size_limit');
   rendered.push({...spec,title:page.name,html});
  }
  const id=randomUUID(),revision=expected+1,createdAt=new Date();
  await this.deployments.insertOne({tenantId:actor.tenantId,id,site:slug,revision,pages:rendered,createdAt},transactionOptions());
  await this.sites.updateOne({tenantId:actor.tenantId,slug:{$eq:slug}},{$set:{activeId:id,revision,updatedAt:createdAt},$setOnInsert:{tenantId:actor.tenantId,slug}},{...transactionOptions(),upsert:true});
  return {id,slug,revision,pages:rendered.map(({slug:page,title})=>({slug:page,title}))};
 }
 async listSites(tenantId:string){return this.sites.find({tenantId},{projection:{_id:0,tenantId:0}}).sort({slug:1}).limit(100).toArray();}
 async history(tenantId:string,slug:string){return (await this.deployments.find({tenantId,site:{$eq:slug}},{projection:{'pages.html':0,_id:0,tenantId:0}}).sort({revision:-1}).limit(100).toArray());}
 async activate(actor:Principal,slug:string,id:string|null,expected:number){
  await this.fence(actor.tenantId);
  if(id!==null&&!await this.deployments.findOne({tenantId:actor.tenantId,site:{$eq:slug},id:{$eq:id}},{projection:{_id:1},...transactionOptions()}))throw new HttpError(404,'deployment_not_found');
  const site=await this.sites.findOneAndUpdate({tenantId:actor.tenantId,slug:{$eq:slug},revision:{$eq:expected}},{$set:{activeId:id,updatedAt:new Date()},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});
  if(!site)throw new HttpError(409,'revision_conflict');return {slug,activeId:id,revision:site.revision};
 }
 async page(tenantId:string,slug:string,page:string){
  const site=await this.sites.findOne({tenantId,slug:{$eq:slug}},transactionOptions());
  if(!site?.activeId)throw new HttpError(404,'site_not_published');
  const deployment=await this.deployments.findOne({tenantId,site:{$eq:slug},id:site.activeId},transactionOptions());
  const found=deployment?.pages.find(x=>x.slug===page);
  if(!found)throw new HttpError(404,'page_not_found');return found.html;
 }
}
