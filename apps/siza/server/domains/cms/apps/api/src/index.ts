import rateLimit from 'express-rate-limit';
import 'dotenv/config';
import express, {type Request, type Response, type NextFunction} from 'express';
import cors from 'cors'; import helmet from 'helmet'; import pinoHttp from 'pino-http';
import {z} from 'zod';
import {previewImport} from '@saplings/sdk/data-exchange';
import {reportingWindow} from '@saplings/sdk/reporting';
import {WebhookService} from '@saplings/sdk/webhooks';
import {lockReferenceGraph,hasIncomingRelations} from './reference-lifecycle.js';
import {validateContent,canPublish,publicEntry,validateSeo} from './content-rules.mjs';
import {drizzle} from 'drizzle-orm/node-postgres'; import {Pool} from 'pg'; import {eq,and,desc,ne,lt,lte,sql,isNotNull,ilike,gte} from 'drizzle-orm';
import {S3Client,PutObjectCommand,GetObjectCommand,HeadObjectCommand} from '@aws-sdk/client-s3'; import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import * as s from './schema.js';
import {event,startDrain} from '../../../../../src/workspace-events.cjs';
import {retryDelay,normalizeTags} from '../../../../../src/closure-rules.cjs';
import {checkLocalApproval} from '../../../../../src/approval-check.cjs';
import {resolveWorkspaceActor,mayAccess,WorkspaceIdentityError} from '../../../../../src/workspace-identity.cjs';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const pool=new Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:2000,query_timeout:2000});
const db=drizzle(pool,{schema:s});
const app=express();
app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
if(process.env.SIZA_INTERNAL==='1')app.set('trust proxy','loopback');app.use(helmet());app.use(cors({origin:process.env.CORS_ORIGIN?.split(',')??'http://localhost:5173'}));app.use(express.json({limit:'1mb'}));app.use(pinoHttp());
type Actor={id:string;org:string;role:string}; type AuthRequest=Request&{actor?:Actor};
const auth=async(req:AuthRequest,res:Response,next:NextFunction)=>{
 try{
  const a=await resolveWorkspaceActor(req.get('authorization'),'cms','read');
  res.setHeader('Cache-Control','no-store');
  req.actor={id:a.sub,org:a.org,role:a.role==='admin'?'admin':mayAccess(a,'cms','write')?'editor':'viewer'};
  next();
 }catch(error){return res.status(error instanceof WorkspaceIdentityError?error.status:503).json({error:'identity_unavailable_or_denied'});}
};
const org=(req:AuthRequest)=>{if(!req.actor)throw Object.assign(Error('unauthorized'),{status:401});return req.actor.org;};
const allow=(...roles:string[])=>(req:AuthRequest,res:Response,next:NextFunction)=>roles.includes(req.actor?.role??'')?next():res.status(403).json({error:'forbidden'});
const wrap=(fn:(req:AuthRequest,res:Response)=>Promise<unknown>)=>(req:AuthRequest,res:Response,next:NextFunction)=>Promise.resolve(fn(req,res)).catch(next);
const record=async(req:AuthRequest,action:string,entity:string,payload:unknown={})=>{await db.insert(s.audit).values({organizationId:org(req),actor:req.actor?.id??'public',action,entity,payload:payload as Record<string,unknown>});};
const allowedWebhookUrls=new Set((process.env.SIZA_CMS_WEBHOOK_URLS??'').split(',').filter(Boolean));
const allowedHook=(url:string)=>{try{const parsed=new URL(url);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password&&allowedWebhookUrls.has(parsed.href);}catch{return false;}};
async function enqueueWorkspace(tx:any,organizationId:string,actorId:string,resourceId:string,type:string){const e=event('cms',organizationId,actorId,resourceId,type);await tx.insert(s.workspaceEvents).values({id:e.id,organizationId:e.organizationId,actorId:e.actorId,resourceId:e.resourceId,type:e.type});}
async function enqueueWebhook(tx:any,organizationId:string,eventName:string,payload:Record<string,unknown>){
 const hooks=await tx.select().from(s.webhooks).where(eq(s.webhooks.organizationId,organizationId));
 const rows=hooks.filter((h:typeof s.webhooks.$inferSelect)=>h.events.includes(eventName)&&allowedHook(h.url)).map((h:typeof s.webhooks.$inferSelect)=>({organizationId,hookId:h.id,event:eventName,payload}));
 if(rows.length)await tx.insert(s.webhookDeliveries).values(rows);
}
let hookDrainRunning=false;
const hookDrain=setInterval(async()=>{
 if(hookDrainRunning)return;hookDrainRunning=true;
 try{await db.transaction(async tx=>{
  const [d]=await tx.select().from(s.webhookDeliveries).where(and(sql`${s.webhookDeliveries.deliveredAt} IS NULL`,sql`${s.webhookDeliveries.deadAt} IS NULL`,lt(s.webhookDeliveries.attempts,8),lte(s.webhookDeliveries.availableAt,new Date()))).orderBy(s.webhookDeliveries.availableAt,s.webhookDeliveries.id).limit(1).for('update',{skipLocked:true});
  if(!d)return;
  const [hook]=await tx.select().from(s.webhooks).where(and(eq(s.webhooks.id,d.hookId),eq(s.webhooks.organizationId,d.organizationId)));
  if(!hook||!allowedHook(hook.url)||!hook.events.includes(d.event)){await tx.update(s.webhookDeliveries).set({deadAt:new Date()}).where(eq(s.webhookDeliveries.id,d.id));return;}
  const body=JSON.stringify({id:d.id,event:d.event,payload:d.payload});const {signature,timestamp}=new WebhookService().sign(body,hook.secret);let ok=false;
  try{const response=await fetch(hook.url,{method:'POST',headers:{'content-type':'application/json','x-sapling-delivery-id':d.id,'x-sapling-signature':signature,'x-sapling-timestamp':String(timestamp)},body,redirect:'error',signal:AbortSignal.timeout(1500)});ok=response.ok;await response.body?.cancel();}catch{/* retry below */}
  const attempts=d.attempts+1;await tx.update(s.webhookDeliveries).set(ok?{attempts,deliveredAt:new Date()}:{attempts,availableAt:new Date(Date.now()+retryDelay(attempts)),deadAt:attempts>=8?new Date():null}).where(eq(s.webhookDeliveries.id,d.id));
 });}catch{console.error('CMS webhook delivery deferred');}finally{hookDrainRunning=false;}
},2000);hookDrain.unref();
const fieldName=z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/).refine(k=>!['constructor','prototype','__proto__'].includes(k));
const field=z.object({type:z.enum(['text','number','boolean','date','json','richtext','relation','media']),required:z.boolean().optional(),maxLength:z.number().int().positive().max(50000).optional(),min:z.number().optional(),max:z.number().optional(),targetModel:z.string().max(100).optional()}).strict().refine(f=>f.type!=='relation'||!!f.targetModel);
const fieldSet=z.record(fieldName,z.union([field,z.object({type:z.literal('component'),required:z.boolean().optional(),fields:z.record(fieldName,field)}).strict()])).refine(v=>Object.keys(v).length>0&&Object.keys(v).length<=100);
const modelInput=z.object({slug:z.string().max(100).regex(/^[a-z][a-z0-9-]*$/),name:z.string().min(1).max(255),kind:z.enum(['single','collection']),fields:fieldSet,componentRefs:z.record(fieldName,z.object({slug:z.string().max(100).regex(/^[a-z][a-z0-9-]*$/),required:z.boolean().optional()}).strict()).optional()}).strict();
const localeInput=z.string().regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/).max(20);
const contentInput=z.record(z.string(),z.unknown());
const seoInput=z.object({title:z.string().trim().max(70).optional(),description:z.string().trim().max(200).optional(),canonical:z.string().trim().max(2048).optional(),noIndex:z.boolean().optional()}).strict().superRefine((v,ctx)=>{try{validateSeo(v);}catch{ctx.addIssue({code:z.ZodIssueCode.custom,message:'invalid_seo'});}});
const translationKeyInput=z.string().uuid().optional();
const fault=(status:number,message:string)=>Object.assign(Error(message),{status});
async function validate(fields:Record<string,any>,data:Record<string,unknown>,organizationId:string,tx:any,publishing=false){
 if(!previewImport([data],row=>row,1).canCommit)throw fault(400,'invalid_content');
 try{validateContent(fields,data);}catch(e){throw fault(400,(e as Error).message);}
 for(const [key,f] of Object.entries(fields)){
  const v=data[key];if(v===null||v===undefined||v==='')continue;
  if(f.type==='component'){await validate(f.fields,v as Record<string,unknown>,organizationId,tx,publishing);continue;}
  if(f.type==='relation'){
   const rows=await tx.select({id:s.entries.id}).from(s.entries).where(and(eq(s.entries.id,String(v)),eq(s.entries.organizationId,organizationId),eq(s.entries.model,f.targetModel),eq(s.entries.archived,false),...(publishing?[isNotNull(s.entries.publishedVersion)]:[]))).limit(1);
   if(!rows.length)throw fault(400,'invalid_relation');
  }
  if(f.type==='media'){
   const rows=await tx.select({id:s.assets.id}).from(s.assets).where(and(eq(s.assets.id,String(v)),eq(s.assets.organizationId,organizationId),eq(s.assets.status,'ready'))).limit(1);
   if(!rows.length)throw fault(400,'invalid_media');
  }
 }
}
const entryScope=(organizationId:string,model:string,id:string)=>and(eq(s.entries.organizationId,organizationId),eq(s.entries.model,model),eq(s.entries.id,id),eq(s.entries.archived,false));
const pagination=z.object({limit:z.coerce.number().int().min(1).max(100).default(50),offset:z.coerce.number().int().min(0).max(10000).default(0),locale:localeInput.optional(),status:z.enum(['draft','review','approved','scheduled','published']).optional(),q:z.string().max(120).optional(),folder:z.string().max(120).optional(),tag:z.string().max(40).optional(),fallbackLocale:localeInput.optional(),translationKey:translationKeyInput});
app.get('/health',async(_req,res)=>{try{await pool.query('SELECT 1 FROM cms_models LIMIT 1');res.set('Cache-Control','no-store').json({ok:true});}catch{res.status(503).json({ok:false});}});
app.post('/api/auth/bootstrap',(_req,res)=>res.status(410).json({error:'use_workspace_identity'}));
app.post('/api/auth/login',(_req,res)=>res.status(410).json({error:'use_workspace_identity'}));
app.get('/api/models',auth,wrap(async(req,res)=>res.json(await db.select().from(s.models).where(eq(s.models.organizationId,org(req))))));
app.get('/api/components',auth,wrap(async(req,res)=>res.json(await db.select().from(s.components).where(eq(s.components.organizationId,org(req))).orderBy(s.components.slug).limit(100))));
app.post('/api/components',auth,allow('admin'),wrap(async(req,res)=>{const input=z.object({slug:z.string().max(100).regex(/^[a-z][a-z0-9-]*$/),name:z.string().trim().min(1).max(255),fields:z.record(fieldName,field).refine(v=>Object.keys(v).length>0&&Object.keys(v).length<=100)}).strict().parse(req.body);const row=await db.transaction(async tx=>{const [v]=await tx.insert(s.components).values({...input,organizationId:org(req)}).returning();await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'component.created',entity:v.slug});return v;});res.status(201).json(row);}));
app.post('/api/models',auth,allow('admin'),wrap(async(req,res)=>{const {componentRefs,...input}=modelInput.parse(req.body);const m=await db.transaction(async tx=>{const fields:Record<string,unknown>={...input.fields};for(const [key,ref] of Object.entries(componentRefs??{})){if(Object.hasOwn(fields,key))throw fault(400,'duplicate_component_field');const [component]=await tx.select().from(s.components).where(and(eq(s.components.organizationId,org(req)),eq(s.components.slug,ref.slug)));if(!component)throw fault(400,'component_not_found');fields[key]={type:'component',required:ref.required,fields:component.fields};}const validated=fieldSet.parse(fields);const [row]=await tx.insert(s.models).values({...input,fields:validated,organizationId:org(req)}).returning();await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'model.created',entity:row.slug});return row;});res.status(201).json(m);}));
app.get('/api/operations/report',auth,wrap(async(req,res)=>{const end=Date.now(),w=reportingWindow(Number(req.query.start??end-30*86400000),Number(req.query.end??end));const {rows}=await pool.query("SELECT model,locale,count(*)::int AS total,count(*) FILTER(WHERE published_version IS NOT NULL)::int AS published,count(*) FILTER(WHERE status='draft')::int AS draft,count(*) FILTER(WHERE status='review')::int AS review,count(*) FILTER(WHERE status='scheduled')::int AS scheduled FROM cms_entries WHERE organization_id=$1 AND NOT archived AND created_at >= $2 AND created_at < $3 GROUP BY model,locale ORDER BY model,locale LIMIT 100",[org(req),new Date(w.start),new Date(w.end)]);res.json({start:w.start,end:w.end,rows});}));
app.delete('/api/models/:slug',auth,allow('admin'),wrap(async(req,res)=>{await db.delete(s.models).where(and(eq(s.models.slug,req.params.slug),eq(s.models.organizationId,org(req))));res.status(204).end();}));
const getModel=async(slug:string,organizationId:string)=>{const [m]=await db.select().from(s.models).where(and(eq(s.models.slug,slug),eq(s.models.organizationId,organizationId)));if(!m)throw Object.assign(new Error('model_not_found'),{status:404});return m;};
app.get('/api/workspace/references/:id',auth,wrap(async(req,res)=>{
 const id=z.string().uuid().safeParse(req.params.id);if(!id.success)return res.status(400).json({error:'invalid_reference'});
 const [entry]=await db.select({id:s.entries.id,organizationId:s.entries.organizationId}).from(s.entries).where(and(eq(s.entries.id,id.data),eq(s.entries.organizationId,org(req)),isNotNull(s.entries.publishedVersion),eq(s.entries.archived,false))).limit(1);
 if(!entry)return res.status(404).json({error:'reference_not_found'});
 res.json(entry);
}));
app.get('/api/workspace/knowledge/:id',auth,allow('admin'),wrap(async(req,res)=>{
 const id=z.string().uuid().parse(req.params.id);
 const [entry]=await db.select().from(s.entries).where(and(eq(s.entries.id,id),eq(s.entries.organizationId,org(req)),isNotNull(s.entries.publishedVersion),eq(s.entries.archived,false))).limit(1);
 if(!entry)return res.status(404).json({error:'not_found'});
 const data=z.object({title:z.string().trim().min(1).max(256),body:z.string().trim().min(1).max(50000)}).parse(entry.publishedData);
 res.set('Cache-Control','no-store').json({id,organizationId:org(req),version:entry.publishedVersion,...data});
}));
app.get('/api/content/:model',auth,wrap(async(req,res)=>{
 await getModel(req.params.model,org(req));const q=pagination.parse(req.query);
 const conditions=[eq(s.entries.model,req.params.model),eq(s.entries.organizationId,org(req)),eq(s.entries.archived,false)];
 if(q.locale)conditions.push(eq(s.entries.locale,q.locale));if(q.status)conditions.push(eq(s.entries.status,q.status));if(q.q)conditions.push(ilike(sql`${s.entries.data}::text`,'%'+q.q+'%'));if(q.folder!==undefined)conditions.push(eq(s.entries.folder,q.folder));if(q.tag)conditions.push(sql`${s.entries.tags} @> ${JSON.stringify([q.tag.toLowerCase()])}::jsonb`);if(q.translationKey)conditions.push(eq(s.entries.translationKey,q.translationKey));
 res.json(await db.select().from(s.entries).where(and(...conditions)).orderBy(desc(s.entries.updatedAt),desc(s.entries.id)).limit(q.limit).offset(q.offset));
}));
app.get('/api/delivery/:model',wrap(async(req,res)=>{
 const organizationId=z.string().uuid().parse(req.query.organizationId);const m=await getModel(req.params.model,organizationId);const q=pagination.parse(req.query);if(q.fallbackLocale&&(!q.locale||(m.kind!=='single'&&!q.translationKey)))throw fault(400,'fallback_requires_locale_and_translation_group');
 const conditions=[eq(s.entries.model,req.params.model),eq(s.entries.organizationId,organizationId),isNotNull(s.entries.publishedVersion),eq(s.entries.archived,false)];
 if(q.locale)conditions.push(eq(s.entries.locale,q.locale));if(q.translationKey)conditions.push(eq(s.entries.translationKey,q.translationKey));
 res.setHeader('Cache-Control','no-store');
 const rows=await db.select().from(s.entries).where(and(...conditions)).orderBy(desc(s.entries.publishedAt),desc(s.entries.id)).limit(q.limit).offset(q.offset);
 if(rows.length===0&&q.locale&&q.fallbackLocale&&q.offset===0){const fallback=await db.select().from(s.entries).where(and(eq(s.entries.model,req.params.model),eq(s.entries.organizationId,organizationId),isNotNull(s.entries.publishedVersion),eq(s.entries.archived,false),eq(s.entries.locale,q.fallbackLocale),...(q.translationKey?[eq(s.entries.translationKey,q.translationKey)]:[]))).limit(1);return res.json(fallback.map(publicEntry));}res.json(rows.map(publicEntry));
}));
app.get('/api/templates/:model',auth,wrap(async(req,res)=>{await getModel(req.params.model,org(req));res.json(await db.select().from(s.templates).where(and(eq(s.templates.organizationId,org(req)),eq(s.templates.model,req.params.model))).orderBy(s.templates.name).limit(100));}));
app.post('/api/templates/:model',auth,allow('admin','editor'),wrap(async(req,res)=>{const m=await getModel(req.params.model,org(req));const input=z.object({name:z.string().trim().min(1).max(255),data:contentInput}).strict().parse(req.body);const row=await db.transaction(async tx=>{await lockReferenceGraph(tx,org(req));await validate(m.fields,input.data,org(req),tx);const [v]=await tx.insert(s.templates).values({...input,organizationId:org(req),model:m.slug}).returning();await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'template.created',entity:v.id});return v;});res.status(201).json(row);}));
app.delete('/api/templates/:model/:id',auth,allow('admin','editor'),wrap(async(req,res)=>{const id=z.string().uuid().parse(req.params.id);await db.transaction(async tx=>{await lockReferenceGraph(tx,org(req));const [row]=await tx.delete(s.templates).where(and(eq(s.templates.organizationId,org(req)),eq(s.templates.model,req.params.model),eq(s.templates.id,id))).returning({id:s.templates.id});if(!row)throw fault(404,'template_not_found');await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'template.deleted',entity:id});});res.status(204).end();}));
app.put('/api/content/:model/organization/bulk',auth,allow('admin','editor'),wrap(async(req,res)=>{const input=z.object({ids:z.array(z.string().uuid()).min(1).max(50),folder:z.string().trim().max(120).regex(/^(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)?$/),tags:z.array(z.string().max(40)).max(20)}).strict().parse(req.body);let tags:string[];try{tags=normalizeTags(input.tags);}catch{throw fault(400,'invalid_tags');}const ids=[...new Set(input.ids)].sort();await db.transaction(async tx=>{for(const id of ids){const [row]=await tx.update(s.entries).set({folder:input.folder,tags,updatedAt:new Date()}).where(entryScope(org(req),req.params.model,id)).returning({id:s.entries.id});if(!row)throw fault(404,'entry_not_found');await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'entry.organization_updated',entity:id,payload:{folder:input.folder,tags}});}});res.json({updated:ids.length});}));
app.post('/api/content/:model',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const m=await getModel(req.params.model,org(req));const input=z.object({data:contentInput.optional(),templateId:z.string().uuid().optional(),locale:localeInput.default('en'),seo:seoInput.default({}),translationOf:z.string().uuid().optional()}).strict().refine(v=>!!v.data!==!!v.templateId).parse(req.body);
 const entry=await db.transaction(async tx=>{
  await lockReferenceGraph(tx,org(req));let data=input.data;if(input.templateId){const [template]=await tx.select().from(s.templates).where(and(eq(s.templates.organizationId,org(req)),eq(s.templates.model,m.slug),eq(s.templates.id,input.templateId)));if(!template)throw fault(404,'template_not_found');data=template.data;}if(!data)throw fault(400,'content_required');
  await validate(m.fields,data,org(req),tx);
  let translationKey:string=crypto.randomUUID();if(input.translationOf){const [source]=await tx.select().from(s.entries).where(entryScope(org(req),m.slug,input.translationOf)).for('update');if(!source)throw fault(404,'translation_source_not_found');translationKey=source.translationKey??source.id;if(!source.translationKey)await tx.update(s.entries).set({translationKey}).where(entryScope(org(req),m.slug,source.id));}
  const [row]=await tx.insert(s.entries).values({organizationId:org(req),model:m.slug,data,locale:input.locale,seo:input.seo,translationKey,singleKey:m.kind==='single'?m.slug:null}).returning();
  await tx.insert(s.revisions).values({organizationId:org(req),entryId:row.id,version:row.version,snapshot:row});
  await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'entry.created',entity:row.id});await enqueueWebhook(tx,org(req),'entry.created',row);await enqueueWorkspace(tx,org(req),req.actor!.id,row.id,'entry.created');return row;
 });res.status(201).json(entry);
}));
async function saveDraft(req:AuthRequest,model:string,id:string,input:Record<string,unknown>,replace=false,seo?:Record<string,unknown>,expectedVersion?:number){
 const m=await getModel(model,org(req));
 return db.transaction(async tx=>{
  await lockReferenceGraph(tx,org(req));const [old]=await tx.select().from(s.entries).where(entryScope(org(req),model,id)).for('update');
  if(!old)throw fault(404,'not_found');if(expectedVersion!==undefined&&old.version!==expectedVersion)throw fault(409,'stale_revision');
  const data=replace?input:{...old.data,...input};await validate(m.fields,data,org(req),tx);
  const [row]=await tx.update(s.entries).set({data,seo:seo??old.seo,status:'draft',version:old.version+1,approvedVersion:null,approvedBy:null,publishAt:null,updatedAt:new Date()}).where(entryScope(org(req),model,id)).returning();
  await tx.insert(s.revisions).values({organizationId:org(req),entryId:id,version:row.version,snapshot:row});
  await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:replace?'entry.restored':'entry.updated',entity:id});await enqueueWebhook(tx,org(req),'entry.updated',row);await enqueueWorkspace(tx,org(req),req.actor!.id,row.id,'entry.updated');return row;
 });
}
app.patch('/api/content/:model/:id',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const input=z.object({data:contentInput,seo:seoInput.optional(),version:z.number().int().positive().optional()}).strict().parse(req.body);const row=await saveDraft(req,req.params.model,req.params.id,input.data,false,input.seo,input.version);res.json(row);
}));
app.post('/api/content/:model/:id/review',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const [row]=await db.update(s.entries).set({status:'review',approvedVersion:null,approvedBy:null,publishAt:null,updatedAt:new Date()}).where(and(entryScope(org(req),req.params.model,req.params.id),eq(s.entries.status,'draft'))).returning();
 if(!row)return res.status(409).json({error:'draft_required'});await record(req,'entry.review_requested',row.id);res.json(row);
}));
app.post('/api/content/:model/:id/approve',auth,allow('admin'),wrap(async(req,res)=>{
 const [row]=await db.update(s.entries).set({status:'approved',approvedVersion:sql`${s.entries.version}`,approvedBy:req.actor!.id,updatedAt:new Date()}).where(and(entryScope(org(req),req.params.model,req.params.id),eq(s.entries.status,'review'))).returning();
 if(!row)return res.status(409).json({error:'review_required'});await record(req,'entry.approved',row.id);res.json(row);
}));
app.post('/api/content/:model/:id/reject',auth,allow('admin'),wrap(async(req,res)=>{
 const input=z.object({version:z.number().int().positive(),comment:z.string().trim().min(1).max(2000)}).strict().parse(req.body);
 const row=await db.transaction(async tx=>{
  const [updated]=await tx.update(s.entries).set({status:'draft',approvedVersion:null,approvedBy:null,publishAt:null,updatedAt:new Date()}).where(and(entryScope(org(req),req.params.model,req.params.id),eq(s.entries.status,'review'),eq(s.entries.version,input.version))).returning();
  if(!updated)throw fault(409,'review_revision_changed');
  await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'entry.review_rejected',entity:updated.id,payload:{version:input.version,comment:input.comment}});return updated;
 });res.json(row);
}));
app.get('/api/content/:model/:id/review-history',auth,wrap(async(req,res)=>{
 const [entry]=await db.select({id:s.entries.id}).from(s.entries).where(entryScope(org(req),req.params.model,req.params.id)).limit(1);
 if(!entry)throw fault(404,'not_found');
 res.json(await db.select({action:s.audit.action,payload:s.audit.payload,createdAt:s.audit.createdAt}).from(s.audit).where(and(eq(s.audit.organizationId,org(req)),eq(s.audit.entity,entry.id),eq(s.audit.action,'entry.review_rejected'))).orderBy(desc(s.audit.createdAt),desc(s.audit.id)).limit(100));
}));
app.post('/api/content/:model/:id/schedule',auth,allow('admin'),wrap(async(req,res)=>{
 const {publishAt}=z.object({publishAt:z.string().datetime({offset:true})}).strict().parse(req.body);const at=new Date(publishAt);
 if(+at<=Date.now()||+at>Date.now()+366*86400000)throw fault(400,'invalid_schedule');
 const [row]=await db.update(s.entries).set({status:'scheduled',publishAt:at,updatedAt:new Date()}).where(and(entryScope(org(req),req.params.model,req.params.id),eq(s.entries.status,'approved'),eq(s.entries.approvedVersion,s.entries.version))).returning();
 if(!row)return res.status(409).json({error:'approved_revision_required'});await record(req,'entry.scheduled',row.id);res.json(row);
}));
async function publish(organizationId:string,model:string,id:string,actorId:string,scheduled=false){
 return db.transaction(async tx=>{
  await lockReferenceGraph(tx,organizationId);const [old]=await tx.select().from(s.entries).where(entryScope(organizationId,model,id)).for('update');
  if(!old||!canPublish(old.status,old.approvedVersion,old.version)||scheduled&&(old.status!=='scheduled'||!old.publishAt||+old.publishAt>Date.now()))return undefined;
  if(scheduled){
   if(!old.approvedBy||old.approvedBy!==actorId)return undefined;
   if(!await checkLocalApproval(organizationId,actorId,process.env.SIZA_EVENT_KEY_CMS)){
    await tx.update(s.entries).set({status:'review',approvedVersion:null,approvedBy:null,publishAt:null,updatedAt:new Date()}).where(entryScope(organizationId,model,id));
    await tx.insert(s.audit).values({organizationId,actor:actorId,action:'entry.schedule_approval_revoked',entity:id});return undefined;
   }
  }
  const [m]=await tx.select().from(s.models).where(and(eq(s.models.organizationId,organizationId),eq(s.models.slug,model)));if(!m)throw fault(404,'model_not_found');
  await validate(m.fields,old.data,organizationId,tx,true);
  const [row]=await tx.update(s.entries).set({status:'published',publishedData:old.data,publishedSeo:old.seo,publishedVersion:old.version,publishedAt:new Date(),publishAt:null,updatedAt:new Date()}).where(entryScope(organizationId,model,id)).returning();
  const e=event('cms',organizationId,actorId,row.id,'entry.published');
  await tx.insert(s.workspaceEvents).values({id:e.id,organizationId:e.organizationId,actorId:e.actorId,resourceId:e.resourceId,type:e.type});
  await tx.insert(s.audit).values({organizationId,actor:actorId,action:'entry.published',entity:row.id});await enqueueWebhook(tx,organizationId,'entry.published',publicEntry(row));return row;
 });
}
app.post('/api/content/:model/:id/publish',auth,allow('admin'),wrap(async(req,res)=>{
 const row=await publish(org(req),req.params.model,req.params.id,req.actor!.id);if(!row)return res.status(409).json({error:'approved_revision_required'});
 res.json(row);
}));
app.post('/api/content/:model/:id/unpublish',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const row=await db.transaction(async tx=>{await lockReferenceGraph(tx,org(req));if(await hasIncomingRelations(tx,org(req),req.params.model,req.params.id,true))throw fault(409,'published_relations_depend_on_entry');const [v]=await tx.update(s.entries).set({status:'draft',publishedData:null,publishedSeo:null,publishedVersion:null,publishedAt:null,approvedBy:null,approvedVersion:null,publishAt:null,updatedAt:new Date()}).where(entryScope(org(req),req.params.model,req.params.id)).returning();if(!v)throw fault(404,'not_found');await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'entry.unpublished',entity:v.id});await enqueueWebhook(tx,org(req),'entry.unpublished',{id:v.id,model:v.model,locale:v.locale});await enqueueWorkspace(tx,org(req),req.actor!.id,v.id,'entry.unpublished');return v;});res.json(row);
}));
app.delete('/api/content/:model/:id',auth,allow('admin','editor'),wrap(async(req,res)=>{
 await db.transaction(async tx=>{await lockReferenceGraph(tx,org(req));if(await hasIncomingRelations(tx,org(req),req.params.model,req.params.id,false))throw fault(409,'content_or_template_relations_depend_on_entry');const [v]=await tx.update(s.entries).set({archived:true,status:'draft',publishedData:null,publishedSeo:null,publishedVersion:null,publishedAt:null,publishAt:null,approvedVersion:null,approvedBy:null}).where(entryScope(org(req),req.params.model,req.params.id)).returning();if(!v)throw fault(404,'not_found');await tx.insert(s.audit).values({organizationId:org(req),actor:req.actor!.id,action:'entry.archived',entity:v.id});await enqueueWebhook(tx,org(req),'entry.archived',{id:v.id,model:v.model,locale:v.locale});await enqueueWorkspace(tx,org(req),req.actor!.id,v.id,'entry.archived');});res.status(204).end();
}));
app.get('/api/revisions/:id',auth,wrap(async(req,res)=>res.json(await db.select().from(s.revisions).where(and(eq(s.revisions.entryId,req.params.id),eq(s.revisions.organizationId,org(req)))).orderBy(desc(s.revisions.version)).limit(100))));
app.post('/api/revisions/:id/restore/:version',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const [rev]=await db.select().from(s.revisions).where(and(eq(s.revisions.entryId,req.params.id),eq(s.revisions.version,Number(req.params.version)),eq(s.revisions.organizationId,org(req))));
 if(!rev)return res.status(404).json({error:'revision_not_found'});
 const snapshot=rev.snapshot as {model:string;data:Record<string,unknown>;seo?:Record<string,unknown>};res.json(await saveDraft(req,snapshot.model,req.params.id,snapshot.data,true,seoInput.parse(snapshot.seo??{})));
}));
app.get('/api/operations/calendar',auth,wrap(async(req,res)=>{
 const end=Date.now()+30*86400000,w=reportingWindow(Number(req.query.start??Date.now()),Number(req.query.end??end),90);
 const rows=await db.select({id:s.entries.id,model:s.entries.model,locale:s.entries.locale,status:s.entries.status,publishAt:s.entries.publishAt,version:s.entries.version}).from(s.entries).where(and(eq(s.entries.organizationId,org(req)),eq(s.entries.archived,false),gte(s.entries.publishAt,new Date(w.start)),lt(s.entries.publishAt,new Date(w.end)))).orderBy(s.entries.publishAt).limit(100);res.json(rows);
}));
let scheduling=false;const scheduler=setInterval(async()=>{
 if(scheduling)return;scheduling=true;
 try{const due=await db.select().from(s.entries).where(and(eq(s.entries.status,'scheduled'),eq(s.entries.archived,false),lte(s.entries.publishAt,new Date()))).limit(20);
 for(const row of due){if(!row.approvedBy)continue;try{await publish(row.organizationId,row.model,row.id,row.approvedBy,true);}catch{console.error('CMS scheduled publication deferred');}}
 }catch{console.error('CMS publication scheduler unavailable');}finally{scheduling=false;}
},15000);scheduler.unref();
app.get('/api/locales',auth,wrap(async(req,res)=>res.json(await db.select().from(s.locales).where(eq(s.locales.organizationId,org(req))))));
app.post('/api/locales',auth,allow('admin'),wrap(async(req,res)=>{const input=z.object({code:localeInput,name:z.string().min(1).max(100)}).parse(req.body);res.status(201).json((await db.insert(s.locales).values({...input,organizationId:org(req)}).returning())[0]);}));
app.get('/api/assets',auth,wrap(async(req,res)=>res.json(await db.select().from(s.assets).where(eq(s.assets.organizationId,org(req))).orderBy(desc(s.assets.createdAt)))));
const s3=new S3Client({region:process.env.S3_REGION||'us-east-1',endpoint:process.env.S3_ENDPOINT,forcePathStyle:!!process.env.S3_ENDPOINT,credentials:process.env.S3_ACCESS_KEY?{accessKeyId:process.env.S3_ACCESS_KEY,secretAccessKey:process.env.S3_SECRET_KEY!}:undefined});const bucket=process.env.S3_BUCKET||'cms';
const assetQuota=Number(process.env.SIZA_CMS_ASSET_QUOTA_BYTES??1073741824);
if(!Number.isSafeInteger(assetQuota)||assetQuota<25_000_000)throw Error('Invalid CMS asset quota');
app.get('/api/assets/usage',auth,wrap(async(req,res)=>{const {rows}=await pool.query("SELECT coalesce(sum(size),0)::text AS bytes FROM cms_assets WHERE organization_id=$1",[org(req)]);res.json({bytes:Number(rows[0].bytes),quotaBytes:assetQuota});}));
app.post('/api/assets/upload-url',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const input=z.object({filename:z.string().min(1).max(200),mime:z.string().regex(/^(?:image\/(?:jpeg|png|webp|gif)|application\/pdf|video\/mp4|text\/plain)$/),size:z.number().int().positive().max(25_000_000)}).parse(req.body);
 const key=`uploads/${org(req)}/${crypto.randomUUID()}/${input.filename.replace(/[^a-zA-Z0-9._-]/g,'_')}`;
 const asset=await db.transaction(async tx=>{await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${org(req)}),hashtext('cms-assets'))`);const usage=await tx.select({bytes:sql<string>`coalesce(sum(${s.assets.size}),0)::text`}).from(s.assets).where(eq(s.assets.organizationId,org(req)));if(Number(usage[0].bytes)+input.size>assetQuota)throw fault(409,'asset_quota_exceeded');const [row]=await tx.insert(s.assets).values({...input,key,organizationId:org(req)}).returning();return row;});
 const url=await getSignedUrl(s3,new PutObjectCommand({Bucket:bucket,Key:key,ContentType:input.mime,ContentLength:input.size,IfNoneMatch:'*'}),{expiresIn:300,signableHeaders:new Set(['content-length','content-type','if-none-match'])});res.status(201).json({asset,url,headers:{'Content-Type':input.mime,'If-None-Match':'*'}});
}));
app.post('/api/assets/:id/complete',auth,allow('admin','editor'),wrap(async(req,res)=>{
 const [asset]=await db.select().from(s.assets).where(and(eq(s.assets.id,req.params.id),eq(s.assets.organizationId,org(req))));
 if(!asset)return res.status(404).json({error:'not_found'});
 if(asset.status==='ready')return res.json(asset);
 let head;try{head=await s3.send(new HeadObjectCommand({Bucket:bucket,Key:asset.key}));}catch{throw fault(409,'upload_not_confirmed');}
 if(head.ContentLength!==asset.size||head.ContentType!==asset.mime)throw fault(409,'upload_metadata_mismatch');
 const [row]=await db.update(s.assets).set({status:'ready',versionId:head.VersionId??null}).where(and(eq(s.assets.id,asset.id),eq(s.assets.organizationId,org(req)))).returning();await record(req,'asset.ready',asset.id);res.json(row);
}));
app.get('/api/assets/:id/url',auth,wrap(async(req,res)=>{const [asset]=await db.select().from(s.assets).where(and(eq(s.assets.id,req.params.id),eq(s.assets.organizationId,org(req))));if(!asset||asset.status!=='ready')return res.status(404).json({error:'not_found'});res.json({url:await getSignedUrl(s3,new GetObjectCommand({Bucket:bucket,Key:asset.key,...(asset.versionId?{VersionId:asset.versionId}:{})}),{expiresIn:300})});}));
app.get('/api/webhooks',auth,allow('admin'),wrap(async(req,res)=>res.json((await db.select().from(s.webhooks).where(eq(s.webhooks.organizationId,org(req)))).map(({secret,...rest})=>rest))));
app.post('/api/webhooks',auth,allow('admin'),wrap(async(req,res)=>{const input=z.object({url:z.string().url(),secret:z.string().min(16),events:z.array(z.string())}).parse(req.body);if(!allowedHook(input.url))return res.status(400).json({error:'webhook_destination_not_allowed'});const [hook]=await db.insert(s.webhooks).values({...input,organizationId:org(req)}).returning();res.status(201).json({id:hook.id,url:hook.url,events:hook.events});}));
app.post('/api/webhooks/deliveries/prune',auth,allow('admin'),wrap(async(req,res)=>{const cutoff=new Date(Date.now()-30*86400000);const {rows}=await pool.query("WITH expired AS (SELECT id FROM cms_webhook_deliveries WHERE organization_id=$1 AND delivered_at<$2 ORDER BY delivered_at,id LIMIT 500 FOR UPDATE SKIP LOCKED) DELETE FROM cms_webhook_deliveries d USING expired e WHERE d.id=e.id AND d.organization_id=$1 RETURNING d.id",[org(req),cutoff]);res.json({removed:rows.length});}));
app.get('/api/webhooks/deliveries',auth,allow('admin'),wrap(async(req,res)=>{const rows=await db.select({id:s.webhookDeliveries.id,event:s.webhookDeliveries.event,hookId:s.webhookDeliveries.hookId,attempts:s.webhookDeliveries.attempts,availableAt:s.webhookDeliveries.availableAt,deliveredAt:s.webhookDeliveries.deliveredAt,deadAt:s.webhookDeliveries.deadAt}).from(s.webhookDeliveries).where(eq(s.webhookDeliveries.organizationId,org(req))).orderBy(desc(s.webhookDeliveries.createdAt)).limit(100);res.json(rows);}));
app.post('/api/webhooks/deliveries/:id/replay',auth,allow('admin'),wrap(async(req,res)=>{const id=z.string().uuid().parse(req.params.id);const rows=await db.update(s.webhookDeliveries).set({attempts:0,deadAt:null,availableAt:new Date()}).where(and(eq(s.webhookDeliveries.id,id),eq(s.webhookDeliveries.organizationId,org(req)),isNotNull(s.webhookDeliveries.deadAt),sql`${s.webhookDeliveries.deliveredAt} IS NULL`)).returning({id:s.webhookDeliveries.id});res.status(rows.length?202:404).json({queued:!!rows.length});}));
app.get('/api/content/:model/:id/preview',auth,wrap(async(req,res)=>{const [entry]=await db.select().from(s.entries).where(entryScope(org(req),req.params.model,req.params.id)).limit(1);if(!entry)throw fault(404,'not_found');res.set('Cache-Control','no-store').json({id:entry.id,model:entry.model,locale:entry.locale,version:entry.version,status:entry.status,data:entry.data,seo:entry.seo,translationKey:entry.translationKey});}));
app.get('/api/workspace/outbox',auth,allow('admin'),wrap(async(req,res)=>{
 res.json(await db.select().from(s.workspaceEvents).where(and(eq(s.workspaceEvents.organizationId,org(req)),gte(s.workspaceEvents.attempts,8))).limit(100));
}));
app.post('/api/workspace/outbox/:id/replay',auth,allow('admin'),wrap(async(req,res)=>{
 const id=z.string().uuid().parse(req.params.id);const rows=await db.update(s.workspaceEvents).set({attempts:0,availableAt:new Date()}).where(and(eq(s.workspaceEvents.id,id),eq(s.workspaceEvents.organizationId,org(req)),gte(s.workspaceEvents.attempts,8))).returning();res.status(rows.length?202:404).json({queued:!!rows.length});
}));
app.get('/api/audit',auth,allow('admin'),wrap(async(req,res)=>res.json(await db.select().from(s.audit).where(eq(s.audit.organizationId,org(req))).orderBy(desc(s.audit.createdAt)).limit(200))));
app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{if(err instanceof z.ZodError)return res.status(400).json({error:'validation_failed',details:err.flatten()});if((err as {code?:string})?.code==='23505')return res.status(409).json({error:'conflict'});const e=err as {status?:number;message?:string};res.status(e.status||500).json({error:e.status?e.message:'internal_error'});});
startDrain(async()=> (await db.select().from(s.workspaceEvents).where(and(lt(s.workspaceEvents.attempts,8),lte(s.workspaceEvents.availableAt,new Date()))).limit(25)).map(row=>({...row,source:'cms' as const,version:1 as const})),
 e=>db.delete(s.workspaceEvents).where(eq(s.workspaceEvents.id,e.id)),
 e=>db.update(s.workspaceEvents).set({attempts:sql`${s.workspaceEvents.attempts}+1`,availableAt:new Date(Date.now()+Math.min(300000,1000*2**(e.attempts+1)))}).where(and(eq(s.workspaceEvents.id,e.id),eq(s.workspaceEvents.attempts,e.attempts))));
app.listen(Number(process.env.PORT)||4000,process.env.HOST||'0.0.0.0',()=>console.log('Sapling CMS API listening'));
