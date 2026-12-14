import type {Collection,Db,Filter} from 'mongodb';
import {environments} from '../../../shared/podium/environments.ts';
import type {Environment} from '../../../shared/podium/environments.ts';
import type {DirectorySearchPage,DirectorySearchResult} from '../../../shared/podium/directory-search.ts';
import {jsonObject} from '../../../shared/validation.ts';
import {HttpError} from '../../app/errors.ts';
import {transactionOptions} from '../../db/transaction.ts';

const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const text=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=100;
const kinds=['service','library','app','tool'] as const;
type ProjectInput={id:string;name:string;environments:Environment[]};
type Project=ProjectInput&{tenantId:string;revision:number};
type ComponentInput={id:string;name:string;kind:typeof kinds[number];owner:string;documentation:string|null;version:string|null;status:'active'|'archived'};
type Component=ComponentInput&{tenantId:string;projectId:string;revision:number};
export function projectInput(raw:unknown):ProjectInput|null{
 if(!jsonObject(raw)||!slug(raw.id)||!text(raw.name)||!Array.isArray(raw.environments)||!raw.environments.length||raw.environments.length>environments.length||!raw.environments.every(x=>environments.some(e=>e===x))||new Set(raw.environments).size!==raw.environments.length)return null;
 return {id:raw.id,name:raw.name.trim(),environments:raw.environments as Environment[]};
}
export function componentInput(raw:unknown):ComponentInput|null{
 if(!jsonObject(raw)||!slug(raw.id)||!slug(raw.name)||!slug(raw.owner)||!kinds.some(k=>k===raw.kind)||(raw.status!==undefined&&raw.status!=='active'&&raw.status!=='archived'))return null;
 const version=raw.version??null;if(version!==null&&(typeof version!=='string'||version.length>100||!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?$/.test(version)))return null;
 let documentation:string|null=null;
 if(raw.documentation!==null&&raw.documentation!==undefined&&raw.documentation!==''){
  if(typeof raw.documentation!=='string'||raw.documentation.length>2048||/[\s\\\u0000-\u001f\u007f]/.test(raw.documentation))return null;
  try{const url=new URL(raw.documentation);if(url.protocol!=='https:'||url.username||url.password||!url.hostname)return null;documentation=url.href;}catch{return null;}
 }
 return {id:raw.id,name:raw.name,owner:raw.owner,kind:raw.kind as ComponentInput['kind'],documentation,version,status:raw.status==='archived'?'archived':'active'};
}
const projectView=({id,name,environments,revision}:Project)=>({id,name,environments,revision});
const componentView=({id,name,kind,owner,documentation,version,status,revision,projectId}:Component)=>({id,name,kind,owner,documentation,version,status,revision,projectId});
const duplicate=(e:unknown)=>typeof e==='object'&&e!==null&&'code' in e&&e.code===11000;
const literal=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export class PodiumCatalog{
 readonly projects:Collection<Project>;readonly components:Collection<Component>;
 constructor(db:Db){this.projects=db.collection<Project>('sap_podium_projects');this.components=db.collection<Component>('sap_podium_components');}
 async initialize(){await Promise.all([this.projects.createIndex({tenantId:1,id:1},{unique:true}),this.components.createIndex({tenantId:1,projectId:1,id:1},{unique:true}),this.components.createIndex({tenantId:1,projectId:1,name:1},{unique:true})]);}
 async list(tenantId:string,after=''){const rows=await this.projects.find({tenantId,id:{$gt:after}},transactionOptions()).sort({id:1}).limit(51).toArray();return {items:rows.slice(0,50).map(projectView),next:rows.length>50?rows[49]!.id:null};}
 async saveProject(tenantId:string,input:ProjectInput,expected:number){
  const filter={tenantId,id:input.id,revision:expected};try{const row=await this.projects.findOneAndUpdate(filter,{$set:{name:input.name,environments:input.environments},$setOnInsert:{tenantId,id:input.id},$inc:{revision:1}},{...transactionOptions(),upsert:expected===0,returnDocument:'after'});if(row)return projectView(row);}catch(e){if(!duplicate(e))throw e;}throw new HttpError(409,'project_revision_conflict');
 }
 async requireProject(tenantId:string,id:string){const p=await this.projects.findOne({tenantId,id:{$eq:id}},transactionOptions());if(!p)throw new HttpError(404,'project_not_found');return p;}
 async listComponents(tenantId:string,projectId:string,after=''){await this.requireProject(tenantId,projectId);const rows=await this.components.find({tenantId,projectId,id:{$gt:after}},transactionOptions()).sort({id:1}).limit(51).toArray();return {items:rows.slice(0,50).map(componentView),next:rows.length>50?rows[49]!.id:null};}
 async saveComponent(tenantId:string,projectId:string,input:ComponentInput,expected:number){
  await this.requireProject(tenantId,projectId);const {id,...data}=input;try{const row=await this.components.findOneAndUpdate({tenantId,projectId,id,revision:expected},{$set:data,$setOnInsert:{tenantId,projectId,id},$inc:{revision:1}},{...transactionOptions(),upsert:expected===0,returnDocument:'after'});if(row)return componentView(row);}catch(e){if(!duplicate(e))throw e;}throw new HttpError(409,'component_revision_or_name_conflict');
 }
 async search(tenantId:string,q:string,kind:'project'|'component',projectId?:string,after=''):Promise<DirectorySearchPage>{
  const pattern=new RegExp(literal(q),'i');
  if(kind==='project'){const filter:Filter<Project>={tenantId,id:{$gt:after},$or:[{id:pattern},{name:pattern}]};const rows=await this.projects.find(filter,{...transactionOptions(),maxTimeMS:3000}).sort({id:1}).limit(51).toArray();return {items:rows.slice(0,50).map(x=>({kind,projectId:x.id,projectName:x.name,id:x.id,name:x.name})),next:rows.length>50?rows[49]!.id:null};}
  if(!projectId)throw new HttpError(400,'project_required');const p=await this.requireProject(tenantId,projectId);
  const rows=await this.components.find({tenantId,projectId,status:'active',id:{$gt:after},$or:[{id:pattern},{name:pattern}]},{...transactionOptions(),maxTimeMS:3000}).sort({id:1}).limit(51).toArray();
  const items:DirectorySearchResult[]=rows.slice(0,50).map(x=>({kind,projectId,projectName:p.name,id:x.id,name:x.name,detail:x.kind}));return {items,next:rows.length>50?rows[49]!.id:null};
 }
}
