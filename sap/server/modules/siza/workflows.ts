import {ContentDelivery} from './cms/delivery.ts';
import {WorkspaceOperations} from './workspace-operations.ts';
import { randomUUID } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import type { Principal } from '../../../shared/identity.ts';
import type { FeatureId, SizaRecord } from '../../../shared/siza.ts';
import { findFeature, transitionAllowed, evaluateFlag } from '../../../shared/siza.ts';
import type { JsonObject } from '../../../shared/contracts.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { validAnswers, normalizeQuestions } from '../../../shared/content.ts';
import {matchesTask,type TaskQuery} from './task-query.ts';
import {ContentModels} from './cms/model-registry.ts';
import {courseSections,normalizeCourseData} from '../../../shared/learning.ts';
import {keyedAnswers} from '../../../shared/content.ts';
import { validateCoreContent,contentReferences } from './core-content.ts';
import { HttpError } from '../../app/errors.ts';

interface EditorialOrganization {tenantId:string;feature:'cms'|'content-studio';id:string;folder:string;tags:string[];revision:number;updatedAt:string}
interface EditorialTemplate {tenantId:string;id:string;feature:'cms'|'content-studio';name:string;data:JsonObject;createdBy:string;createdAt:string}
interface ContentFence {tenantId:string;revision:number}
interface AssetRef {tenantId:string;id:string;public:boolean}
interface Stored extends SizaRecord { tenantId: string; interactions?: number }
interface History extends Stored { snapshotAt: string }
interface TaskPreference { tenantId: string; taskId: string; userId: string; favorite: boolean }
interface Comment { id: string; tenantId: string; taskId: string; author: string; body: string; at: string }
interface Submission { id: string; tenantId: string; formId: string; userId: string; answers: string[]; at: string; formRevision: number }
interface Enrollment { tenantId: string; courseId: string; userId: string; completed: number[]; at: string; approved?: boolean;bookmarks?:string[];resume?:string|null }
export interface SizaRepository {
  editorialOrganization(actor:Principal,feature:'cms'|'content-studio',raw:unknown):Promise<unknown>;
  editorialReport(tenantId:string,feature:'cms'|'content-studio'):Promise<unknown>;
  workspace:WorkspaceOperations;
  delivery:ContentDelivery;
  models:ContentModels;
  contentDelivery(tenantId:string,model:string,locale?:string,translationKey?:string,fallbackLocale?:string,after?:string):Promise<{items:unknown[];nextCursor:string|null}>;
  taskProjectBoard(actor:Principal,id:string):Promise<unknown>;
  saveTaskProject(actor:Principal,raw:unknown,activeMember:(id:string)=>Promise<boolean>):Promise<unknown>;
  reviewContent(actor:Principal,feature:FeatureId,id:string,revision:number,action:unknown,comment:unknown):Promise<unknown>;
  assertAssetUnused(tenantId:string,id:string):Promise<void>;
  evaluateScoped(tenantId:string,record:SizaRecord,account:string,attributes:Record<string,string>):Promise<boolean>;
  flagByName(tenantId:string,name:string,projectId:string,environment:string):Promise<SizaRecord|null>;
  listModels(tenantId:string):Promise<unknown[]>;
  listTemplates(tenantId:string,feature:'cms'|'content-studio'):Promise<Array<Omit<EditorialTemplate,'tenantId'>>>;
  saveTemplate(actor:Principal,feature:'cms'|'content-studio',name:string,sourceId:string,revision:number):Promise<Omit<EditorialTemplate,'tenantId'>>;
  instantiateTemplate(actor:Principal,feature:'cms'|'content-studio',id:string,name:string):Promise<SizaRecord>;
  removeTemplate(actor:Principal,feature:'cms'|'content-studio',id:string):Promise<{removed:boolean}>;
  registerModel(actor:Principal,raw:unknown):Promise<unknown>;
  get(tenantId: string, feature: FeatureId, id: string): Promise<SizaRecord | null>;
  taskSearch(tenantId:string,userId:string,query:TaskQuery):Promise<{items:SizaRecord[];nextCursor:string|null}>;
  taskBoard(tenantId: string, userId: string): Promise<{ todo: SizaRecord[]; doing: SizaRecord[]; done: SizaRecord[]; favorites: string[]; overdue: number }>;
  favoriteTask(actor: Principal, id: string, favorite: boolean): Promise<void>;
  duplicateTask(actor: Principal, id: string, name: string): Promise<SizaRecord>;
  history(tenantId: string, feature: FeatureId, id: string): Promise<SizaRecord[]>;
  historicalRevision(tenantId:string,feature:FeatureId,id:string,revision:number):Promise<SizaRecord|null>;
  publicRecord(tenantId: string, feature: 'forma' | 'cms' | 'content-studio' | 'web-builder', id: string): Promise<SizaRecord>;
  stats(tenantId: string, id: string): Promise<{ total: number; byRevision: Array<{ revision: number; count: number }> }>;
  addComment(actor: Principal, id: string, body: string): Promise<{ id: string }>;
  comments(tenantId: string, id: string): Promise<Array<Omit<Comment, 'tenantId'>>>;
  list(tenantId: string, feature: FeatureId): Promise<SizaRecord[]>;
  create(actor: Principal, feature: FeatureId, input: { name: string; data: JsonObject }): Promise<SizaRecord>;
  transition(actor: Principal, feature: FeatureId, id: string, revision: number, to: string): Promise<SizaRecord>;
  update(actor: Principal, feature: FeatureId, id: string, revision: number, input: { name: string; data: JsonObject }): Promise<SizaRecord>;
  evaluate(tenantId: string, id: string, account: string, attributes?: Record<string,string>): Promise<{ enabled: boolean }>;
  submit(actor: Principal, id: string, answers: string[] | {questionId:string;value:unknown}[], publicOnly?: boolean, revision?: number): Promise<{ id: string }>;
  submission(tenantId:string,formId:string,id:string):Promise<Omit<Submission,'tenantId'>|null>;
  responsePage(tenantId:string,formId:string,after:string,limit:number):Promise<{items:Array<Omit<Submission,'tenantId'>>;nextCursor:string|null}>;
  reviewResponses(tenantId:string,formId:string,after:string,limit:number,revision?:number,responseId?:string):Promise<{items:Array<Omit<Submission,'tenantId'>&{questions:Array<{id:string;label:string;value:string}>;snapshotAvailable:boolean}>;nextCursor:string|null}>;
  submissions(tenantId: string, id: string): Promise<Array<Omit<Submission, 'tenantId'>>>;
  learn(actor: Principal, id: string, lesson: number,revision?:number,sectionId?:string): Promise<{ completed: number[] }>;
}
const present = ({ id, feature, name, data, state, revision, updatedAt, updatedBy }: Stored): SizaRecord =>
  ({ id, feature, name, data, state, revision, updatedAt, updatedBy });
export class MongoSizaRepository implements SizaRepository {
  readonly workspace:WorkspaceOperations;
  readonly delivery:ContentDelivery;
  readonly models:ContentModels;
  readonly templates:Collection<EditorialTemplate>;
  readonly organization:Collection<EditorialOrganization>;
  readonly records: Collection<Stored>;
  readonly contentFences:Collection<ContentFence>;readonly assets:Collection<AssetRef>;
  readonly responses: Collection<Submission>;
  readonly taskPreferences: Collection<TaskPreference>;
  readonly historyRows: Collection<History>;
  readonly commentRows: Collection<Comment>;
  readonly enrollments: Collection<Enrollment>;
  constructor(db: Db) {
    this.workspace=new WorkspaceOperations(db);
    this.delivery=new ContentDelivery(db);
    this.models=new ContentModels(db);
    this.organization=db.collection<EditorialOrganization>('sap_siza_editorial_organization');
    this.templates=db.collection<EditorialTemplate>('sap_siza_editorial_templates');
    this.records = db.collection<Stored>('sap_siza_records');
    this.contentFences=db.collection<ContentFence>('sap_siza_content_graph_fences');this.assets=db.collection<AssetRef>('sap_siza_assets');
    this.responses = db.collection<Submission>('sap_siza_responses');
    this.taskPreferences = db.collection<TaskPreference>('sap_siza_task_preferences');
    this.historyRows = db.collection<History>('sap_siza_history');
    this.commentRows = db.collection<Comment>('sap_siza_task_comments');
    this.enrollments = db.collection<Enrollment>('sap_siza_learning');
  }
  async initialize() {
    await Promise.all([
      this.workspace.initialize(),
      this.delivery.initialize(),
      this.models.initialize(),
      this.organization.createIndex({tenantId:1,feature:1,id:1},{unique:true}),
      this.templates.createIndex({tenantId:1,feature:1,id:1},{unique:true}),
      this.templates.createIndex({tenantId:1,feature:1,name:1},{unique:true}),
      this.contentFences.createIndex({tenantId:1},{unique:true}),
      this.taskPreferences.createIndex({ tenantId: 1, userId: 1, taskId: 1 }, { unique: true }),
      this.historyRows.createIndex({ tenantId: 1, feature: 1, id: 1, revision: 1 }, { unique: true }),
      this.commentRows.createIndex({ tenantId: 1, taskId: 1, at: -1 }),
      this.records.createIndex({ tenantId: 1, feature: 1, id: 1 }, { unique: true }),
      this.records.createIndex({ tenantId: 1, feature: 1, updatedAt: -1, id: 1 }),
      this.records.createIndex({tenantId:1,feature:1,name:1,'data.projectId':1,'data.environment':1}),
      this.responses.createIndex({ tenantId: 1, formId: 1, at: -1 }),
      this.responses.createIndex({tenantId:1,formId:1,id:1},{unique:true}),
      this.enrollments.createIndex({ tenantId: 1, courseId: 1, userId: 1 }, { unique: true }),
    ]);
  }
  async get(tenantId: string, feature: FeatureId, id: string) {
    const row = await this.records.findOne({tenantId,feature,id:{$eq:id}},transactionOptions());
    return row ? present(row) : null;
  }
  async flagByName(tenantId:string,name:string,projectId:string,environment:string){
    const rows=await this.records.find({tenantId,feature:'flags',name:{$eq:name},$and:[
      projectId==='default'?{$or:[{'data.projectId':'default'},{'data.projectId':{$exists:false}}]}:{'data.projectId':{$eq:projectId}},
      environment==='development'?{$or:[{'data.environment':'development'},{'data.environment':{$exists:false}}]}:{'data.environment':{$eq:environment}}
    ]},transactionOptions()).limit(2).toArray();
    if(rows.length>1)throw new HttpError(409,'ambiguous_flag_name');
    return rows[0]?present(rows[0]):null;
  }
  async assertFlagName(actor:Principal,name:string,data:JsonObject,id?:string){
    await this.workspace.fence(actor.tenantId);
    const existing=await this.flagByName(actor.tenantId,name,String(data.projectId??'default'),String(data.environment??'development'));
    if(existing&&existing.id!==id)throw new HttpError(409,'flag_name_conflict');
  }
  async list(tenantId: string, feature: FeatureId) {
    return (await this.records.find({ tenantId, feature }, transactionOptions()).sort({ updatedAt: -1, id: 1 }).limit(100).toArray()).map(present);
  }
  async saveTaskProject(actor:Principal,raw:unknown,activeMember:(id:string)=>Promise<boolean>){return this.workspace.saveProject(actor,raw,activeMember,async id=>!!await this.records.findOne({tenantId:actor.tenantId,feature:'task-master','data.projectId':id,state:{$ne:'done'}},transactionOptions()),async(id,members)=>!!await this.records.findOne({tenantId:actor.tenantId,feature:'task-master','data.projectId':id,state:{$ne:'done'},'data.assigneeId':{$exists:true,$nin:members}},transactionOptions()));}
  async taskProjectBoard(actor:Principal,id:string){const p=await this.workspace.projects.findOne({tenantId:actor.tenantId,id:{$eq:id}},transactionOptions());if(!p)throw new HttpError(404,'task_project_not_found');const rows=await this.records.find({tenantId:actor.tenantId,feature:'task-master','data.projectId':id},transactionOptions()).sort({id:1}).limit(1001).toArray();if(rows.length>1000)throw new HttpError(409,'task_project_board_limit');const tasks=rows.map(present),{tenantId:_t,...project}=p;return {project,todo:tasks.filter(x=>x.state==='todo'),doing:tasks.filter(x=>x.state==='doing'),done:tasks.filter(x=>x.state==='done'),overdue:tasks.filter(x=>x.state!=='done'&&typeof x.data.dueAt==='string'&&Date.parse(x.data.dueAt)<Date.now()).length};}
  async reviewContent(actor:Principal,feature:FeatureId,id:string,revision:number,action:unknown,comment:unknown){const record=await this.get(actor.tenantId,feature,id);if(!record||record.revision!==revision)throw new HttpError(409,'revision_conflict');return this.workspace.review(actor,record,action,comment);}
  async assertAssetUnused(tenantId:string,id:string){
    await this.graphFence(tenantId);const rows=await this.records.find({tenantId,feature:{$in:['cms','content-studio','web-builder']},state:{$ne:'archived'}},transactionOptions()).limit(1001).toArray();
    if(rows.length>1000)throw new HttpError(409,'content_graph_limit');
    const templates=await this.templates.find({tenantId},transactionOptions()).limit(201).toArray();
    if(templates.length>200)throw new HttpError(409,'content_template_limit');
    if([...rows,...templates].some(row=>contentReferences(row.data).some(ref=>ref.kind==='media'&&ref.id===id)||Array.isArray(row.data.blocks)&&row.data.blocks.some(b=>typeof b==='object'&&b!==null&&!Array.isArray(b)&&b.assetId===id)))throw new HttpError(409,'asset_in_use');
  }
  async evaluateScoped(tenantId:string,record:SizaRecord,account:string,attributes:Record<string,string>){const context=await this.workspace.accountContext(tenantId,record,account,attributes);return context!==null&&evaluateFlag(record,account,context);}
  async contentDelivery(tenantId:string,model:string,locale?:string,translationKey?:string,fallbackLocale?:string,after=''){
    const registered=await this.models.rows.findOne({tenantId,slug:model},{...transactionOptions(),sort:{revision:-1}});
    if(!registered)throw new HttpError(404,'model_not_found');
    if(fallbackLocale&&(!locale||registered.kind!=='single'&&!translationKey))throw new HttpError(400,'fallback_requires_translation_group');
    const filter={tenantId,feature:{$in:['cms','content-studio'] as FeatureId[]},state:'published','data.public':true,'data.model':model,...(translationKey?{'data.translationKey':translationKey}:{}),id:{$gt:after}};
    const get=(loc?:string)=>this.records.find({...filter,...(loc?{'data.locale':loc}:{})},transactionOptions()).sort({id:1}).limit(51).toArray();
    let rows=await get(locale);if(!rows.length&&fallbackLocale&&!after)rows=(await get(fallbackLocale)).slice(0,1);
    const items=[];for(const row of rows.slice(0,50)){const snapshot=await this.historyRows.findOne({tenantId,feature:row.feature,id:row.id,revision:row.revision,state:'published','data.public':true},transactionOptions());if(!snapshot)throw new HttpError(409,'publication_snapshot_unavailable');items.push({id:row.id,model,locale:snapshot.data.locale??'en',data:snapshot.data.values??{},seo:snapshot.data.seo??{},translationKey:snapshot.data.translationKey??null,version:snapshot.revision,publishedAt:snapshot.updatedAt});}
    return {items,nextCursor:rows.length>50?rows[49].id:null};
  }
  async editorialOrganization(actor:Principal,feature:'cms'|'content-studio',raw:unknown){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new HttpError(400,'invalid_organization');const input=raw as Record<string,unknown>;const {ids,folder,tags}=input;
    if(!Array.isArray(ids)||!ids.length||ids.length>50||ids.some(x=>typeof x!=='string'||!x||x.length>120)||new Set(ids).size!==ids.length||typeof folder!=='string'||folder.length>200||!Array.isArray(tags)||tags.length>30||tags.some(x=>typeof x!=='string'||!x.trim()||x.length>60))throw new HttpError(400,'invalid_organization');
    await this.graphFence(actor.tenantId);const records=await this.records.find({tenantId:actor.tenantId,feature,id:{$in:ids},state:{$ne:'archived'}},transactionOptions()).toArray();if(records.length!==ids.length)throw new HttpError(404,'record_not_found');
    const normalized=[...new Set((tags as string[]).map(x=>x.trim()))];for(const id of ids as string[])await this.organization.updateOne({tenantId:actor.tenantId,feature,id},{$set:{folder:folder.trim(),tags:normalized,updatedAt:new Date().toISOString()},$inc:{revision:1}}, {...transactionOptions(),upsert:true});return {updated:ids.length};
  }
  async editorialReport(tenantId:string,feature:'cms'|'content-studio'){
    const [states,groups,organization]=await Promise.all([this.records.aggregate([{$match:{tenantId,feature}},{$group:{_id:'$state',count:{$sum:1}}}],transactionOptions()).toArray(),this.records.aggregate([{$match:{tenantId,feature}},{$group:{_id:{model:{$ifNull:['$data.model','untyped']},locale:{$ifNull:['$data.locale','en']},state:'$state'},count:{$sum:1}}},{$sort:{'_id.model':1,'_id.locale':1,'_id.state':1}},{$limit:200}],transactionOptions()).toArray(),this.organization.find({tenantId,feature},{...transactionOptions(),projection:{_id:0,tenantId:0}}).sort({folder:1,id:1}).limit(200).toArray()]);return {states,groups,organization};
  }
  async listModels(tenantId:string){return this.models.list(tenantId);}
  async registerModel(actor:Principal,raw:unknown){await this.graphFence(actor.tenantId);return this.models.register(actor,raw);}
  async bindModel(tenantId:string,data:JsonObject,id?:string){
    const model=await this.models.bind(tenantId,data);
    if(model?.kind==='single'){
      const existing=await this.records.findOne({tenantId,feature:{$in:['cms','content-studio']},state:{$ne:'archived'},'data.model':model.slug,'data.locale':data.locale??'en',...(id?{id:{$ne:id}}:{})},transactionOptions());
      if(existing)throw new HttpError(409,'single_content_exists');
    }
  }
  async graphFence(tenantId:string){if(!transactionOptions().session)throw new HttpError(409,'content_graph_transaction_required');await this.contentFences.updateOne({tenantId},{$inc:{revision:1},$setOnInsert:{tenantId}},{...transactionOptions(),upsert:true});}
  async validateReferences(tenantId:string,data:JsonObject,published:boolean,id?:string){
    for(const ref of contentReferences(data)){
      if(ref.kind==='media'){if(!await this.assets.findOne({tenantId,id:ref.id,...(published&&data.public===true?{public:true}:{})},transactionOptions()))throw new HttpError(409,'content_media_unavailable');}
      else {if(ref.id===id)throw new HttpError(409,'content_self_relation');const target=await this.records.findOne({tenantId,feature:{$in:['cms','content-studio']},id:ref.id,'data.model':ref.targetModel,state:published?'published':{$ne:'archived'},...(published&&data.public===true?{'data.public':true}:{})},transactionOptions());if(!target)throw new HttpError(409,'content_relation_unavailable');}
    }
  }
  async incoming(tenantId:string,id:string,publishedOnly:boolean){
    const rows=await this.records.find({tenantId,feature:{$in:['cms','content-studio']},id:{$ne:id},state:publishedOnly?'published':{$ne:'archived'},'data.fields':{$exists:true}},transactionOptions()).limit(1001).toArray();
    if(rows.length>1000)throw new HttpError(409,'content_graph_limit');
    const templates=publishedOnly?[]:await this.templates.find({tenantId},transactionOptions()).limit(201).toArray();
    if(templates.length>200)throw new HttpError(409,'content_template_limit');
    return [...rows,...templates].some(row=>contentReferences(row.data).some(ref=>ref.kind==='relation'&&ref.id===id));
  }
  async listTemplates(tenantId:string,feature:'cms'|'content-studio'){
    return (await this.templates.find({tenantId,feature},transactionOptions()).sort({name:1,id:1}).limit(200).toArray()).map(({id,feature,name,data,createdBy,createdAt})=>({id,feature,name,data,createdBy,createdAt}));
  }
  async saveTemplate(actor:Principal,feature:'cms'|'content-studio',name:string,sourceId:string,revision:number){
    await this.graphFence(actor.tenantId);
    const row=await this.get(actor.tenantId,feature,sourceId);
    if(!row||row.revision!==revision||row.state==='archived')throw new HttpError(409,'template_source_conflict');
    const data={...row.data,public:false};
    validateCoreContent(feature,data);await this.models.bind(actor.tenantId,data);await this.validateReferences(actor.tenantId,data,false);
    if(Array.isArray(row.data.blocks))for(const block of row.data.blocks){if(typeof block==='object'&&block!==null&&!Array.isArray(block)&&typeof block.assetId==='string'&&!await this.assets.findOne({tenantId:actor.tenantId,id:{$eq:block.assetId}},transactionOptions()))throw new HttpError(409,'content_media_unavailable');}
    if(await this.templates.countDocuments({tenantId:actor.tenantId},transactionOptions())>=200)throw new HttpError(409,'content_template_limit');
    if(await this.templates.findOne({tenantId:actor.tenantId,feature,name},transactionOptions()))throw new HttpError(409,'template_name_conflict');
    const template:EditorialTemplate={tenantId:actor.tenantId,id:randomUUID(),feature,name,data,createdBy:actor.userId,createdAt:new Date().toISOString()};
    await this.templates.insertOne(template,transactionOptions());const {tenantId:_t,...result}=template;return result;
  }
  async instantiateTemplate(actor:Principal,feature:'cms'|'content-studio',id:string,name:string){
    await this.graphFence(actor.tenantId);
    const template=await this.templates.findOne({tenantId:actor.tenantId,feature,id:{$eq:id}},transactionOptions());
    if(!template)throw new HttpError(404,'template_not_found');
    return this.create(actor,feature,{name,data:{...template.data,public:false}});
  }
  async removeTemplate(actor:Principal,feature:'cms'|'content-studio',id:string){
    await this.graphFence(actor.tenantId);
    if(!(await this.templates.deleteOne({tenantId:actor.tenantId,feature,id:{$eq:id}},transactionOptions())).deletedCount)throw new HttpError(404,'template_not_found');return {removed:true};
  }
  async create(actor: Principal, feature: FeatureId, input: { name: string; data: JsonObject }) {
    if(feature==='lms'){const data=normalizeCourseData(input.data);if(!data)throw new HttpError(400,'invalid_course_hierarchy');const {assessmentEpoch:_epoch,...clean}=data;input={...input,data:clean};}
    if(feature==='flags')await this.assertFlagName(actor,input.name,input.data);
    if(feature==='task-master')await this.workspace.validateTask(actor,input.data);
    if(['cms','content-studio','web-builder'].includes(feature))await this.graphFence(actor.tenantId);
    validateCoreContent(feature,input.data);
    if(['cms','content-studio'].includes(feature)&&(input.data.modelRevision!==undefined||contentReferences(input.data).length)){await this.graphFence(actor.tenantId);await this.bindModel(actor.tenantId,input.data);await this.validateReferences(actor.tenantId,input.data,false);}
    const definition = findFeature(feature);
    if (!definition) throw new HttpError(404, 'unknown_feature');
    const doc: Stored = { ...input, tenantId: actor.tenantId, id: randomUUID(), feature, state: definition.initial,
      revision: 1, updatedAt: new Date().toISOString(), updatedBy: actor.userId };
    await this.records.insertOne(doc, transactionOptions());
    await this.snapshot(doc);
    return present(doc);
  }
  async transition(actor: Principal, feature: FeatureId, id: string, revision: number, to: string) {
    const filter = { tenantId: actor.tenantId, feature, id };
    const current = await this.records.findOne(filter, transactionOptions());
    if (!current) throw new HttpError(404, 'not_found');
    if (current.revision !== revision) throw new HttpError(409, 'revision_conflict');
    if(feature==='task-master'&&to!=='done')await this.workspace.validateTask(actor,current.data);
    if (!transitionAllowed(feature, current.state, to)) throw new HttpError(409, 'invalid_transition');
    if(to==='published'){await this.workspace.requireApproval(actor.tenantId,current);validateCoreContent(feature,current.data);if(feature==='forma'&&!normalizeQuestions(current.data.questions))throw new HttpError(409,'form_has_no_questions');if(feature==='lms'&&!courseSections(current.data).length)throw new HttpError(409,'course_has_no_published_lessons');}
    if(['cms','content-studio'].includes(feature)&&(current.data.model!==undefined||contentReferences(current.data).length)){await this.graphFence(actor.tenantId);if(to==='published'){await this.bindModel(actor.tenantId,current.data,id);await this.validateReferences(actor.tenantId,current.data,true,id);}if((to==='archived'||current.state==='published'&&to==='draft')&&await this.incoming(actor.tenantId,id,to!=='archived'))throw new HttpError(409,'content_relation_in_use');}
    const next = await this.records.findOneAndUpdate({ ...filter, revision }, { $set: { state: to, updatedAt: new Date().toISOString(), updatedBy: actor.userId }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!next) throw new HttpError(409, 'revision_conflict');
    if(feature==='lms'&&to==='published')await this.migrateCourseProgress(current,next);
    await this.snapshot(next);
    await this.delivery.enqueue(actor,present(next),current.state);
    return present(next);
  }
  async migrateCourseProgress(previous:Stored,next:Stored){
    const filter={tenantId:next.tenantId,feature:'lms' as const,id:next.id,state:'published'};
    const published=await this.historyRows.findOne(filter,{...transactionOptions(),sort:{revision:-1}});
    if(!published)return;
    const before=courseSections(published.data),after=courseSections(next.data),same=(a:typeof before[number],b:typeof after[number])=>a.id===b.id&&a.title===b.title&&(a.chapterId!=='legacy'||b.chapterId==='legacy');
    const map=new Map<number,number>();for(const [index,section] of before.entries()){const dest=after.findIndex(x=>same(section,x));if(dest>=0)map.set(index,dest);}
    const allowed=new Set(after.map(x=>x.id)),rows=await this.enrollments.find({tenantId:next.tenantId,courseId:next.id},transactionOptions()).limit(1001).toArray();
    if(rows.length>1000)throw new HttpError(409,'course_progress_migration_limit');
    for(const row of rows){const completed=[...new Set(row.completed.flatMap(i=>map.has(i)?[map.get(i)!]:[]))].sort((a,b)=>a-b);
      await this.enrollments.updateOne({tenantId:next.tenantId,courseId:next.id,userId:row.userId},{$set:{completed,bookmarks:(row.bookmarks??[]).filter(x=>allowed.has(x)),resume:row.resume&&allowed.has(row.resume)?row.resume:null,...(next.data.enrollmentApproval===true&&published.data.enrollmentApproval!==true?{approved:false}:{})}},transactionOptions());
    }
    // Only the latest publication can authorize new attempts; previous receipts remain historical.
    await this.records.updateOne({tenantId:next.tenantId,feature:'lms',id:next.id,revision:next.revision},{$set:{'data.assessmentEpoch':next.revision}},transactionOptions());
    next.data={...next.data,assessmentEpoch:next.revision};
  }
  async update(actor: Principal, feature: FeatureId, id: string, revision: number, input: { name: string; data: JsonObject }) {
    const filter = { tenantId: actor.tenantId, feature, id };
    const current = await this.records.findOne(filter, transactionOptions());
    if (!current) throw new HttpError(404, 'not_found');
    if (current.revision !== revision) throw new HttpError(409, 'revision_conflict');
    if(feature==='lms'){const data=normalizeCourseData(input.data);if(!data)throw new HttpError(400,'invalid_course_hierarchy');const {assessmentEpoch:_epoch,...clean}=data;input={...input,data:clean};}
    if(feature==='flags')await this.assertFlagName(actor,input.name,input.data,id);
    if(feature==='task-master')await this.workspace.validateTask(actor,input.data);
    if(['cms','content-studio','web-builder'].includes(feature))await this.graphFence(actor.tenantId);
    validateCoreContent(feature,input.data);
    if(['cms','content-studio'].includes(feature)&&(current.data.model!==undefined||input.data.model!==undefined||contentReferences(current.data).length||contentReferences(input.data).length)){await this.graphFence(actor.tenantId);if(current.data.model!==input.data.model&&await this.incoming(actor.tenantId,id,false))throw new HttpError(409,'content_relation_in_use');await this.bindModel(actor.tenantId,input.data,id);await this.validateReferences(actor.tenantId,input.data,false,id);}
    // Published/closed records are immutable until returned to draft; preserve answer and lesson indexes.
    if (['published', 'archived', 'closed', 'trashed', 'won', 'lost'].includes(current.state)) throw new HttpError(409, 'record_not_editable');
    const item = await this.records.findOneAndUpdate({ ...filter, revision }, { $set: { ...input, updatedAt: new Date().toISOString(), updatedBy: actor.userId }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!item) throw new HttpError(409, 'revision_conflict');
    await this.snapshot(item);
    return present(item);
  }
  async taskSearch(tenantId:string,userId:string,query:TaskQuery){
    const favorites=new Set((await this.taskPreferences.find({tenantId,userId,favorite:true},transactionOptions()).limit(1001).toArray()).map(x=>x.taskId));
    if(favorites.size>1000)throw new HttpError(409,'task_favorite_limit');
    const rows=await this.records.find({tenantId,feature:'task-master',id:{$gt:query.after??''}},transactionOptions()).sort({id:1}).limit(1001).toArray();
    const filtered=rows.slice(0,1000).map(present).filter(row=>matchesTask(row,query,favorites));
    const items=filtered.slice(0,50);
    return {items,nextCursor:filtered.length>50?items[49]!.id:rows.length>1000?rows[999]!.id:null};
  }
  async taskBoard(tenantId: string, userId: string) {
    const rows = await this.list(tenantId, 'task-master');
    const favorites = (await this.taskPreferences.find({ tenantId, userId, favorite: true }, transactionOptions()).limit(200).toArray()).map(x => x.taskId);
    return { todo: rows.filter(x => x.state === 'todo'), doing: rows.filter(x => x.state === 'doing'), done: rows.filter(x => x.state === 'done'), favorites, overdue: rows.filter(x => x.state !== 'done' && typeof x.data.dueAt === 'string' && Date.parse(x.data.dueAt) < Date.now()).length };
  }
  async favoriteTask(actor: Principal, id: string, favorite: boolean) {
    if (!(await this.records.findOne({ tenantId: actor.tenantId, feature: 'task-master', id }, transactionOptions()))) throw new HttpError(404, 'task_not_found');
    const filter = { tenantId: actor.tenantId, userId: actor.userId, taskId: id };
    await this.taskPreferences.updateOne(filter, { $set: { favorite }, $setOnInsert: filter }, { ...transactionOptions(), upsert: true });
  }
  async duplicateTask(actor: Principal, id: string, name: string) {
    const row = await this.records.findOne({ tenantId: actor.tenantId, feature: 'task-master', id }, transactionOptions());
    if (!row) throw new HttpError(404, 'task_not_found');
    return this.create(actor, 'task-master', { name, data: row.data });
  }
  async snapshot(item: Stored) {
    await this.historyRows.insertOne({ ...present(item), tenantId: item.tenantId, snapshotAt: new Date().toISOString() }, transactionOptions());
  }
  async historicalRevision(tenantId:string,feature:FeatureId,id:string,revision:number){const row=await this.historyRows.findOne({tenantId,feature,id:{$eq:id},revision:{$eq:revision}},transactionOptions());return row?present(row):null;}
  async history(tenantId: string, feature: FeatureId, id: string) {
    return (await this.historyRows.find({ tenantId, feature, id }, transactionOptions()).sort({ revision: -1 }).limit(50).toArray()).map(present);
  }
  async publicRecord(tenantId: string, feature: 'forma' | 'cms' | 'content-studio' | 'web-builder', id: string) {
    const row = await this.records.findOne({ tenantId, feature, id, state: 'published', 'data.public': true }, transactionOptions());
    if (!row) throw new HttpError(404, 'publication_not_found');
    const snapshot=await this.historyRows.findOne({tenantId,feature,id,revision:row.revision,state:'published','data.public':true},transactionOptions());
    if(!snapshot)throw new HttpError(404,'publication_snapshot_unavailable');return present(snapshot);
  }
  async stats(tenantId: string, id: string) {
    const rows = await this.responses.aggregate<{ revision: number; count: number }>([{ $match: { tenantId, formId: id } }, { $group: { _id: '$formRevision', count: { $sum: 1 } } }, { $project: { _id: 0, revision: '$_id', count: 1 } }, { $sort: { revision: -1 } }], transactionOptions()).toArray();
    return { total: rows.reduce((n, x) => n + x.count, 0), byRevision: rows };
  }
  async addComment(actor: Principal, id: string, body: string) {
    if (!(await this.records.findOne({ tenantId: actor.tenantId, feature: 'task-master', id }, transactionOptions()))) throw new HttpError(404, 'task_not_found');
    const comment = { id: randomUUID(), tenantId: actor.tenantId, taskId: id, author: actor.userId, body, at: new Date().toISOString() };
    await this.commentRows.insertOne(comment, transactionOptions());
    return { id: comment.id };
  }
  async comments(tenantId: string, id: string) {
    return (await this.commentRows.find({ tenantId, taskId: id }, transactionOptions()).sort({ at: -1 }).limit(100).toArray()).map(({ id: commentId, taskId, author, body, at }) => ({ id: commentId, taskId, author, body, at }));
  }
  async evaluate(tenantId: string, id: string, account: string, attributes?: Record<string,string>) {
    const record = await this.records.findOne({ tenantId, feature: 'flags', id }, transactionOptions());
    if (!record) throw new HttpError(404, 'not_found');
    return { enabled: await this.evaluateScoped(tenantId,present(record), account, attributes??{}) };
  }
  async submit(actor: Principal, id: string, answers: string[] | {questionId:string;value:unknown}[], publicOnly = false, revision?: number) {
    const form = await this.records.findOneAndUpdate({ tenantId: actor.tenantId, feature: 'forma', id, state: 'published', ...(publicOnly ? { 'data.public': true } : {}), ...(revision === undefined ? {} : { revision }) }, { $inc: { interactions: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!form) throw new HttpError(404, 'published_form_not_found');
    if((typeof form.data.opensAt==='string'&&Date.parse(form.data.opensAt)>Date.now())||(typeof form.data.closesAt==='string'&&Date.parse(form.data.closesAt)<=Date.now()))throw new HttpError(409,'form_unavailable');
    if(form.data.singleResponse===true&&(publicOnly||await this.responses.findOne({tenantId:actor.tenantId,formId:id,userId:actor.userId},transactionOptions())))throw new HttpError(409,'response_already_submitted');
    const values=answers.every(a=>typeof a==='string')?answers as string[]:keyedAnswers(form.data.questions,answers);
    if (!values||!validAnswers(form.data.questions, values)) throw new HttpError(400, 'invalid_answers');
    const response = { id: randomUUID(), tenantId: actor.tenantId, formId: id, userId: actor.userId, answers:values, formRevision: form.revision, at: new Date().toISOString() };
    await this.responses.insertOne(response, transactionOptions());
    return { id: response.id };
  }
  async submission(tenantId:string,formId:string,id:string){
    const row=await this.responses.findOne({tenantId,formId:{$eq:formId},id:{$eq:id}},transactionOptions());
    return row?{id:row.id,formId:row.formId,userId:row.userId,answers:row.answers,at:row.at,formRevision:row.formRevision}:null;
  }
  async responsePage(tenantId:string,formId:string,after:string,limit:number){
    const rows=await this.responses.find({tenantId,formId:{$eq:formId},...(after?{id:{$gt:after}}:{})},transactionOptions()).sort({id:1}).limit(limit+1).toArray();
    const items=rows.slice(0,limit).map(({id,formId,userId,answers,at,formRevision})=>({id,formId,userId,answers,at,formRevision}));
    return {items,nextCursor:rows.length>limit?items[items.length-1].id:null};
  }
  // Source Forma response review: interpret each answer against its submitted revision.
  async reviewResponses(tenantId:string,formId:string,after:string,limit:number,revision?:number,responseId?:string){
    if(!await this.get(tenantId,'forma',formId))throw new HttpError(404,'form_not_found');
    const rows=await this.responses.find({tenantId,formId:{$eq:formId},...(responseId?{id:{$eq:responseId}}:after?{id:{$gt:after}}:{}),...(revision===undefined?{}:{formRevision:revision})},transactionOptions()).sort({id:1}).limit(limit+1).toArray();
    if(responseId&&!rows.length)throw new HttpError(404,'response_not_found');
    const page=rows.slice(0,limit);
    const snapshots=await this.historyRows.find({tenantId,feature:'forma',id:formId,revision:{$in:[...new Set(page.map(x=>x.formRevision))]}},transactionOptions()).toArray();
    const items=page.map(({id,formId,userId,answers,at,formRevision})=>{
      const snapshot=snapshots.find(x=>x.revision===formRevision);
      const questions=snapshot?normalizeQuestions(snapshot.data.questions):null;
      return {id,formId,userId,answers,at,formRevision,snapshotAvailable:questions!==null,questions:answers.map((value,index)=>({id:questions?.[index]?.id??String(index),label:questions?.[index]?.label??'Historical question '+(index+1),value}))};
    });
    return {items,nextCursor:rows.length>limit?items[items.length-1].id:null};
  }
  async submissions(tenantId: string, id: string) {
    return (await this.responses.find({ tenantId, formId: id }, transactionOptions()).sort({ at: -1 }).limit(100).toArray())
      .map(({ id: responseId, formId, userId, answers, at, formRevision }) => ({ id: responseId, formId, userId, answers, at, formRevision }));
  }
  async learn(actor: Principal, id: string, lesson: number,revision?:number,sectionId?:string) {
    const course = await this.records.findOneAndUpdate({ tenantId: actor.tenantId, feature: 'lms', id, state: 'published' }, { $inc: { interactions: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!course) throw new HttpError(404, 'published_course_not_found');
    if(revision!==undefined&&course.revision!==revision)throw new HttpError(409,'course_revision_conflict');
    if(sectionId!==undefined&&courseSections(course.data)[lesson]?.id!==sectionId)throw new HttpError(409,'course_section_conflict');
    if (!Number.isSafeInteger(lesson)||lesson<0||lesson >= courseSections(course.data).length) throw new HttpError(400, 'invalid_lesson');
    const filter = { tenantId: actor.tenantId, courseId: id, userId: actor.userId };
    if (course.data.enrollmentApproval === true && !(await this.enrollments.findOne({ ...filter, approved: true }, transactionOptions()))) throw new HttpError(403, 'enrollment_approval_required');
    try {
      await this.enrollments.updateOne(filter, { $setOnInsert: { ...filter, approved: true, at: new Date().toISOString() }, $addToSet: { completed: lesson } }, { ...transactionOptions(), upsert: true });
    } catch (error) {
      if (!(typeof error === 'object' && error && 'code' in error && error.code === 11000)) throw error;
      if (transactionOptions().session) throw new HttpError(409, 'learning_retry');
      await this.enrollments.updateOne(filter, { $addToSet: { completed: lesson } }, transactionOptions());
    }
    const result = await this.enrollments.findOne(filter, transactionOptions());
    return { completed: (result?.completed ?? []).sort((a, b) => a - b) };
  }
}
